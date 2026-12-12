// Explicit registration and verified login refresh. Never auto-claim imported profiles.
export async function findTwitch(env,id,login){
 const t=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,grant_type:'client_credentials'}),signal:AbortSignal.timeout(6000)});
 if(!t.ok)throw Error('twitch_token');
 const token=await t.json();if(typeof token.access_token!=='string'||!token.access_token)throw Error('twitch_token');
 const url=new URL('https://api.twitch.tv/helix/users');url.searchParams.set('id',id);
 const r=await fetch(url,{headers:{'Client-Id':env.TWITCH_CLIENT_ID,Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error('twitch_lookup');
 const v=await r.json();if(!Array.isArray(v.data))throw Error('twitch_lookup');
 return v.data.length===1&&v.data[0].id===id&&v.data[0].login===login;
}
const BY_ID=`SELECT p.profile_id,p.twitch_login,b.xp,b.isotopes FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=?`;
export async function registerV4(db,env,b,send){
 if(!b||typeof b.twitch_id!=='string'||!(/^[1-9][0-9]{0,24}$/).test(b.twitch_id)||typeof b.login!=='string'||!(/^[a-z0-9_]{3,25}$/).test(b.login)||typeof b.event_id!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).test(b.event_id))return send({error:'invalid_event'},400);
 const id=b.twitch_id,login=b.login;
 if(login==='wizebot')return send({ok:false,status:'service_account'});
 const lookup=()=>db.prepare(BY_ID).bind(id).first();
 const receipt=(p,status)=>send({ok:true,status,login:p.twitch_login,xp:p.xp,isotopes:p.isotopes});
 let p=await lookup();
 if(p&&p.twitch_login===login)return receipt(p,'linked');
 const state=await db.prepare('SELECT mode FROM kr36_v4_state WHERE id=1').first();
 if(!state||state.mode!=='live')return send({ok:false,status:'maintenance'});
 // A matching unverified legacy login must go through owner review. Never copy or merge it.
 const occupied=await db.prepare(`SELECT profile_id FROM kr36_v4_profiles WHERE (identity_kind='legacy_login' AND source_key=?) OR (identity_kind='twitch' AND twitch_login=? AND twitch_id<>?) LIMIT 1`).bind(login,login,id).first();
 if(occupied)return send({ok:false,status:'identity_pending'});
 try{if(!await findTwitch(env,id,login))return send({ok:false,status:'identity_mismatch'})}
 catch{return send({ok:false,status:'twitch_unavailable'})}
 if(p){
  await db.prepare(`UPDATE kr36_v4_profiles SET twitch_login=? WHERE profile_id=? AND identity_kind='twitch' AND twitch_id=? AND twitch_login=?
  AND EXISTS (SELECT 1 FROM kr36_v4_state WHERE id=1 AND mode='live')
  AND NOT EXISTS (SELECT 1 FROM kr36_v4_profiles q WHERE (q.identity_kind='legacy_login' AND q.source_key=?) OR (q.identity_kind='twitch' AND q.twitch_login=? AND q.twitch_id<>?))`).bind(login,p.profile_id,id,p.twitch_login,login,login,id).run();
  const after=await lookup();
  return after&&after.twitch_login===login?receipt(after,'renamed'):send({ok:false,status:'retry'});
 }
 // D1 batch is atomic. The new profile, zero balance and opening ledger entry commit together.
 const key='twitch:'+id;
 const results=await db.batch([
  db.prepare(`INSERT INTO kr36_v4_profiles(source_key,identity_kind,twitch_id,twitch_login,active_days,experiments,accidents,title,badge)
  SELECT ?,'twitch',?,?,0,0,0,'',''
  WHERE EXISTS (SELECT 1 FROM kr36_v4_state WHERE id=1 AND mode='live')
  AND NOT EXISTS (SELECT 1 FROM kr36_v4_profiles WHERE twitch_id=? OR (identity_kind='legacy_login' AND source_key=?) OR (identity_kind='twitch' AND twitch_login=?))
  ON CONFLICT DO NOTHING`).bind(key,id,login,id,login,login),
  db.prepare(`INSERT INTO kr36_v4_balances(profile_id,xp,isotopes)
  SELECT profile_id,0,0 FROM kr36_v4_profiles WHERE source_key=? AND identity_kind='twitch' AND twitch_id=? AND twitch_login=?
  AND EXISTS (SELECT 1 FROM kr36_v4_state WHERE id=1 AND mode='live')
  ON CONFLICT(profile_id) DO NOTHING`).bind(key,id,login),
  db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason)
  SELECT ?,p.profile_id,'opening',0,0,0,0,'New verified Twitch account' FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id
  WHERE p.source_key=? AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=? AND b.revision=0 AND b.xp=0 AND b.isotopes=0
  AND EXISTS (SELECT 1 FROM kr36_v4_state WHERE id=1 AND mode='live')
  ON CONFLICT(event_id) DO NOTHING`).bind('opening:'+key,key,id,login)
 ]);
 p=await lookup();
 return p&&p.twitch_login===login?receipt(p,results[0].meta.changes===1?'registered':'linked'):send({ok:false,status:'retry'});
}
