import { getMarket, buyMarket, equipMarket } from './market-v5.js';
import { playerCapsuleInfo, openPlayerCapsule } from './capsule-v4.js';
import PAGE from './capsule.html';
import STYLE from './capsule.css';
import CLIENT from './capsule-client.txt';
const SESSION='__Host-kr36_player',STATE='__Host-kr36_player_state';
const SITE='https://ilya427855-max.github.io/kripton-lab/';
const TOKEN=/^[a-f0-9]{64}$/;
export function isPlayerCallback(u){return u.pathname==='/auth/callback'&&(u.searchParams.get('state')||'').startsWith('p_')}
export async function playerV4(req,env,u,helpers){
 const {json,response,redirect,cookie,cookies,random,hash,readBody,now}=helpers;
 const p=u.pathname,m=req.method,db=env.DB;
 const back=SITE;
 const failure=(msg,status=403)=>response(msg+' Вернитесь в капсульный шлюз: /capsule','text/plain; charset=utf-8',status,{'Set-Cookie':cookie(STATE,'',0)});
 if(m==='GET'&&p==='/capsule')return response(PAGE,'text/html; charset=utf-8');
 if(m==='GET'&&p==='/capsule/style.css')return response(STYLE,'text/css; charset=utf-8');
 if(m==='GET'&&p==='/capsule/client.js')return response(CLIENT,'text/javascript; charset=utf-8');
 if(!db)return json({error:'D1 недоступна'},503);
 const installed=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='kr36_v4_player_sessions'").first();
 if(installed?.n!==1)return json({error:'Капсульный шлюз ещё не установлен'},503);
 if(m==='GET'&&p==='/capsule/login'){
  const state='p_'+random(),url=new URL('https://id.twitch.tv/oauth2/authorize');
  url.search=new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,redirect_uri:env.ADMIN_ORIGIN+'/auth/callback',response_type:'code',scope:'',state,force_verify:'true'}).toString();
  return redirect(url.toString(),[cookie(STATE,state,600)]);
 }
 if(m==='GET'&&isPlayerCallback(u)){
  const state=u.searchParams.get('state'),code=u.searchParams.get('code'),expected=cookies(req)[STATE];
  if(!state||!/^p_[a-f0-9]{64}$/.test(state)||state!==expected||!code)return failure('Вход Twitch не подтверждён.');
  const tokenRes=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,code,grant_type:'authorization_code',redirect_uri:env.ADMIN_ORIGIN+'/auth/callback'}),signal:AbortSignal.timeout(10000)});
  if(!tokenRes.ok)return failure('Twitch отклонил вход.');
  const tokens=await tokenRes.json();
  if(typeof tokens.access_token!=='string')return failure('Twitch не подтвердил вход.');
  const v=await fetch('https://id.twitch.tv/oauth2/validate',{headers:{Authorization:'OAuth '+tokens.access_token},signal:AbortSignal.timeout(10000)});
  if(!v.ok)return failure('Twitch не подтвердил аккаунт.');
  const player=await v.json();
  if(player.client_id!==env.TWITCH_CLIENT_ID||typeof player.user_id!=='string'||!(/^[1-9][0-9]{0,24}$/).test(player.user_id)||typeof player.login!=='string'||!(/^[a-z0-9_]{3,25}$/).test(player.login)||!Number.isSafeInteger(player.expires_in)||player.expires_in<1)return failure('Некорректный аккаунт Twitch.');
  const age=Math.min(2700,player.expires_in),token=random(),old=cookies(req)[SESSION];
  const ops=[db.prepare('DELETE FROM kr36_v4_player_sessions WHERE expires_at<=?').bind(now())];
  if(TOKEN.test(old||''))ops.push(db.prepare('DELETE FROM kr36_v4_player_sessions WHERE token_hash=?').bind(await hash(old)));
  ops.push(db.prepare('INSERT INTO kr36_v4_player_sessions(token_hash,twitch_id,login,expires_at) VALUES(?,?,?,?)').bind(await hash(token),player.user_id,player.login,now()+age));
  await db.batch(ops);
  // Only short-lived identity stored. No Twitch access/refresh token persisted or returned.
  return redirect('/capsule',[cookie(STATE,'',0),cookie(SESSION,token,age)]);
 }
 if(!['/capsule/me','/capsule/open','/capsule/logout','/capsule/consent','/capsule/market','/capsule/buy','/capsule/equip'].includes(p))return json({error:'Не найдено'},404);
 if(m==='POST'&&req.headers.get('Origin')!==env.ADMIN_ORIGIN)return json({error:'Запрос отклонён'},403);
 const token=cookies(req)[SESSION];
 if(!TOKEN.test(token||''))return json({error:'Требуется вход'},401);
 const key=await hash(token);
 const identity=await db.prepare('SELECT twitch_id,login,expires_at FROM kr36_v4_player_sessions WHERE token_hash=? AND expires_at>?').bind(key,now()).first();
 if(!identity)return json({error:'Требуется повторный вход'},401);
 if(m==='POST'&&p==='/capsule/logout'){
  await db.prepare('DELETE FROM kr36_v4_player_sessions WHERE token_hash=?').bind(key).run();
  return response(JSON.stringify({ok:true}),'application/json; charset=utf-8',200,{'Set-Cookie':cookie(SESSION,'',0)});
 }
 if(m==='GET'&&p==='/capsule/market')return json(await getMarket(db,identity));
 if(m==='POST'&&p==='/capsule/buy')return buyMarket(db,identity,await readBody(req),json);
 if(m==='POST'&&p==='/capsule/equip')return equipMarket(db,identity,await readBody(req),json);
 if(m==='GET'&&p==='/capsule/me'){
  const c=await db.prepare("SELECT c.version FROM kr36_v5_risk_consent c JOIN kr36_v4_profiles p ON p.profile_id=c.profile_id WHERE p.identity_kind='twitch' AND p.twitch_id=? AND p.twitch_login=? AND c.version=5").bind(identity.twitch_id,identity.login).first();
  return json({login:identity.login,back,experiment_consent:!!c,...await playerCapsuleInfo(db,identity)});
 }
 if(m==='POST'&&p==='/capsule/consent'){
  const b=await readBody(req);
  if(!b||typeof b.enabled!=='boolean'||b.version!==5)return json({error:'Подтвердите правила V5'},400);
  const p=await db.prepare("SELECT profile_id FROM kr36_v4_profiles WHERE identity_kind='twitch' AND twitch_id=? AND twitch_login=?").bind(identity.twitch_id,identity.login).first();
  if(!p)return json({error:'Требуется привязка профиля'},409);
  if(b.enabled)await db.prepare("INSERT INTO kr36_v5_risk_consent(profile_id,version) VALUES(?,5) ON CONFLICT(profile_id) DO NOTHING").bind(p.profile_id).run();
  else await db.prepare('DELETE FROM kr36_v5_risk_consent WHERE profile_id=?').bind(p.profile_id).run();
  return json({ok:true,experiment_consent:b.enabled});
 }
 if(m==='POST'&&p==='/capsule/open'){
  const b=await readBody(req);
  if(!b||typeof b.protocol!=='string'||b.confirmed_risk!==true)return json({error:'Выберите протокол и подтвердите риск потери ресурсов'},400);
  return openPlayerCapsule(db,identity,b.protocol,json);
 }
 return json({error:'Метод не поддерживается'},405);
}
