import { ensureLive } from './chat-v4.js';
import PAGE from './obs.html';
import STYLE from './obs.css';
import CLIENT from './obs-client.txt';
const TOKEN=/^[a-f0-9]{64}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EFFECTS={mint:12,diversion:6,alarm:180};
const SERVICE=new Set(['wizebot','nightbot','streamelements','streamlabs','moobot','fossabot']);
const eventOK=e=>typeof e==='string'&&e.startsWith('market:')&&UUID.test(e.slice(7));
function tokenOK(req,env){const k=env.KR36_OBS_TOKEN,a=req.headers.get('Authorization')||'';if(!TOKEN.test(k||'')||!a.startsWith('Bearer ')||a.length!==71)return false;let d=0;for(let i=0;i<64;i++)d|=k.charCodeAt(i)^a.charCodeAt(i+7);return d===0}
async function installed(db){
 const r=await db.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('kr36_v5_obs_state','kr36_v5_obs_jobs')) tables,(SELECT COUNT(*) FROM sqlite_master WHERE type='view' AND name='kr36_v5_obs_ready') views,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_obs_reserve_guard','kr36_v5_obs_reserve_apply','kr36_v5_obs_refund_guard','kr36_v5_obs_refund_apply','kr36_v5_obs_delivered','kr36_v5_obs_transition')) triggers").first();
 return r?.tables===2&&r.views===1&&r.triggers===6;
}
export async function sweepObs(db){
 if(!db||!await installed(db))return;
 await db.batch([
 db.prepare("UPDATE kr36_v5_obs_jobs SET status='refund_pending' WHERE status IN ('queued','running') AND (expires_at<=unixepoch() OR NOT EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v5_market_state m ON m.id=s.id JOIN kr36_v5_obs_state o ON o.id=s.id WHERE s.id=1 AND s.mode='live' AND m.enabled=1 AND o.enabled=1))"),
 db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason)
 SELECT 'refund:'||j.event_id,j.profile_id,'obs_refund',0,j.price,b.xp,b.isotopes+j.price,j.sku FROM kr36_v5_obs_jobs j JOIN kr36_v4_balances b ON b.profile_id=j.profile_id
 WHERE j.status='refund_pending' AND b.isotopes<=2147483647-j.price AND NOT EXISTS(SELECT 1 FROM kr36_v4_ledger WHERE event_id='refund:'||j.event_id) LIMIT 50`)
 ]);
}
export async function obsMarketInfo(db,profileId){
 if(!await installed(db))return {obs_ready:false,obs_available:false,obs_jobs:[]};
 await sweepObs(db);
 const s=await db.prepare("SELECT EXISTS(SELECT 1 FROM kr36_v5_obs_ready) ready, EXISTS(SELECT 1 FROM kr36_v5_obs_jobs WHERE status IN ('queued','running')) busy, EXISTS(SELECT 1 FROM kr36_v5_obs_jobs WHERE profile_id=? AND (status='refund_pending' OR created_at>unixepoch()-60)) blocked,(SELECT COUNT(*) FROM kr36_v5_obs_jobs WHERE profile_id=? AND created_at>=unixepoch('now','start of day') AND status<>'refunded') today").bind(profileId,profileId).first();
 const rows=await db.prepare("SELECT event_id,sku,price,status,created_at,finished_at FROM kr36_v5_obs_jobs WHERE profile_id=? ORDER BY created_at DESC,event_id DESC LIMIT 10").bind(profileId).all();
 return {obs_ready:!!s?.ready,obs_available:!!s?.ready&&!s.busy&&!s.blocked&&s.today<3,obs_jobs:rows.results||[]};
}
export async function reserveObs(db,identity,b,send){
 if(!b||!Object.hasOwn(EFFECTS,b.sku)||!UUID.test(b.id||'')||b.price!==(b.sku==='alarm'?2:1)||SERVICE.has(identity.login))return send({error:'Некорректный эффект'},400);
 if(!await installed(db))return send({ok:false,status:'unavailable'});
 const p=await db.prepare("SELECT p.profile_id,b.xp,b.isotopes FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?").bind(identity.twitch_id,identity.login).first();
 if(!p)return send({ok:false,status:'identity_pending'});
 const event='market:'+b.id.toLowerCase();
 const receipt=()=>db.prepare("SELECT l.profile_id,l.kind,l.reason,l.isotopes_delta,j.status FROM kr36_v4_ledger l LEFT JOIN kr36_v5_obs_jobs j ON j.event_id=l.event_id WHERE l.event_id=?").bind(event).first();
 const reply=(r,replay)=>r.kind!=='obs_reserve'||r.profile_id!==p.profile_id||r.reason!==b.sku||-r.isotopes_delta!==b.price?send({error:'Конфликт операции'},409):send({ok:true,status:r.status,replay,sku:r.reason,reserved:b.price});
 const old=await receipt();if(old)return reply(old,true);
 const info=await obsMarketInfo(db,p.profile_id);
 if(!info.obs_ready)return send({ok:false,status:'obs_offline'});
 if(!info.obs_available)return send({ok:false,status:'obs_busy'});
 if(p.isotopes<b.price)return send({ok:false,status:'insufficient_isotopes'});
 try{
  const w=await db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason)
  SELECT ?,p.profile_id,'obs_reserve',0,-c.price,bal.xp,bal.isotopes-c.price,c.sku FROM kr36_v4_profiles p JOIN kr36_v4_balances bal ON bal.profile_id=p.profile_id JOIN kr36_v5_catalog c ON c.sku=? AND c.price=? AND c.slot='effect'
  WHERE p.profile_id=? AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=? AND bal.isotopes>=c.price AND EXISTS(SELECT 1 FROM kr36_v5_obs_ready) AND NOT EXISTS(SELECT 1 FROM kr36_v4_ledger WHERE event_id=?) AND NOT EXISTS(SELECT 1 FROM kr36_v5_obs_jobs WHERE status IN('queued','running'))
  AND 6=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_obs_reserve_guard','kr36_v5_obs_reserve_apply','kr36_v5_obs_refund_guard','kr36_v5_obs_refund_apply','kr36_v5_obs_delivered','kr36_v5_obs_transition'))`).bind(event,b.sku,b.price,p.profile_id,identity.twitch_id,identity.login,event).run();
  const saved=await receipt();return saved?reply(saved,w.meta.changes!==1):send({ok:false,status:'obs_busy'});
 }catch{const saved=await receipt();return saved?reply(saved,true):send({ok:false,status:'obs_busy'})}
}
export async function obsV5(req,env,u,{json,response,readBody}){
 const p=u.pathname,m=req.method;
 if(u.origin!==env.ADMIN_ORIGIN)return json({error:'Forbidden'},403);
 if(m==='GET'&&p==='/obs')return response(PAGE,'text/html; charset=utf-8');
 if(m==='GET'&&p==='/obs/style.css')return response(STYLE,'text/css; charset=utf-8');
 if(m==='GET'&&p==='/obs/client.js')return response(CLIENT,'text/javascript; charset=utf-8');
 if(m!=='POST'||!tokenOK(req,env)||req.headers.get('Origin')!==env.ADMIN_ORIGIN)return json({error:'Unauthorized'},401);
 const db=env.DB;
 if(!db||!await installed(db))return json({error:'Not installed'},503);
 const b=await readBody(req);
 if(!b||typeof b.lease!=='string'||!UUID.test(b.lease))return json({error:'Invalid lease'},400);
 if(p==='/obs/poll'){
  await sweepObs(db);
  const state=await db.prepare("SELECT o.enabled,s.mode,m.enabled market_enabled FROM kr36_v5_obs_state o JOIN kr36_v4_state s ON s.id=o.id JOIN kr36_v5_market_state m ON m.id=s.id WHERE o.id=1").first();
  if(!state||state.enabled!==1||state.mode!=='live'||state.market_enabled!==1)return json({ok:true,active:false});
  if(b.ready!==true||!await ensureLive(db,env)){await db.prepare('UPDATE kr36_v5_obs_state SET heartbeat_until=0 WHERE id=1').run();return json({ok:true,active:false})}
  await db.prepare("UPDATE kr36_v5_obs_state SET heartbeat_until=unixepoch()+20 WHERE id=1 AND enabled=1").run();
  // Never redeliver a running job, even if a response was lost. It will be refunded on expiry.
  const next=await db.prepare("SELECT j.event_id,j.sku,p.twitch_login login FROM kr36_v5_obs_jobs j JOIN kr36_v4_profiles p ON p.profile_id=j.profile_id WHERE j.status='queued' AND j.expires_at>unixepoch() LIMIT 1").first();
  if(!next||!Object.hasOwn(EFFECTS,next.sku))return json({ok:true,active:true,job:null});
  const duration=EFFECTS[next.sku];
  const w=await db.prepare("UPDATE kr36_v5_obs_jobs SET status='running',lease=?,started_at=unixepoch(),expires_at=unixepoch()+? WHERE event_id=? AND status='queued' AND expires_at>unixepoch() AND EXISTS(SELECT 1 FROM kr36_v5_obs_ready)").bind(b.lease,duration+30,next.event_id).run();
  return json({ok:true,active:true,job:w.meta.changes===1?{id:next.event_id,sku:next.sku,login:next.login,duration}:null});
 }
 if(p==='/obs/finish'){
  if(!eventOK(b.id)||typeof b.success!=='boolean')return json({error:'Invalid receipt'},400);
  const j=await db.prepare('SELECT sku,status,lease,started_at,expires_at FROM kr36_v5_obs_jobs WHERE event_id=?').bind(b.id).first();
  if(!j||j.lease!==b.lease)return json({error:'Unknown delivery'},409);
  if(['delivered','refunded','refund_pending'].includes(j.status))return json({ok:true,status:j.status});
  if(b.success){
   const w=await db.prepare("UPDATE kr36_v5_obs_jobs SET status='delivered',finished_at=unixepoch() WHERE event_id=? AND lease=? AND status='running' AND expires_at>unixepoch() AND started_at+?<=unixepoch() AND EXISTS(SELECT 1 FROM kr36_v5_obs_ready)").bind(b.id,b.lease,EFFECTS[j.sku]).run();
   if(w.meta.changes!==1)return json({ok:false,status:'not_confirmed'},409);
   return json({ok:true,status:'delivered'});
  }
  await db.prepare("UPDATE kr36_v5_obs_jobs SET status='refund_pending' WHERE event_id=? AND lease=? AND status='running'").bind(b.id,b.lease).run();
  await sweepObs(db);
  const end=await db.prepare('SELECT status FROM kr36_v5_obs_jobs WHERE event_id=?').bind(b.id).first();
  return json({ok:true,status:end?.status||'refund_pending'});
 }
 return json({error:'Not found'},404);
}

export async function ownerObs(req,env,u,{json,readBody}){
 const db=env.DB;
 if(!await installed(db))return json({installed:false,secret_ready:TOKEN.test(env.KR36_OBS_TOKEN||'')});
 if(req.method==='POST'&&u.pathname==='/api/v5/obs/switch'){
  if(req.headers.get('Origin')!==env.ADMIN_ORIGIN)return json({error:'Запрос отклонён'},403);
  const b=await readBody(req);
  if(!b||typeof b.enabled!=='boolean'||b.confirmed!==true)return json({error:'Требуется подтверждение'},400);
  if(b.enabled&&!TOKEN.test(env.KR36_OBS_TOKEN||''))return json({error:'Настройте отдельный секрет OBS'},409);
  await db.prepare('UPDATE kr36_v5_obs_state SET enabled=?,heartbeat_until=0 WHERE id=1').bind(b.enabled?1:0).run();
  await sweepObs(db);
 }else if(req.method!=='GET'||u.pathname!=='/api/v5/obs')return json({error:'Метод не поддерживается'},405);
 await sweepObs(db);
 const s=await db.prepare("SELECT o.enabled,o.heartbeat_until,s.mode,m.enabled market_enabled,COALESCE(l.live_until,0) live_until,unixepoch() now,EXISTS(SELECT 1 FROM kr36_v5_obs_ready) ready FROM kr36_v5_obs_state o JOIN kr36_v4_state s ON s.id=o.id JOIN kr36_v5_market_state m ON m.id=s.id LEFT JOIN kr36_v5_stream_lease l ON l.id=s.id WHERE o.id=1").first();
 const rows=await db.prepare("SELECT status,COUNT(*) n FROM kr36_v5_obs_jobs GROUP BY status").all();
 const recent=await db.prepare("SELECT j.sku,j.status,j.price,p.twitch_login login,j.created_at FROM kr36_v5_obs_jobs j JOIN kr36_v4_profiles p ON p.profile_id=j.profile_id ORDER BY j.created_at DESC,j.event_id DESC LIMIT 20").all();
 return json({installed:true,secret_ready:TOKEN.test(env.KR36_OBS_TOKEN||''),enabled:s?.enabled===1,connected:s?.heartbeat_until>s?.now,live:s?.live_until>s?.now,ready:s?.ready===1,mode:s?.mode,market_enabled:s?.market_enabled===1,counts:Object.fromEntries((rows.results||[]).map(r=>[r.status,r.n])),recent:recent.results||[]});
}
