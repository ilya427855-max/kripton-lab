// Ordinary Twitch chat activity. No message content is transmitted or stored.
const EXCLUDED=new Set(['kriptonilya36','wizebot','nightbot','streamelements','streamlabs','moobot','fossabot']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function chatStatus(db){
 const r=await db.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='kr36_v4_chat_state') installed,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_chat_guard','kr36_v4_chat_apply')) chat_triggers").first();
 if(!r||r.installed!==1||r.chat_triggers!==2)return {chat_triggers:r?.chat_triggers||0,chat_ready:false,can_chat:false};
 const s=await db.prepare("SELECT s.mode,c.enabled FROM kr36_v4_state s JOIN kr36_v4_chat_state c ON c.id=s.id WHERE s.id=1").first();
 return {chat_triggers:2,chat_ready:!!s,can_chat:!!s&&s.mode==='live'&&s.enabled===1};
}
export async function chatV4(db,env,b,send){
 if(!b||typeof b.event_id!=='string'||!UUID.test(b.event_id)||typeof b.twitch_id!=='string'||!(/^[1-9][0-9]{0,24}$/).test(b.twitch_id)||typeof b.login!=='string'||!(/^[a-z0-9_]{3,25}$/).test(b.login))return send({error:'invalid_event'},400);
 if(b.twitch_id===env.TWITCH_OWNER_ID||EXCLUDED.has(b.login))return send({ok:false,status:'excluded',retry_after:600});
 const event='twitch:'+b.event_id.toLowerCase(),now=Math.floor(Date.now()/1000);
 const receipt=()=>db.prepare("SELECT l.kind,l.xp_delta,l.xp_after,l.isotopes_after,p.twitch_id FROM kr36_v4_ledger l JOIN kr36_v4_profiles p ON p.profile_id=l.profile_id WHERE l.event_id=?").bind(event).first();
 const replay=(r,repeated)=>r.kind!=='chat_activity'||r.twitch_id!==b.twitch_id?send({error:'event_conflict'},409):send({ok:true,status:'applied',replay:repeated,event_id:b.event_id.toLowerCase(),xp_delta:r.xp_delta,xp:r.xp_after,isotopes:r.isotopes_after,retry_after:1});
 const prior=await receipt();if(prior)return replay(prior,true);
 const s=await chatStatus(db);if(!s.can_chat)return send({ok:false,status:'maintenance',retry_after:60});
 const profile=await db.prepare("SELECT p.profile_id FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?").bind(b.twitch_id,b.login).first();
 if(!profile)return send({ok:false,status:'identity_pending',retry_after:300});
 // Compute from current balance within the INSERT; the trigger verifies and commits cooldowns atomically.
 const w=await db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason,created_at)
 SELECT ?,q.profile_id,'chat_activity',q.gain,0,q.xp+q.gain,q.isotopes,'CHAT',?
 FROM (SELECT p.profile_id,b.xp,b.isotopes,
 CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=p.profile_id AND action='chat_xp' AND available_at>?) THEN MIN(5,2147483647-b.xp) ELSE 0 END gain
 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id
 WHERE p.profile_id=? AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?) q
 WHERE (q.gain>0 OR NOT EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=q.profile_id AND action='chat_day' AND available_at>?))
 AND NOT EXISTS(SELECT 1 FROM kr36_v4_ledger WHERE event_id=?)
 AND EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_chat_state c ON c.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1)
 AND 2=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_chat_guard','kr36_v4_chat_apply'))`).bind(event,now,now,profile.profile_id,b.twitch_id,b.login,now,event).run();
 const saved=await receipt();
 // Wake at the earlier of the XP cooldown or UTC midnight, including after a zero-XP day event.
 const cd=await db.prepare("SELECT COALESCE(MAX(CASE WHEN action='chat_xp' THEN available_at END),0) xp_at,COALESCE(MAX(CASE WHEN action='chat_day' THEN available_at END),0) day_at FROM kr36_v4_cooldowns WHERE profile_id=?").bind(profile.profile_id).first();
 const wait=Math.max(1,Math.min(cd?.xp_at>now?cd.xp_at-now:1,cd?.day_at>now?cd.day_at-now:1));
 if(saved){
  if(saved.kind!=='chat_activity'||saved.twitch_id!==b.twitch_id)return send({error:'event_conflict'},409);
  return send({ok:true,status:'applied',replay:w.meta.changes!==1,event_id:b.event_id.toLowerCase(),xp_delta:saved.xp_delta,xp:saved.xp_after,isotopes:saved.isotopes_after,retry_after:wait});
 }
 return send({ok:false,status:'cooldown_or_retry',retry_after:Math.max(1,wait)});
}
