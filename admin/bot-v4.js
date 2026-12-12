import { capsuleStatus, redeemCapsule } from './capsule-v4.js';
import { catStatus, catV4 } from './cat-v4.js';
import { chatStatus, chatV4 } from './chat-v4.js';
import { registerV4 } from './register-v4.js';
// Authenticated Streamer.bot bridge. No public game writes and no automatic identity claims.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOGIN=/^[a-z0-9_]{3,25}$/;
const TWITCH_ID=/^[1-9][0-9]{0,24}$/;
const THRESHOLDS=[0,100,250,450,700,1000,1400,1900,2500,3200,4000,5000,6200,7600,9200,11000,13200,15800,18800,22500];
function tokenOK(req,env){
 const secret=env.KR36_BOT_TOKEN,auth=req.headers.get('Authorization')||'';
 if(typeof secret!=='string'||!(/^[a-f0-9]{64}$/i).test(secret)||!auth.startsWith('Bearer '))return false;
 const supplied=auth.slice(7);
 if(supplied.length!==secret.length)return false;
 let difference=0;
 for(let i=0;i<secret.length;i++)difference|=secret.charCodeAt(i)^supplied.charCodeAt(i);
 return difference===0;
}
function randomInt(min,max){
 const range=max-min+1,limit=Math.floor(4294967296/range)*range,a=new Uint32Array(1);
 do{crypto.getRandomValues(a)}while(a[0]>=limit);
 return min+a[0]%range;
}
function rollExperiment(kind,xp,isotopes){
 const roll=randomInt(1,100);let gain,iso=0,outcome;
 if(kind==='catalyst'){
  iso=-2;
  if(roll<=35){gain=-randomInt(60,100);outcome='ACCIDENT'}
  else{gain=randomInt(80,150);outcome='SUPER_SYNTHESIS'}
 }else if(roll<=10){gain=-randomInt(65,100);outcome='ACCIDENT'}
 else if(roll<=32){gain=-randomInt(15,55);outcome='UNSTABLE'}
 else if(roll===36){gain=36;iso=1;outcome='QUANTUM_36'}
 else if(roll<=72){gain=randomInt(15,45);outcome='NORMAL'}
 else if(roll<=92){gain=randomInt(50,95);outcome='GREAT'}
 else{gain=randomInt(100,150);iso=1;outcome='DISCOVERY'}
 let floor=0;for(const t of THRESHOLDS)if(xp>=t)floor=t;
 const nextXp=Math.max(floor,Math.min(2147483647,xp+gain));
 const nextIso=Math.min(2147483647,isotopes+iso);
 return {outcome,xp_delta:nextXp-xp,isotopes_delta:nextIso-isotopes,xp_after:nextXp,isotopes_after:nextIso};
}
async function getState(db){
 return db.prepare(`SELECT s.mode,t.experiments_enabled,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_experiment_guard','kr36_v4_experiment_apply')) experiment_triggers
 FROM kr36_v4_state s JOIN kr36_v4_bot_state t ON t.id=s.id WHERE s.id=1`).first();
}
function ready(s){return !!s&&s.experiment_triggers===2}
function enabled(s){return ready(s)&&s.mode==='live'&&s.experiments_enabled===1}
export async function botV4(req,env,u,{json,readBody}){
 const send=(data,status=200)=>json({version:'4-bot',source:'d1',...data},status);
 if(u.origin!==env.ADMIN_ORIGIN||req.headers.get('Origin')||req.headers.get('Cookie'))return send({error:'forbidden'},403);
 if(!tokenOK(req,env))return send({error:'unauthorized'},401);
 if(!env.DB)return send({error:'database_unavailable'},503);
 const db=env.DB;
 if(u.pathname==='/bot/v4/status'&&req.method==='GET'){
  const s=await getState(db);
  if(!s)return send({error:'schema_unavailable'},503);
  return send({ok:true,authenticated:true,mode:s.mode,experiment_triggers:s.experiment_triggers,experiments_ready:ready(s),can_experiment:enabled(s),...await chatStatus(db),...await catStatus(db),...await capsuleStatus(db)});
 }
 if(u.pathname==='/bot/v4/capsule'&&req.method==='POST')return redeemCapsule(db,await readBody(req),send);
 if(u.pathname==='/bot/v4/cat'&&req.method==='POST')return catV4(db,env,await readBody(req),send);
 if(u.pathname==='/bot/v4/chat'&&req.method==='POST')return chatV4(db,env,await readBody(req),send);
 if(u.pathname==='/bot/v4/register'&&req.method==='POST')return registerV4(db,env,await readBody(req),send);
 if(u.pathname!=='/bot/v4/experiment'||req.method!=='POST')return send({error:'not_found'},404);
 const b=await readBody(req);
 if(!b||typeof b.event_id!=='string'||!UUID.test(b.event_id)||typeof b.twitch_id!=='string'||!TWITCH_ID.test(b.twitch_id)||typeof b.login!=='string'||!LOGIN.test(b.login)||!['experiment','catalyst'].includes(b.action))return send({error:'invalid_event'},400);
 const event='twitch:'+b.event_id.toLowerCase(),now=Math.floor(Date.now()/1000);
 // Replays must return the original result, even if the feature is later disabled.
 const receipt=()=>db.prepare(`SELECT l.event_id,l.profile_id,l.kind,l.xp_delta,l.isotopes_delta,l.xp_after,l.isotopes_after,l.reason AS outcome,l.created_at,p.twitch_id,p.twitch_login
 FROM kr36_v4_ledger l JOIN kr36_v4_profiles p ON p.profile_id=l.profile_id WHERE l.event_id=?`).bind(event).first();
 const replay=(r,repeated)=>{
  if(r.twitch_id!==b.twitch_id||r.kind!==b.action)return send({error:'event_conflict'},409);
  return send({ok:true,status:'applied',replay:repeated,event_id:b.event_id.toLowerCase(),action:r.kind,outcome:r.outcome,xp_delta:r.xp_delta,isotopes_delta:r.isotopes_delta,xp:r.xp_after,isotopes:r.isotopes_after});
 };
 const prior=await receipt();if(prior)return replay(prior,true);
 const s=await getState(db);
 if(!enabled(s))return send({ok:false,status:'maintenance'});
 // Only previously verified identities; do not claim a legacy username automatically.
 const p=await db.prepare(`SELECT p.profile_id,p.twitch_login,b.xp,b.isotopes,b.revision FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id
 WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?`).bind(b.twitch_id,b.login).first();
 if(!p)return send({ok:false,status:'identity_pending'});
 const cd=await db.prepare('SELECT COALESCE(MAX(available_at),0) until_at FROM kr36_v4_cooldowns WHERE profile_id=? AND action IN (?,?)').bind(p.profile_id,b.action,'experiment_lock').first();
 if(cd&&cd.until_at>now)return send({ok:false,status:'cooldown',retry_after:cd.until_at-now});
 if(b.action==='catalyst'&&p.isotopes<2)return send({ok:false,status:'insufficient_isotopes'});
 const r=rollExperiment(b.action,p.xp,p.isotopes);
 // One guarded insert plus SQLite triggers. No separate balance update, no lost-update race.
 const write=await db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason,created_at)
 SELECT ?,p.profile_id,?,?,?,?,?,?,? FROM kr36_v4_profiles p JOIN kr36_v4_balances bal ON bal.profile_id=p.profile_id
 WHERE p.profile_id=? AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=? AND bal.revision=? AND bal.xp=? AND bal.isotopes=?
 AND NOT EXISTS (SELECT 1 FROM kr36_v4_ledger WHERE event_id=?)
 AND NOT EXISTS (SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=p.profile_id AND action IN (?,?) AND available_at>?)
 AND EXISTS (SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_bot_state t ON t.id=s.id WHERE s.id=1 AND s.mode='live' AND t.experiments_enabled=1)
 AND 2=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_experiment_guard','kr36_v4_experiment_apply'))`).bind(event,b.action,r.xp_delta,r.isotopes_delta,r.xp_after,r.isotopes_after,r.outcome,now,p.profile_id,b.twitch_id,b.login,p.revision,p.xp,p.isotopes,event,b.action,'experiment_lock',now).run();
 const saved=await receipt();if(saved)return replay(saved,write.meta.changes!==1);
 // A concurrent credit, cooldown or mode transition invalidated our revision; no write occurred.
 return send({ok:false,status:'retry'});
}
