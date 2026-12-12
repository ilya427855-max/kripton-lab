import HTML from './admin.html';
import CSS from './admin.css';
import CLIENT from './admin-client.txt';
const FIREBASE='https://kripton-lab-db-default-rtdb.europe-west1.firebasedatabase.app/users/';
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
function validReward(b){return b&&typeof b==='object'&&typeof b.id==='string'&&idPattern.test(b.id)&&typeof b.login==='string'&&loginPattern.test(b.login)&&Number.isSafeInteger(b.xp)&&b.xp>=0&&b.xp<=100000&&Number.isSafeInteger(b.isotopes)&&b.isotopes>=0&&b.isotopes<=10000&&(b.xp>0||b.isotopes>0)&&typeof b.reason==='string'&&b.reason.trim().length>=3&&b.reason.trim().length<=200;}
async function readBody(req){if(!(req.headers.get('Content-Type')||'').startsWith('application/json'))return null;const length=Number(req.headers.get('Content-Length')||0);if(length>4096)return null;const reader=req.body?.getReader();if(!reader)return null;let size=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return null;}chunks.push(value);}const all=new Uint8Array(size);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length;}return JSON.parse(new TextDecoder().decode(all));}catch{return null;}}
async function session(req,env){const token=cookies(req)[SESSION];if(!/^[a-f0-9]{64}$/.test(token||''))return null;const s=await env.DB.prepare('SELECT owner_id,owner_login,expires_at FROM sessions WHERE token_hash=? AND expires_at>?').bind(await hash(token),now()).first();return s&&s.owner_id===env.TWITCH_OWNER_ID?s:null;}
async function profile(login){const r=await fetch(FIREBASE+encodeURIComponent(login)+'.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('profile unavailable');const data=await r.json();if(!data||typeof data!=='object'||Array.isArray(data))return null;const n=v=>Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):0;return{login,xp:n(data.lab_xp??data.xp),isotopes:n(data.lab_isotopes??data.isotopes)};}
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
async function handle(req,env){
 const u=new URL(req.url),p=u.pathname,m=req.method;
 if(m==='GET'&&p==='/')return response(HTML,'text/html; charset=utf-8');
 if(m==='GET'&&p==='/admin.css')return response(CSS,'text/css; charset=utf-8');
 if(m==='GET'&&p==='/admin.js')return response(CLIENT,'text/javascript; charset=utf-8');
 if(!config(env))return json({error:'Админка ещё не настроена владельцем'},503);
 if(u.origin!==env.ADMIN_ORIGIN)return json({error:'Неверный адрес'},403);
 if(m==='POST'&&req.headers.get('Origin')!==env.ADMIN_ORIGIN)return json({error:'Запрос отклонён'},403);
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
 if(p.startsWith('/api/v4/'))return previewV4(req,env,u);
 if(m==='POST'&&p==='/auth/logout'){await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await hash(cookies(req)[SESSION])).run();return response(JSON.stringify({ok:true}),'application/json',200,{'Set-Cookie':cookie(SESSION,'',0)});}
 if(m==='GET'&&p==='/api/me')return json({login:s.owner_login});
 if(m==='GET'&&p==='/api/profile'){const login=u.searchParams.get('login');if(!loginPattern.test(login||''))return json({error:'Некорректный Twitch-ник'},400);const user=await profile(login);return user?json(user):json({error:'Досье не найдено'},404);}
 if(m==='GET'&&p==='/api/rewards'){const result=await env.DB.prepare('SELECT id,target_login,xp,isotopes,reason,status,created_at,cancelled_at FROM rewards WHERE owner_id=? ORDER BY created_at DESC LIMIT 100').bind(s.owner_id).all();return json({items:result.results||[]});}
 if(m==='POST'&&p==='/api/rewards'){
  const b=await readBody(req);if(!validReward(b))return json({error:'Некорректная награда'},400);
  const reason=b.reason.trim();
  const prior=await env.DB.prepare('SELECT id,target_login,xp,isotopes,reason,owner_id,status FROM rewards WHERE id=?').bind(b.id).first();
  const matches=x=>x&&x.owner_id===s.owner_id&&x.target_login===b.login&&x.xp===b.xp&&x.isotopes===b.isotopes&&x.reason===reason;
  if(prior)return matches(prior)?json({id:b.id,status:prior.status}):json({error:'Идентификатор уже занят'},409);
  if(!await profile(b.login))return json({error:'Досье не найдено'},404);
  await env.DB.prepare("INSERT INTO rewards(id,target_login,xp,isotopes,reason,owner_id,created_at,status) VALUES(?,?,?,?,?,?,?,'pending') ON CONFLICT(id) DO NOTHING").bind(b.id,b.login,b.xp,b.isotopes,reason,s.owner_id,now()).run();
  const stored=await env.DB.prepare('SELECT id,target_login,xp,isotopes,reason,owner_id,status FROM rewards WHERE id=?').bind(b.id).first();
  return matches(stored)?json({id:b.id,status:stored.status},201):json({error:'Конфликт операции'},409);
 }
 if(m==='POST'&&p==='/api/rewards/cancel'){const b=await readBody(req);if(!b||typeof b.id!=='string'||!idPattern.test(b.id))return json({error:'Некорректная операция'},400);const r=await env.DB.prepare("UPDATE rewards SET status='cancelled',cancelled_at=? WHERE id=? AND owner_id=? AND status='pending'").bind(now(),b.id,s.owner_id).run();return r.meta.changes===1?json({ok:true}):json({error:'Операция не найдена или уже отменена'},409);}
 return json({error:'Не найдено'},404);
}
export default {async fetch(req,env){try{return await handle(req,env)}catch{return json({error:'Сервис временно недоступен'},503)}}};
