import { obsMarketInfo, reserveObs, sweepObs } from './obs-v5.js';
// Fixed-price market. Identity comes exclusively from the validated player session.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SKU=/^[a-z0-9_]{1,32}$/;
const SLOTS=new Set(['title','badge','color','frame','pass','artifact']);
const SERVICE=new Set(['wizebot','nightbot','streamelements','streamlabs','moobot','fossabot']);
const profile=(db,id)=>db.prepare("SELECT p.profile_id,b.xp,b.isotopes FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?").bind(id.twitch_id,id.login).first();
export async function marketStatus(db){
 const q=await db.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('kr36_v5_market_state','kr36_v5_catalog','kr36_v5_inventory','kr36_v5_equipped','kr36_v5_coffee')) tables_ready,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_market_guard','kr36_v5_market_apply','kr36_v5_equip_guard','kr36_v5_equip_update_guard','kr36_v5_equip_apply','kr36_v5_equip_update_apply','kr36_v5_equip_clear')) triggers_ready,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_chat_guard_v2','kr36_v5_chat_apply_v2')) coffee_ready").first();
 if(!q||q.tables_ready!==5||q.triggers_ready!==7)return {market_ready:false,can_market:false,coffee_ready:false};
 const s=await db.prepare("SELECT s.mode,m.enabled,c.enabled chat_enabled FROM kr36_v4_state s JOIN kr36_v5_market_state m ON m.id=s.id LEFT JOIN kr36_v4_chat_state c ON c.id=s.id WHERE s.id=1").first();
 return {market_ready:!!s,can_market:!!s&&s.mode==='live'&&s.enabled===1,coffee_ready:q.coffee_ready===2&&s?.chat_enabled===1};
}
export async function getMarket(db,identity){
 const state=await marketStatus(db);
 if(!state.market_ready)return {status:'maintenance',...state,items:[],equipped:[],coffee_charges:0};
 if(SERVICE.has(identity.login))return {status:'excluded',...state,items:[],equipped:[],coffee_charges:0};
 await sweepObs(db);
 const p=await profile(db,identity);
 if(!p)return {status:'identity_pending',...state,items:[],equipped:[],coffee_charges:0};
 const data=await db.prepare(`SELECT c.sku,c.slot,c.name,c.price,c.available,c.description,i.source,
 CASE WHEN i.sku IS NULL THEN 0 ELSE 1 END owned,CASE WHEN e.sku IS NULL THEN 0 ELSE 1 END equipped
 FROM kr36_v5_catalog c LEFT JOIN kr36_v5_inventory i ON i.sku=c.sku AND i.profile_id=?
 LEFT JOIN kr36_v5_equipped e ON e.sku=c.sku AND e.profile_id=? AND e.slot=c.slot ORDER BY c.price,c.sku`).bind(p.profile_id,p.profile_id).all();
 const coffee=await db.prepare("SELECT charges,last_purchase_day FROM kr36_v5_coffee WHERE profile_id=?").bind(p.profile_id).first();
 const day=new Date().toISOString().slice(0,10),obs=await obsMarketInfo(db,p.profile_id);
 return {status:state.can_market?'ready':'maintenance',...state,...obs,xp:p.xp,isotopes:p.isotopes,items:(data.results||[]).map(x=>({...x,available:x.slot==='effect'?obs.obs_available:x.available===1&&(x.slot!=='coffee'||state.coffee_ready)})),coffee_charges:coffee?.charges||0,coffee_available:!coffee||coffee.charges===0&&coffee.last_purchase_day!==day};
}
export async function buyMarket(db,identity,b,send){
 if(!b||typeof b.id!=='string'||!UUID.test(b.id)||typeof b.sku!=='string'||!SKU.test(b.sku)||!Number.isSafeInteger(b.price)||b.price<1||b.price>1000)return send({error:'Некорректная покупка'},400);
 if(SERVICE.has(identity.login))return send({ok:false,status:'excluded'});
 if(['mint','diversion','alarm'].includes(b.sku))return reserveObs(db,identity,b,send);
 const p=await profile(db,identity);
 if(!p)return send({ok:false,status:'identity_pending'});
 const event='market:'+b.id.toLowerCase();
 const receipt=()=>db.prepare("SELECT profile_id,kind,reason,xp_after,isotopes_after,isotopes_delta FROM kr36_v4_ledger WHERE event_id=?").bind(event).first();
 const reply=(r,replay)=>r.kind!=='market_purchase'||r.profile_id!==p.profile_id||r.reason!==b.sku||-r.isotopes_delta!==b.price?send({error:'Конфликт операции'},409):send({ok:true,status:'purchased',replay,sku:r.reason,paid:-r.isotopes_delta,xp:r.xp_after,isotopes:r.isotopes_after});
 const old=await receipt();if(old)return reply(old,true);
 const s=await marketStatus(db);
 if(!s.can_market)return send({ok:false,status:'maintenance'});
 const c=await db.prepare("SELECT sku,slot,price,available FROM kr36_v5_catalog WHERE sku=?").bind(b.sku).first();
 if(!c||!c.available||c.slot==='effect'||c.slot==='coffee'&&!s.coffee_ready)return send({ok:false,status:'unavailable'});
 if(c.price!==b.price)return send({ok:false,status:'price_changed'});
 if(c.slot==='coffee'){
  const f=await db.prepare("SELECT charges,last_purchase_day FROM kr36_v5_coffee WHERE profile_id=?").bind(p.profile_id).first();
  if(f&&(f.charges>0||f.last_purchase_day===new Date().toISOString().slice(0,10)))return send({ok:false,status:'coffee_active'});
 }else if(await db.prepare("SELECT 1 owned FROM kr36_v5_inventory WHERE profile_id=? AND sku=?").bind(p.profile_id,c.sku).first())return send({ok:false,status:'already_owned'});
 if(p.isotopes<c.price)return send({ok:false,status:'insufficient_isotopes'});
 const write=await db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason)
 SELECT ?,p.profile_id,'market_purchase',0,-c.price,b.xp,b.isotopes-c.price,c.sku
 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id JOIN kr36_v5_catalog c ON c.sku=? AND c.price=? AND c.available=1 AND c.slot<>'effect'
 WHERE p.profile_id=? AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=? AND b.isotopes>=c.price
 AND NOT EXISTS(SELECT 1 FROM kr36_v4_ledger WHERE event_id=?)
 AND EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v5_market_state m ON m.id=s.id WHERE s.id=1 AND s.mode='live' AND m.enabled=1)
 AND 2=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_market_guard','kr36_v5_market_apply'))
 AND ((c.slot='coffee' AND 2=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_chat_guard_v2','kr36_v5_chat_apply_v2')) AND EXISTS(SELECT 1 FROM kr36_v4_chat_state WHERE id=1 AND enabled=1) AND NOT EXISTS(SELECT 1 FROM kr36_v5_coffee f WHERE f.profile_id=p.profile_id AND (f.charges>0 OR f.last_purchase_day=date('now'))))
 OR (c.slot<>'coffee' AND NOT EXISTS(SELECT 1 FROM kr36_v5_inventory i WHERE i.profile_id=p.profile_id AND i.sku=c.sku)))`).bind(event,c.sku,c.price,p.profile_id,identity.twitch_id,identity.login,event).run();
 const saved=await receipt();return saved?reply(saved,write.meta.changes!==1):send({ok:false,status:'retry'});
}
export async function equipMarket(db,identity,b,send){
 if(!b||!SLOTS.has(b.slot)||!(b.sku===null||typeof b.sku==='string'&&SKU.test(b.sku)))return send({error:'Некорректный предмет'},400);
 if(SERVICE.has(identity.login))return send({ok:false,status:'excluded'});
 const s=await marketStatus(db);if(!s.can_market)return send({ok:false,status:'maintenance'});
 const p=await profile(db,identity);if(!p)return send({ok:false,status:'identity_pending'});
 if(b.sku===null){
  await db.prepare(`DELETE FROM kr36_v5_equipped WHERE profile_id=? AND slot=? AND EXISTS(SELECT 1 FROM kr36_v4_profiles p WHERE p.profile_id=kr36_v5_equipped.profile_id AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?) AND EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v5_market_state m ON m.id=s.id WHERE s.id=1 AND s.mode='live' AND m.enabled=1)`).bind(p.profile_id,b.slot,identity.twitch_id,identity.login).run();
 }else{
  const w=await db.prepare(`INSERT INTO kr36_v5_equipped(profile_id,slot,sku)
  SELECT p.profile_id,c.slot,i.sku FROM kr36_v4_profiles p JOIN kr36_v5_inventory i ON i.profile_id=p.profile_id JOIN kr36_v5_catalog c ON c.sku=i.sku WHERE p.profile_id=? AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=? AND i.sku=? AND c.slot=?
  AND EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v5_market_state m ON m.id=s.id WHERE s.id=1 AND s.mode='live' AND m.enabled=1)
  ON CONFLICT(profile_id,slot) DO UPDATE SET sku=excluded.sku`).bind(p.profile_id,identity.twitch_id,identity.login,b.sku,b.slot).run();
  if(w.meta.changes!==1)return send({ok:false,status:'not_owned'});
 }
 return send({ok:true,status:'equipped',slot:b.slot,sku:b.sku});
}
export async function publicCosmetics(db,profileId){
 const t=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='kr36_v5_equipped'").first();
 if(t?.n!==1)return {};
 const rows=await db.prepare("SELECT slot,sku FROM kr36_v5_equipped WHERE profile_id=?").bind(profileId).all();
 return Object.fromEntries((rows.results||[]).filter(r=>SLOTS.has(r.slot)).map(r=>[r.slot,r.sku]));
}

export async function publicMilestones(db,profileId){
 const legacy=await db.prepare("SELECT DISTINCT achievement_id FROM kr36_v4_achievements WHERE profile_id=? ORDER BY achievement_id").bind(profileId).all();
 const q=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name IN ('kr36_v5_achievements','kr36_v5_achievement_catalog','kr36_v5_inventory','kr36_v5_catalog')").first();
 if(q?.n!==4)return {achievement_codes:[],achievement_ready:false,legacy_achievements:(legacy.results||[]).map(r=>r.achievement_id),wardrobe_owned:[]};
 const awards=await db.prepare("SELECT code FROM kr36_v5_achievements WHERE profile_id=? ORDER BY code").bind(profileId).all();
 const owned=await db.prepare("SELECT c.sku,c.name,c.slot FROM kr36_v5_inventory i JOIN kr36_v5_catalog c ON c.sku=i.sku WHERE i.profile_id=? AND c.slot IN ('title','badge') ORDER BY c.sku").bind(profileId).all();
 return {achievement_codes:(awards.results||[]).map(r=>r.code),achievement_ready:true,legacy_achievements:(legacy.results||[]).map(r=>r.achievement_id),wardrobe_owned:(owned.results||[])};
}
