// Preserve legacy cat rewards; all balance writes stay in D1.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SERVICE=new Set(['wizebot','nightbot','streamelements','streamlabs','moobot','fossabot']);
function roll(min,max){const n=max-min+1,a=new Uint32Array(1),limit=Math.floor(4294967296/n)*n;do{crypto.getRandomValues(a)}while(a[0]>=limit);return min+a[0]%n}
export async function catStatus(db){
 const q=await db.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='kr36_v4_cat_state') installed,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_cat_guard','kr36_v5_cat_apply')) cat_triggers,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_cat_guard','kr36_v4_cat_apply')) obsolete").first();
 if(!q||q.installed!==1||q.cat_triggers!==2||q.obsolete!==0)return {cat_ready:false,cat_triggers:q?.cat_triggers||0,can_cat:false};
 const s=await db.prepare('SELECT s.mode,c.enabled FROM kr36_v4_state s JOIN kr36_v4_cat_state c ON c.id=s.id WHERE s.id=1').first();
 return {cat_ready:!!s,cat_triggers:2,can_cat:!!s&&s.mode==='live'&&s.enabled===1};
}
export async function catV4(db,env,b,send){
 if(!b||typeof b.event_id!=='string'||!UUID.test(b.event_id)||typeof b.twitch_id!=='string'||!(/^[1-9][0-9]{0,24}$/).test(b.twitch_id)||typeof b.login!=='string'||!(/^[a-z0-9_]{3,25}$/).test(b.login)||!['pet','feed','bite'].includes(b.action))return send({error:'invalid_event'},400);
 if(SERVICE.has(b.login))return send({ok:false,status:'excluded'});
 const event='twitch:'+b.event_id.toLowerCase(),kind='cat_'+b.action,now=Math.floor(Date.now()/1000),day=Math.floor(now/86400)*86400;
 const receipt=()=>db.prepare('SELECT l.kind,l.reason,l.xp_delta,l.isotopes_delta,l.xp_after,l.isotopes_after,p.twitch_id FROM kr36_v4_ledger l JOIN kr36_v4_profiles p ON p.profile_id=l.profile_id WHERE l.event_id=?').bind(event).first();
 const reply=(r,replay)=>r.kind!==kind||r.twitch_id!==b.twitch_id?send({error:'event_conflict'},409):send({ok:true,status:'applied',replay,event_id:b.event_id.toLowerCase(),action:b.action,outcome:r.reason,animation:r.reason==='PET_GIFT'||r.reason==='FEED_GIFT'?'PURR_GIFT':r.reason==='BITE_DODGE'||r.reason==='PET_IDLE'?'PET':r.reason==='FEED_IDLE'?'FEED':r.reason,xp_delta:r.xp_delta,isotopes_delta:r.isotopes_delta,xp:r.xp_after,isotopes:r.isotopes_after});
 const prior=await receipt();if(prior)return reply(prior,true);
 const s=await catStatus(db);if(!s.can_cat)return send({ok:false,status:'maintenance'});
 const p=await db.prepare(`SELECT p.profile_id,b.xp,b.isotopes,b.revision,
 (SELECT COALESCE(SUM(xp_delta),0) FROM kr36_v4_ledger WHERE profile_id=p.profile_id AND kind IN ('cat_pet','cat_feed','cat_bite') AND created_at>=?) earned,
 (SELECT COALESCE(SUM(isotopes_delta),0) FROM kr36_v4_ledger WHERE profile_id=p.profile_id AND kind='cat_feed' AND created_at>=?) iso_earned,
 (SELECT COUNT(*) FROM kr36_v4_ledger WHERE profile_id=p.profile_id AND kind=? AND reason IN ('PET','PET_GIFT','FEED','FEED_GIFT') AND created_at>=?) reward_count,
 (SELECT COALESCE(MAX(available_at),0) FROM kr36_v4_cooldowns WHERE profile_id=p.profile_id AND action=?) until_at
 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON p.profile_id=b.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?`).bind(day,day,kind,day,kind,b.twitch_id,b.login).first();
 if(!p)return send({ok:false,status:'identity_pending'});
 if(p.until_at>now)return send({ok:false,status:'cooldown',retry_after:p.until_at-now});
 let gain=0,iso=0,outcome;
 if(b.action==='bite'){outcome=roll(1,100)<=40?'BITE':'BITE_DODGE'}
 else if(p.reward_count>=2||p.earned+(b.action==='pet'?10:7)>34){outcome=b.action==='pet'?'PET_IDLE':'FEED_IDLE'}
 else if(b.action==='feed'){gain=7;iso=p.iso_earned===0&&p.isotopes<2147483647&&roll(1,100)<=5?1:0;outcome=iso?'FEED_GIFT':'FEED'}
 else{const gift=roll(1,100)<=10;gain=gift?10:5;outcome=gift?'PET_GIFT':'PET'}
 gain=Math.min(gain,2147483647-p.xp);
 // Compare revision and identity again at commit; all cap/cooldown checks also live in SQL.
 const w=await db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason,created_at)
 SELECT ?,p.profile_id,?,?,?,?,?,?,? FROM kr36_v4_profiles p JOIN kr36_v4_balances bal ON bal.profile_id=p.profile_id
 WHERE p.profile_id=? AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=? AND bal.revision=? AND bal.xp=? AND bal.isotopes=?
 AND NOT EXISTS(SELECT 1 FROM kr36_v4_ledger WHERE event_id=?)
 AND NOT EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=p.profile_id AND action=? AND available_at>?)
 AND EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_cat_state c ON c.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1)
 AND 2=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_cat_guard','kr36_v5_cat_apply'))
 AND NOT EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_cat_guard','kr36_v4_cat_apply'))`).bind(event,kind,gain,iso,p.xp+gain,p.isotopes+iso,outcome,now,p.profile_id,b.twitch_id,b.login,p.revision,p.xp,p.isotopes,event,kind,now).run();
 const saved=await receipt();return saved?reply(saved,w.meta.changes!==1):send({ok:false,status:'retry'});
}
