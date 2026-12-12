// Authenticated ordinary Twitch chat; only live channel activity. No chat text stored.
const EXCLUDED=new Set(['kriptonilya36','wizebot','nightbot','streamelements','streamlabs','moobot','fossabot']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let cachedToken=null;
export async function ensureLive(db,env){
 const now=Math.floor(Date.now()/1000);
 const old=await db.prepare('SELECT checked_at,live_until FROM kr36_v5_stream_lease WHERE id=1').first();
 if(old&&old.checked_at>=now-30)return old.live_until>now;
 try{
  if(!env.TWITCH_CLIENT_ID||!env.TWITCH_CLIENT_SECRET||!/^\d+$/.test(env.TWITCH_OWNER_ID||''))return false;
  if(!cachedToken||cachedToken.client!==env.TWITCH_CLIENT_ID||cachedToken.until<=now){
   const res=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,grant_type:'client_credentials'}),signal:AbortSignal.timeout(6000)});
   if(!res.ok)return false;const t=await res.json();if(typeof t.access_token!=='string'||!Number.isSafeInteger(t.expires_in)||t.expires_in<=0)return false;
   cachedToken={client:env.TWITCH_CLIENT_ID,token:t.access_token,until:now+Math.max(1,t.expires_in-60)};
  }
  const res=await fetch('https://api.twitch.tv/helix/streams?user_id='+encodeURIComponent(env.TWITCH_OWNER_ID),{headers:{'Client-Id':env.TWITCH_CLIENT_ID,Authorization:'Bearer '+cachedToken.token},signal:AbortSignal.timeout(6000)});
  if(!res.ok){if(res.status===401)cachedToken=null;return false}
  const d=await res.json();if(!Array.isArray(d.data))return false;
  const live=d.data.some(x=>x.user_id===env.TWITCH_OWNER_ID&&x.type==='live');
  const checked=Math.floor(Date.now()/1000);
  await db.prepare('INSERT INTO kr36_v5_stream_lease(id,checked_at,live_until) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET checked_at=excluded.checked_at,live_until=excluded.live_until WHERE excluded.checked_at>=checked_at').bind(checked,live?checked+30:0).run();
  return live;
 }catch{return false}
}
export async function chatStatus(db){
 const r=await db.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('kr36_v4_chat_state','kr36_v5_chat_days','kr36_v5_stream_lease')) installed,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_chat_guard_v2','kr36_v5_chat_apply_v2')) chat_triggers,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_chat_guard','kr36_v4_chat_apply','kr36_v5_chat_guard','kr36_v5_chat_apply')) obsolete,(SELECT COUNT(*) FROM sqlite_master WHERE type='view' AND name='kr36_v5_chat_quote') quote").first();
 if(!r||r.installed!==3||r.chat_triggers!==2||r.obsolete!==0||r.quote!==1)return {chat_triggers:r?.chat_triggers||0,chat_ready:false,can_chat:false};
 const s=await db.prepare('SELECT s.mode,c.enabled FROM kr36_v4_state s JOIN kr36_v4_chat_state c ON c.id=s.id WHERE s.id=1').first();
 return {chat_triggers:2,chat_ready:!!s,can_chat:!!s&&s.mode==='live'&&s.enabled===1};
}
export async function chatV4(db,env,b,send){
 if(!b||typeof b.event_id!=='string'||!UUID.test(b.event_id)||typeof b.twitch_id!=='string'||!(/^[1-9][0-9]{0,24}$/).test(b.twitch_id)||typeof b.login!=='string'||!(/^[a-z0-9_]{3,25}$/).test(b.login))return send({error:'invalid_event'},400);
 if(b.twitch_id===env.TWITCH_OWNER_ID||EXCLUDED.has(b.login))return send({ok:false,status:'excluded',retry_after:600});
 const event='twitch:'+b.event_id.toLowerCase();
 const receipt=()=>db.prepare('SELECT l.kind,l.reason,l.xp_delta,l.isotopes_delta,l.xp_after,l.isotopes_after,p.twitch_id FROM kr36_v4_ledger l JOIN kr36_v4_profiles p ON p.profile_id=l.profile_id WHERE l.event_id=?').bind(event).first();
 const replay=(r,repeated)=>r.kind!=='chat_activity'||r.twitch_id!==b.twitch_id?send({error:'event_conflict'},409):send({ok:true,status:'applied',replay:repeated,event_id:b.event_id.toLowerCase(),xp_delta:r.xp_delta,isotopes_delta:r.isotopes_delta,xp:r.xp_after,isotopes:r.isotopes_after,active_day:['CHAT_DAY_V5','CHAT_DAY_COFFEE_V5'].includes(r.reason),coffee:['CHAT_COFFEE_V5','CHAT_DAY_COFFEE_V5'].includes(r.reason),retry_after:600});
 const prior=await receipt();if(prior)return replay(prior,true);
 const s=await chatStatus(db);if(!s.can_chat)return send({ok:false,status:'maintenance',retry_after:60});
 const profile=await db.prepare("SELECT p.profile_id FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?").bind(b.twitch_id,b.login).first();
 if(!profile)return send({ok:false,status:'identity_pending',retry_after:300});
 if(!await ensureLive(db,env))return send({ok:false,status:'offline',retry_after:60});
 const w=await db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason,created_at)
 SELECT ?,q.profile_id,'chat_activity',q.gain,q.iso_gain,q.xp+q.gain,q.isotopes+q.iso_gain,CASE WHEN q.qualified_now=1 AND q.coffee_now=1 THEN 'CHAT_DAY_COFFEE_V5' WHEN q.qualified_now=1 THEN 'CHAT_DAY_V5' WHEN q.coffee_now=1 THEN 'CHAT_COFFEE_V5' ELSE 'CHAT_V5' END,unixepoch()
 FROM kr36_v5_chat_quote q WHERE q.profile_id=? AND q.twitch_id=? AND q.twitch_login=?
 AND NOT EXISTS(SELECT 1 FROM kr36_v4_ledger WHERE event_id=?)
 AND EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_chat_state c ON c.id=s.id JOIN kr36_v5_stream_lease l ON l.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1 AND l.live_until>unixepoch())
 AND 2=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v5_chat_guard_v2','kr36_v5_chat_apply_v2'))
 AND NOT EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_chat_guard','kr36_v4_chat_apply','kr36_v5_chat_guard','kr36_v5_chat_apply'))`).bind(event,profile.profile_id,b.twitch_id,b.login,event).run();
 const saved=await receipt();if(saved)return replay(saved,w.meta.changes!==1);
 const now=Math.floor(Date.now()/1000),d=await db.prepare("SELECT messages FROM kr36_v5_chat_days WHERE profile_id=? AND day=date('now')").bind(profile.profile_id).first();
 if(d?.messages>=12)return send({ok:false,status:'daily_limit',retry_after:Math.max(1,(Math.floor(now/86400)+1)*86400-now)});
 const cd=await db.prepare("SELECT available_at FROM kr36_v4_cooldowns WHERE profile_id=? AND action='chat_xp'").bind(profile.profile_id).first();
 return send({ok:false,status:'cooldown_or_retry',retry_after:Math.max(1,(cd?.available_at||now+30)-now)});
}
