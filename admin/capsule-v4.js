// Website issues a non-secret daily code; only the linked Twitch chat identity can redeem it.
const LOGIN=/^[a-z0-9_]{3,25}$/;
const ID=/^[1-9][0-9]{0,24}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE=/^[A-F0-9]{8}$/;
const SERVICE=new Set(['wizebot','nightbot','streamelements','streamlabs','moobot','fossabot']);
const dayOf=n=>new Date(n*1000).toISOString().slice(0,10);
function roll(min,max){const n=max-min+1,a=new Uint32Array(1),limit=Math.floor(4294967296/n)*n;do{crypto.getRandomValues(a)}while(a[0]>=limit);return min+a[0]%n}
function newCode(){return Array.from(crypto.getRandomValues(new Uint8Array(4)),x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()}
export async function capsuleStatus(db){
 const r=await db.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('kr36_v4_capsule_state','kr36_v4_capsules')) installed,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_capsule_guard_v2','kr36_v4_capsule_apply')) capsule_triggers,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='kr36_v4_capsule_guard') obsolete_guard").first();
 if(!r||r.installed!==2||r.capsule_triggers!==2||r.obsolete_guard!==0)return {capsule_ready:false,capsule_triggers:r?.capsule_triggers||0,can_capsule:false};
 const s=await db.prepare('SELECT s.mode,c.enabled FROM kr36_v4_state s JOIN kr36_v4_capsule_state c ON c.id=s.id WHERE s.id=1').first();
 return {capsule_ready:!!s,capsule_triggers:2,can_capsule:!!s&&s.mode==='live'&&s.enabled===1};
}
export async function issueCapsule(db,b,send){
 if(!b||typeof b.login!=='string'||!LOGIN.test(b.login))return send({error:'Некорректный Twitch-ник'},400);
 if(SERVICE.has(b.login))return send({ok:false,status:'excluded'});
 if(!(await capsuleStatus(db)).can_capsule)return send({ok:false,status:'maintenance'});
 const now=Math.floor(Date.now()/1000),day=dayOf(now);
 const rows=(await db.prepare("SELECT p.profile_id FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='twitch' AND p.twitch_login=? LIMIT 2").bind(b.login).all()).results||[];
 if(rows.length!==1)return send({ok:false,status:'identity_pending'});
 const id=rows[0].profile_id;
 // Historical claimed capsules are never reissued on their original UTC day.
 const legacy=await db.prepare("SELECT 1 found FROM kr36_import_capsules a JOIN kr36_v4_state s ON s.snapshot_id=a.snapshot_id JOIN kr36_v4_profiles p ON p.source_key=a.source_key WHERE p.profile_id=? AND a.claim_date=? AND a.claimed=1 LIMIT 1").bind(id,day).first();
 if(legacy)return send({ok:false,status:'already_claimed'});
 await db.prepare(`INSERT INTO kr36_v4_capsules(profile_id,day,code,issued_at)
 SELECT p.profile_id,?,?,? FROM kr36_v4_profiles p WHERE p.profile_id=? AND p.identity_kind='twitch' AND p.twitch_login=?
 AND date('now')=? AND EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_capsule_state c ON c.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1)
 AND 2=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_capsule_guard_v2','kr36_v4_capsule_apply'))
 ON CONFLICT(profile_id,day) DO NOTHING`).bind(day,newCode(),now,id,b.login,day).run();
 const c=await db.prepare("SELECT c.code,c.claim_event FROM kr36_v4_capsules c JOIN kr36_v4_profiles p ON p.profile_id=c.profile_id WHERE c.profile_id=? AND c.day=? AND p.identity_kind='twitch' AND p.twitch_login=? AND date('now')=?").bind(id,day,b.login,day).first();
 if(!c||!(await capsuleStatus(db)).can_capsule)return send({ok:false,status:'maintenance_or_retry'});
 if(c.claim_event)return send({ok:false,status:'already_claimed'});
 return send({ok:true,status:'issued',login:b.login,day,code:'KRP-'+c.code,expires_at:(Math.floor(now/86400)+1)*86400});
}
export async function redeemCapsule(db,b,send){return redeem(db,b,send,false,'classic')}
async function redeem(db,b,send,web,protocol){
 if(!b||typeof b.event_id!=='string'||!UUID.test(b.event_id)||typeof b.twitch_id!=='string'||!ID.test(b.twitch_id)||typeof b.login!=='string'||!LOGIN.test(b.login)||typeof b.code!=='string'||!CODE.test(b.code))return send({error:'invalid_event'},400);
 if(SERVICE.has(b.login))return send({ok:false,status:'excluded'});
 const event=(web?'web:':'twitch:')+b.event_id.toLowerCase(),now=Math.floor(Date.now()/1000),day=dayOf(now);
 const receipt=()=>db.prepare(`SELECT l.kind,l.reason,l.xp_delta,l.isotopes_delta,l.xp_after,l.isotopes_after,p.twitch_id,c.code
 FROM kr36_v4_ledger l JOIN kr36_v4_profiles p ON p.profile_id=l.profile_id LEFT JOIN kr36_v4_capsules c ON c.claim_event=l.event_id WHERE l.event_id=?`).bind(event).first();
 const reply=(r,replay)=>r.kind!=='capsule'||r.twitch_id!==b.twitch_id||r.code!==b.code?send({error:'event_conflict'},409):send({ok:true,status:'applied',replay,event_id:b.event_id.toLowerCase(),outcome:r.reason,xp_delta:r.xp_delta,isotopes_delta:r.isotopes_delta,xp:r.xp_after,isotopes:r.isotopes_after});
 const prior=await receipt();if(prior)return reply(prior,true);
 if(!(await capsuleStatus(db)).can_capsule)return send({ok:false,status:'maintenance'});
 const p=await db.prepare(`SELECT p.profile_id,b.xp,b.isotopes,b.revision FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?`).bind(b.twitch_id,b.login).first();
 if(!p)return send({ok:false,status:'identity_pending'});
 const c=await db.prepare('SELECT code,claim_event FROM kr36_v4_capsules WHERE profile_id=? AND day=?').bind(p.profile_id,day).first();
 if(!c||c.code!==b.code)return send({ok:false,status:'invalid_code'});
 if(c.claim_event)return send({ok:false,status:'already_claimed'});
 const over=protocol==='classic'&&roll(1,100)<=10,gain=protocol==='stable'?60:protocol==='isotope'?40:over?100:roll(35,65),iso=protocol==='isotope'||over||roll(1,100)<=(protocol==='stable'?25:50)?1:0;
 if(p.xp+gain>2147483647||p.isotopes+iso>2147483647)return send({ok:false,status:'balance_limit'});
 const w=await db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason,created_at)
 SELECT ?,p.profile_id,'capsule',?,?,?,?,?,? FROM kr36_v4_profiles p JOIN kr36_v4_balances bal ON bal.profile_id=p.profile_id
 JOIN kr36_v4_capsules c ON c.profile_id=p.profile_id AND c.day=? AND c.code=? AND c.claim_event IS NULL
 WHERE p.profile_id=? AND p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=? AND bal.revision=? AND bal.xp=? AND bal.isotopes=?
 AND date('now')=? AND NOT EXISTS(SELECT 1 FROM kr36_v4_ledger WHERE event_id=?)
 AND NOT EXISTS(SELECT 1 FROM kr36_import_capsules a JOIN kr36_v4_state s ON s.snapshot_id=a.snapshot_id WHERE a.source_key=p.source_key AND a.claim_date=c.day AND a.claimed=1)
 AND EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_capsule_state t ON t.id=s.id WHERE s.id=1 AND s.mode='live' AND t.enabled=1)
 AND 2=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_capsule_guard_v2','kr36_v4_capsule_apply'))`).bind(event,gain,iso,p.xp+gain,p.isotopes+iso,over?'CAPSULE_OVERDRIVE':'CAPSULE_NORMAL',now,day,b.code,p.profile_id,b.twitch_id,b.login,p.revision,p.xp,p.isotopes,day,event).run();
 const saved=await receipt();if(saved)return reply(saved,w.meta.changes!==1);
 const after=await db.prepare('SELECT claim_event FROM kr36_v4_capsules WHERE profile_id=? AND day=?').bind(p.profile_id,day).first();
 return send({ok:false,status:after?.claim_event?'already_claimed':'retry'});
}

export async function playerCapsuleInfo(db,identity){
 const p=await db.prepare("SELECT p.profile_id,b.xp,b.isotopes FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=?").bind(identity.twitch_id,identity.login).first();
 if(!p||SERVICE.has(identity.login))return {status:'identity_pending'};
 const ready=await capsuleStatus(db);
 if(!ready.capsule_ready)return {status:'maintenance',xp:p.xp,isotopes:p.isotopes};
 const day=dayOf(Math.floor(Date.now()/1000));
 const claim=await db.prepare("SELECT l.reason outcome,l.xp_delta,l.isotopes_delta,l.xp_after,l.isotopes_after FROM kr36_v4_capsules c JOIN kr36_v4_ledger l ON l.event_id=c.claim_event WHERE c.profile_id=? AND c.day=?").bind(p.profile_id,day).first();
 if(claim)return {status:'already_claimed',receipt:claim,xp:p.xp,isotopes:p.isotopes};
 const legacy=await db.prepare("SELECT 1 found FROM kr36_import_capsules a JOIN kr36_v4_state s ON s.snapshot_id=a.snapshot_id JOIN kr36_v4_profiles p ON p.source_key=a.source_key WHERE p.profile_id=? AND a.claim_date=? AND a.claimed=1 LIMIT 1").bind(p.profile_id,day).first();
 if(legacy)return {status:'already_claimed',xp:p.xp,isotopes:p.isotopes};
 return {status:ready.can_capsule?'ready':'maintenance',xp:p.xp,isotopes:p.isotopes};
}
export async function openPlayerCapsule(db,identity,protocol,send){
 if(!['classic','stable','isotope'].includes(protocol))return send({error:'Некорректный протокол'},400);
 const info=await playerCapsuleInfo(db,identity);
 if(info.status!=='ready')return send({ok:false,...info});
 const issued=await issueCapsule(db,{login:identity.login},(data,status=200)=>({data,status}));
 if(!issued.data.ok)return send(issued.data,issued.status);
 if(issued.data.day!==dayOf(Math.floor(Date.now()/1000)))return send({ok:false,status:'retry'});
 const result=await redeem(db,{event_id:crypto.randomUUID(),twitch_id:identity.twitch_id,login:identity.login,code:issued.data.code.slice(4)},(data,status=200)=>({data,status}),true,protocol);
 if(result.data.ok)return send({...result.data,protocol},result.status);
 if(result.data.status==='already_claimed')return send({ok:false,...await playerCapsuleInfo(db,identity)});
 return send(result.data,result.status);
}
