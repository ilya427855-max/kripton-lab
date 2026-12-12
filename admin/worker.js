import { obsV5, sweepObs, ownerObs } from './obs-v5.js';
import { publicCosmetics, publicMilestones } from './market-v5.js';
import { playerV4, isPlayerCallback } from './player-v4.js';
import { capsuleStatus, issueCapsule } from './capsule-v4.js';
import { identityV4 } from './identity-v4.js';
import { botV4 } from './bot-v4.js';
import HTML from './admin.html';
import CSS from './admin.css';
import CLIENT from './admin-client.txt';
const SESSION='__Host-kr36_admin',STATE='__Host-kr36_state';
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const loginPattern=/^[a-z0-9_]{3,25}$/;
const now=()=>Math.floor(Date.now()/1000);
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const response=(body,type,status=200,extra={})=>new Response(body,{status,headers:{...headers,'Content-Type':type,...extra}});
const json=(body,status=200)=>response(JSON.stringify(body),'application/json; charset=utf-8',status);
const cookie=(name,value,age)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
function cookies(req){return Object.fromEntries((req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.includes('=')).map(x=>[x.slice(0,x.indexOf('=')),x.slice(x.indexOf('=')+1)]));}
function redirect(url,set=[]){const h=new Headers({...headers,Location:url});for(const c of set)h.append('Set-Cookie',c);return new Response(null,{status:303,headers:h});}
function config(env){if(!env.DB||!env.TWITCH_CLIENT_ID||!env.TWITCH_CLIENT_SECRET||!/^\d+$/.test(env.TWITCH_OWNER_ID||'')||!env.ADMIN_ORIGIN)return false;try{const u=new URL(env.ADMIN_ORIGIN);return u.protocol==='https:'&&u.origin===env.ADMIN_ORIGIN;}catch{return false;}}
function validReward(b){return b&&typeof b==='object'&&typeof b.id==='string'&&idPattern.test(b.id)&&typeof b.login==='string'&&loginPattern.test(b.login)&&Number.isSafeInteger(b.xp)&&b.xp>=-100000&&b.xp<=100000&&Number.isSafeInteger(b.isotopes)&&b.isotopes>=-10000&&b.isotopes<=10000&&(b.xp!==0||b.isotopes!==0)&&typeof b.reason==='string'&&b.reason.trim().length>=3&&b.reason.trim().length<=200;}
async function readBody(req){if(!(req.headers.get('Content-Type')||'').startsWith('application/json'))return null;const length=Number(req.headers.get('Content-Length')||0);if(length>4096)return null;const reader=req.body?.getReader();if(!reader)return null;let size=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return null;}chunks.push(value);}const all=new Uint8Array(size);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length;}return JSON.parse(new TextDecoder().decode(all));}catch{return null;}}
async function session(req,env){const token=cookies(req)[SESSION];if(!/^[a-f0-9]{64}$/.test(token||''))return null;const s=await env.DB.prepare('SELECT owner_id,owner_login,expires_at FROM sessions WHERE token_hash=? AND expires_at>?').bind(await hash(token),now()).first();return s&&s.owner_id===env.TWITCH_OWNER_ID?s:null;}
// V4 migration preview: imported snapshot is read-only. Existing economy stays unchanged.
async function previewV4(req,env,u){
 const path=u.pathname;
 if(req.method!=='GET')return json({error:'Только чтение'},405);
 if(path!=='/api/v4/status'&&path!=='/api/v4/profile')return json({error:'Не найдено'},404);
 const snapshots=(await env.DB.prepare('SELECT snapshot_id FROM kr36_import_snapshots LIMIT 2').all()).results||[];
 if(snapshots.length!==1)return json({error:'Нужен ровно один проверяемый импорт'},409);
 const id=snapshots[0].snapshot_id;
 if(path==='/api/v4/status'){
  const row=await env.DB.prepare(`SELECT s.expected_users,s.expected_xp,s.expected_isotopes,s.expected_achievements,s.expected_capsules,s.expected_records,
   (SELECT COUNT(*) FROM kr36_import_users WHERE snapshot_id=s.snapshot_id) profiles,
   (SELECT COALESCE(SUM(xp),0) FROM kr36_import_users WHERE snapshot_id=s.snapshot_id) total_xp,
   (SELECT COALESCE(SUM(isotopes),0) FROM kr36_import_users WHERE snapshot_id=s.snapshot_id) total_kr36,
   (SELECT COUNT(*) FROM kr36_import_achievements WHERE snapshot_id=s.snapshot_id) achievements,
   (SELECT COUNT(*) FROM kr36_import_capsules WHERE snapshot_id=s.snapshot_id) capsules,
   (SELECT COUNT(*) FROM kr36_import_reactor WHERE snapshot_id=s.snapshot_id) reactor_records
   FROM kr36_import_snapshots s WHERE s.snapshot_id=?`).bind(id).first();
  if(!row)return json({error:'Импорт не найден'},409);
  const actual={profiles:row.profiles,total_xp:row.total_xp,total_kr36:row.total_kr36,achievements:row.achievements,capsules:row.capsules,reactor_records:row.reactor_records};
  const expected={profiles:row.expected_users,total_xp:row.expected_xp,total_kr36:row.expected_isotopes,achievements:row.expected_achievements,capsules:row.expected_capsules,reactor_records:row.expected_records};
  const verified=Object.keys(actual).every(k=>actual[k]===expected[k]);
  return json({version:'4-preview',mode:'read-only',source:'d1-import',verified,actual,expected},verified?200:409);
 }
 const login=u.searchParams.get('login');
 if(!loginPattern.test(login||''))return json({error:'Некорректный Twitch-ник'},400);
 const user=await env.DB.prepare("SELECT source_key AS login,xp,isotopes,active_days,experiments,accidents,title,badge FROM kr36_import_users WHERE snapshot_id=? AND source_key=? AND identity_kind='legacy_login'").bind(id,login).first();
 if(!user)return json({error:'Досье не найдено'},404);
 const achievements=(await env.DB.prepare('SELECT achievement_id FROM kr36_import_achievements WHERE snapshot_id=? AND source_key=? ORDER BY position').bind(id,login).all()).results||[];
 return json({version:'4-preview',mode:'read-only',source:'d1-import',identity:'legacy_login_unverified',...user,achievements:achievements.map(a=>a.achievement_id)});
}
// V4 working economy: separate from archived import and legacy reward queue.
async function economyV4(req,env,u){
 const db=env.DB,p=u.pathname,m=req.method;
 const status=async()=>{
 const row=await db.prepare(`SELECT mode,
 (SELECT COUNT(*) FROM kr36_v4_profiles) profiles,
 (SELECT COUNT(*) FROM kr36_v4_balances) balances,
 (SELECT COALESCE(SUM(xp),0) FROM kr36_v4_balances) total_xp,
 (SELECT COALESCE(SUM(isotopes),0) FROM kr36_v4_balances) total_kr36,
 (SELECT COUNT(*) FROM kr36_v4_ledger WHERE kind='admin_reward') admin_rewards,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_admin_credit_apply','kr36_v4_admin_credit_guard_v2','kr36_v4_admin_credit_guard_v3')) reward_triggers,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='kr36_v4_admin_credit_guard') obsolete_guard,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='kr36_v4_admin_credit_guard_v3') adjustment_guard,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='kr36_v4_admin_credit_apply') apply_guard,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='kr36_v4_admin_state') admin_gate_installed
 FROM kr36_v4_state WHERE id=1`).first();
 if(!row)return null;
 const gate=row.admin_gate_installed===1?await db.prepare('SELECT enabled FROM kr36_v4_admin_state WHERE id=1').first():null;
 const ready=row.reward_triggers===2&&row.apply_guard===1&&row.obsolete_guard===0&&!!gate;
 return {...row,admin_credits_enabled:gate?.enabled===1,rewards_ready:ready,can_grant:ready&&gate.enabled===1,can_debit:ready&&gate.enabled===1&&row.adjustment_guard===1};
 };
 if(m==='GET'&&p==='/api/v4/economy'){
  const row=await status();if(!row)return json({error:'Рабочая экономика не создана'},503);
  return json({version:'4-economy',source:'d1',...row});
 }
 if(m==='GET'&&p==='/api/v4/viewers'){
  const q=(u.searchParams.get('q')||'').trim().toLowerCase().slice(0,40);
  const page=Number(u.searchParams.get('page')||0);
  if(!Number.isSafeInteger(page)||page<0||page>100000)return json({error:'Некорректная страница'},400);
  const rows=await db.prepare(`SELECT p.profile_id,CASE WHEN p.identity_kind='twitch' THEN p.twitch_login ELSE p.source_key END login,p.identity_kind,b.xp,b.isotopes
   FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id
   WHERE instr(lower(CASE WHEN p.identity_kind='twitch' THEN p.twitch_login ELSE p.source_key END),?)>0
   ORDER BY b.xp DESC,p.profile_id LIMIT 51 OFFSET ?`).bind(q,page*50).all();
  const items=rows.results||[];
  return json({items:items.slice(0,50),has_more:items.length>50,page});
 }
 if(m==='GET'&&p==='/api/v4/balance'){
  const login=u.searchParams.get('login');if(!loginPattern.test(login||''))return json({error:'Некорректный Twitch-ник'},400);
  const rows=(await db.prepare(`SELECT p.profile_id,CASE WHEN p.identity_kind='twitch' THEN p.twitch_login ELSE p.source_key END login,p.identity_kind,b.xp,b.isotopes,b.revision
  FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id
  WHERE (p.identity_kind='legacy_login' AND p.source_key=?) OR (p.identity_kind='twitch' AND p.twitch_login=?) LIMIT 2`).bind(login,login).all()).results||[];
  if(rows.length!==1)return json({error:rows.length?'Неоднозначный профиль':'Досье не найдено'},rows.length?409:404);
  return json({version:'4-economy',source:'d1',...rows[0]});
 }
 if(m==='GET'&&p==='/api/v4/history'){
  const rows=await db.prepare(`SELECT l.event_id,l.profile_id,CASE WHEN p.identity_kind='twitch' THEN p.twitch_login ELSE p.source_key END login,l.xp_delta,l.isotopes_delta,l.xp_after,l.isotopes_after,l.reason,l.created_at
   FROM kr36_v4_ledger l JOIN kr36_v4_profiles p ON p.profile_id=l.profile_id
   WHERE l.kind='admin_reward' ORDER BY l.created_at DESC,l.event_id DESC LIMIT 100`).all();
  return json({items:rows.results||[]});
 }
 if(m==='POST'&&p==='/api/v4/grant'){
  const b=await readBody(req);
  if(!validReward(b)||!Number.isSafeInteger(b.profile_id)||b.profile_id<=0)return json({error:'Некорректная награда'},400);
  const id='admin:'+b.id.toLowerCase(),reason=b.reason.trim();
  const lookup=()=>db.prepare('SELECT event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason FROM kr36_v4_ledger WHERE event_id=?').bind(id).first();
  const result=(r,replay)=>r&&r.kind==='admin_reward'&&r.profile_id===b.profile_id&&r.xp_delta===b.xp&&r.isotopes_delta===b.isotopes&&r.reason===reason?json({ok:true,replay,receipt:r},replay?200:201):json({error:'Конфликт идентификатора операции'},409);
  const prior=await lookup();if(prior)return result(prior,true);
  const state=await status();if(!state||!state.can_grant)return json({error:'Ручные операции отключены'},409);
  if((b.xp<0||b.isotopes<0)&&!state.can_debit)return json({error:'Установите SQL V4.9 для списаний'},409);
  const write=await db.prepare(`INSERT INTO kr36_v4_ledger(event_id,profile_id,kind,xp_delta,isotopes_delta,xp_after,isotopes_after,reason)
   SELECT ?,p.profile_id,'admin_reward',?,?,bal.xp+?,bal.isotopes+?,?
   FROM kr36_v4_profiles p JOIN kr36_v4_balances bal ON bal.profile_id=p.profile_id
   WHERE p.profile_id=? AND p.identity_kind IN ('legacy_login','twitch')
   AND NOT EXISTS (SELECT 1 FROM kr36_v4_ledger WHERE event_id=?)
   AND EXISTS (SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_admin_state a ON a.id=s.id WHERE s.id=1 AND a.enabled=1)
   AND EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='kr36_v4_admin_credit_apply')
   AND 1=(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('kr36_v4_admin_credit_guard_v2','kr36_v4_admin_credit_guard_v3'))
   AND ((?>=0 AND ?>=0) OR EXISTS(SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='kr36_v4_admin_credit_guard_v3'))
   AND NOT EXISTS (SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='kr36_v4_admin_credit_guard')
   AND ((p.identity_kind='legacy_login' AND p.source_key=?) OR (p.identity_kind='twitch' AND p.twitch_login=?))
   AND bal.xp+? BETWEEN 0 AND 2147483647 AND bal.isotopes+? BETWEEN 0 AND 2147483647
   AND 1=(SELECT COUNT(*) FROM kr36_v4_profiles q WHERE (q.identity_kind='legacy_login' AND q.source_key=?) OR (q.identity_kind='twitch' AND q.twitch_login=?))`).bind(id,b.xp,b.isotopes,b.xp,b.isotopes,reason,b.profile_id,id,b.xp,b.isotopes,b.login,b.login,b.xp,b.isotopes,b.login,b.login).run();
  const saved=await lookup();if(!saved)return json({error:'Операция не выполнена: профиль, режим, недостаточный баланс или лимит'},409);
  return result(saved,write.meta.changes!==1);
 }
 return json({error:'Не найдено'},404);
}
// Public website: only the previously public dossier and bounded top-10.
const SITE_ORIGIN='https://ilya427855-max.github.io';
function publicJson(req,data,status=200){
 const extra={'Vary':'Origin','Cache-Control':status===200?'public, max-age=15':'no-store'};
 if(req.headers.get('Origin')===SITE_ORIGIN)extra['Access-Control-Allow-Origin']=SITE_ORIGIN;
 return response(JSON.stringify(data),'application/json; charset=utf-8',status,extra);
}
async function publicV4(req,env,u){
 const send=(data,status)=>publicJson(req,data,status);
 if(u.origin!==env.ADMIN_ORIGIN)return send({error:'Неверный адрес'},403);
 const origin=req.headers.get('Origin');
 if(origin&&origin!==SITE_ORIGIN)return send({error:'Неверный источник'},403);
 if(u.pathname==='/public/v4/capsule'){
  const cors={'Vary':'Origin','Cache-Control':'no-store','Access-Control-Allow-Origin':SITE_ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
  const capsuleSend=(data,status=200)=>response(JSON.stringify({version:'4-capsule',source:'d1',...data}),'application/json; charset=utf-8',status,cors);
  if(origin!==SITE_ORIGIN)return send({error:'Неверный источник'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,...cors}});
  if(req.method!=='POST')return capsuleSend({error:'Метод не поддерживается'},405);
  if(!env.DB)return capsuleSend({error:'D1 недоступна'},503);
  try{return await issueCapsule(env.DB,await readBody(req),capsuleSend)}catch{return capsuleSend({error:'D1 временно недоступна'},503)}
 }
 if(req.method!=='GET')return send({error:'Только чтение'},405);
 if(!env.DB)return send({error:'D1 недоступна'},503);
 try{
  const path=u.pathname,db=env.DB;
  if(path==='/public/v4/status'){
   const s=await db.prepare('SELECT mode FROM kr36_v4_state WHERE id=1').first();
   if(!s)return send({error:'Экономика не создана'},503);
   return send({version:'4-public',source:'d1',mode:s.mode,capsules_enabled:(await capsuleStatus(db)).can_capsule,bot_connected:false});
  }
  if(path==='/public/v4/profile'){
   const login=u.searchParams.get('login');
   if(!loginPattern.test(login||''))return send({error:'Некорректный Twitch-ник'},400);
   const rows=(await db.prepare(`SELECT p.profile_id,CASE WHEN p.identity_kind='twitch' THEN p.twitch_login ELSE p.source_key END user,
    b.xp,b.isotopes,p.active_days days,p.experiments,p.accidents,p.title,p.badge,b.updated_at last_updated,s.mode,
    COALESCE(json_extract(i.raw_json,'$.lab_commands_count'),json_extract(i.raw_json,'$.chat')) chat,
    COALESCE(json_extract(i.raw_json,'$.lab_cat_actions'),json_extract(i.raw_json,'$.catActions')) catActions,
    p.identity_kind,
    (SELECT COUNT(*) FROM kr36_v4_ledger l WHERE l.profile_id=p.profile_id AND l.kind IN ('cat_pet','cat_feed','cat_bite')) cat_since_migration,
    CASE WHEN i.source_key IS NULL AND p.source_key LIKE 'twitch:%' THEN 1 ELSE 0 END new_account
    FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id
    JOIN kr36_v4_state s ON s.id=1
    LEFT JOIN kr36_import_users i ON i.snapshot_id=s.snapshot_id AND i.source_key=p.source_key
    WHERE (p.identity_kind='legacy_login' AND p.source_key=?) OR (p.identity_kind='twitch' AND p.twitch_login=?) LIMIT 2`).bind(login,login).all()).results||[];
   if(rows.length>1)return send({error:'Неоднозначный профиль'},409);
   if(!rows.length)return send(null);
   const r=rows[0],counter=v=>Number.isSafeInteger(v)&&v>=0?v:null;
   return send({version:'4-public',source:'d1',mode:r.mode,user:r.user,xp:r.xp,isotopes:r.isotopes,days:r.days,experiments:r.experiments,accidents:r.accidents,title:r.title,badge:r.badge,last_updated:r.last_updated,chat:counter(r.chat),catActions:r.new_account===1?r.cat_since_migration:counter(r.catActions)===null?null:counter(r.catActions)+r.cat_since_migration,catActionsSinceMigration:r.cat_since_migration,cosmetics:await publicCosmetics(db,r.profile_id),...await publicMilestones(db,r.profile_id),capsules_enabled:(await capsuleStatus(db)).can_capsule,capsule_eligible:r.identity_kind==='twitch'&&!['wizebot','nightbot','streamelements','streamlabs','moobot','fossabot'].includes(r.user)});
  }
  if(path==='/public/v4/leaderboard'){
   const result=await db.prepare(`WITH candidates AS (
    SELECT CASE WHEN p.identity_kind='twitch' THEN p.twitch_login ELSE p.source_key END login,b.xp,b.isotopes,p.twitch_id
    FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id
    WHERE p.identity_kind IN ('legacy_login','twitch')
   )
   SELECT login AS user,xp,isotopes FROM candidates
   WHERE length(login) BETWEEN 3 AND 25 AND login NOT GLOB '*[^a-z0-9_]*'
   GROUP BY login HAVING COUNT(*)=1 AND MAX(xp)>0 AND login<>'kriptonilya36'
   AND MAX(CASE WHEN twitch_id=? THEN 1 ELSE 0 END)=0 AND login NOT IN ('wizebot','nightbot','streamelements','streamlabs','moobot','fossabot')
   ORDER BY xp DESC,login ASC LIMIT 10`).bind(env.TWITCH_OWNER_ID||'').all();
   return send({version:'4-public',source:'d1',items:(result.results||[]).map(r=>({user:r.user,xp:r.xp,isotopes:r.isotopes}))});
  }
  return send({error:'Не найдено'},404);
 }catch{return send({error:'D1 временно недоступна'},503)}
}
async function handle(req,env){
 const u=new URL(req.url),p=u.pathname,m=req.method;
 if(p==='/obs'||p.startsWith('/obs/'))return obsV5(req,env,u,{json,response,readBody});
 if(p.startsWith('/bot/v4/'))return botV4(req,env,u,{json,readBody});
 if(p.startsWith('/public/v4/'))return publicV4(req,env,u);
 if(m==='GET'&&p==='/')return response(HTML,'text/html; charset=utf-8');
 if(m==='GET'&&p==='/admin.css')return response(CSS,'text/css; charset=utf-8');
 if(m==='GET'&&p==='/admin.js')return response(CLIENT,'text/javascript; charset=utf-8');
 if(!config(env))return json({error:'Админка ещё не настроена владельцем'},503);
 if(u.origin!==env.ADMIN_ORIGIN)return json({error:'Неверный адрес'},403);
 if(m==='POST'&&req.headers.get('Origin')!==env.ADMIN_ORIGIN)return json({error:'Запрос отклонён'},403);
 if(p==='/capsule'||p.startsWith('/capsule/')||isPlayerCallback(u))return playerV4(req,env,u,{json,response,redirect,cookie,cookies,random,hash,readBody,now});
 if(m==='GET'&&p==='/auth/login'){
  const state=random(),url=new URL('https://id.twitch.tv/oauth2/authorize');
  url.search=new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,redirect_uri:env.ADMIN_ORIGIN+'/auth/callback',response_type:'code',scope:'',state,force_verify:'true'}).toString();
  return redirect(url.toString(),[cookie(STATE,state,600)]);
 }
 if(m==='GET'&&p==='/auth/callback'){
  const state=u.searchParams.get('state'),code=u.searchParams.get('code'),expected=cookies(req)[STATE];
  if(!state||!expected||!(/^[a-f0-9]{64}$/).test(state)||state!==expected||!code)return response('Авторизация не подтверждена. Вернитесь на главную страницу.','text/plain; charset=utf-8',403,{'Set-Cookie':cookie(STATE,'',0)});
  const tokenRes=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,code,grant_type:'authorization_code',redirect_uri:env.ADMIN_ORIGIN+'/auth/callback'}),signal:AbortSignal.timeout(10000)});
  if(!tokenRes.ok)return json({error:'Twitch не подтвердил вход'},403);
  const tokens=await tokenRes.json();
  if(typeof tokens.access_token!=='string')return json({error:'Twitch не подтвердил вход'},403);
  const v=await fetch('https://id.twitch.tv/oauth2/validate',{headers:{Authorization:'OAuth '+tokens.access_token},signal:AbortSignal.timeout(10000)});
  if(!v.ok)return json({error:'Twitch не подтвердил вход'},403);
  const owner=await v.json();
  if(owner.client_id!==env.TWITCH_CLIENT_ID||owner.user_id!==env.TWITCH_OWNER_ID||typeof owner.login!=='string')return response('Доступ разрешён только владельцу.','text/plain; charset=utf-8',403,{'Set-Cookie':cookie(STATE,'',0)});
  const token=random(),old=cookies(req)[SESSION],expiry=now()+3600;
  if(/^[a-f0-9]{64}$/.test(old||''))await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await hash(old)).run();
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now()).run();
  await env.DB.prepare('INSERT INTO sessions(token_hash,owner_id,owner_login,expires_at) VALUES(?,?,?,?)').bind(await hash(token),owner.user_id,owner.login,expiry).run();
  return redirect('/',[cookie(STATE,'',0),cookie(SESSION,token,3600)]);
 }
 const s=await session(req,env);
 if(!s)return json({error:'Требуется вход'},401);
 if(p==='/api/v5/obs'||p==='/api/v5/obs/switch')return ownerObs(req,env,u,{json,readBody});
 if(p==='/api/v4/identities'||p.startsWith('/api/v4/identity/'))return identityV4(req,env,u,s,{json,readBody});
 if(['/api/v4/economy','/api/v4/balance','/api/v4/grant','/api/v4/history','/api/v4/viewers'].includes(p))return economyV4(req,env,u);
 if(p.startsWith('/api/v4/'))return previewV4(req,env,u);
 if(m==='POST'&&p==='/auth/logout'){await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await hash(cookies(req)[SESSION])).run();return response(JSON.stringify({ok:true}),'application/json',200,{'Set-Cookie':cookie(SESSION,'',0)});}
 if(m==='GET'&&p==='/api/me')return json({login:s.owner_login});
 if(m==='GET'&&p==='/api/profile')return json({error:'Старый API закрыт. Используйте /api/v4/balance.'},410);
 if(m==='GET'&&p==='/api/rewards'){const result=await env.DB.prepare('SELECT id,target_login,xp,isotopes,reason,status,created_at,cancelled_at FROM rewards WHERE owner_id=? ORDER BY created_at DESC LIMIT 100').bind(s.owner_id).all();return json({items:result.results||[]});}
 // Legacy queue is archival: no new requests may be enqueued.
 if(m==='POST'&&p==='/api/rewards')return json({error:'Старая очередь закрыта. Используйте API V4.'},410);
 if(m==='POST'&&p==='/api/rewards/cancel'){const b=await readBody(req);if(!b||typeof b.id!=='string'||!idPattern.test(b.id))return json({error:'Некорректная операция'},400);const r=await env.DB.prepare("UPDATE rewards SET status='cancelled',cancelled_at=? WHERE id=? AND owner_id=? AND status='pending'").bind(now(),b.id,s.owner_id).run();return r.meta.changes===1?json({ok:true}):json({error:'Операция не найдена или уже отменена'},409);}
 return json({error:'Не найдено'},404);
}
export default {async fetch(req,env){try{return await handle(req,env)}catch{return json({error:'Сервис временно недоступен'},503)}},async scheduled(event,env,ctx){ctx.waitUntil(sweepObs(env.DB))}};
