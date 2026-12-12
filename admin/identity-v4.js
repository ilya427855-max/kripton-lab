// Owner-reviewed legacy identity binding, maintenance only. Never transfers balances.
const LOGIN=/^[a-z0-9_]{3,25}$/;
const ID=/^[1-9][0-9]{0,24}$/;
async function helix(env,login){
 const token=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,grant_type:'client_credentials'}),signal:AbortSignal.timeout(10000)});
 if(!token.ok)throw Error('twitch_token');
 const t=await token.json();if(typeof t.access_token!=='string'||!t.access_token)throw Error('twitch_token');
 const u=new URL('https://api.twitch.tv/helix/users');u.searchParams.set('login',login);
 const r=await fetch(u,{headers:{'Client-Id':env.TWITCH_CLIENT_ID,Authorization:'Bearer '+t.access_token},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('twitch_lookup');
 const data=await r.json();if(!Array.isArray(data.data))throw Error('twitch_lookup');
 const found=data.data.filter(x=>x.login===login&&typeof x.id==='string'&&ID.test(x.id));
 if(found.length!==1)return null;
 return {login:found[0].login,twitch_id:found[0].id,display_name:typeof found[0].display_name==='string'?found[0].display_name:login};
}
export async function identityV4(req,env,u,session,{json,readBody}){
 const send=(data,status=200)=>json({version:'4-identity',source:'d1',...data},status);
 if(!session||session.owner_id!==env.TWITCH_OWNER_ID)return send({error:'Доступ только владельцу'},403);
 const db=env.DB;
 const state=await db.prepare('SELECT mode FROM kr36_v4_state WHERE id=1').first();
 if(!state)return send({error:'Экономика не создана'},503);
 const path=u.pathname;
 if(req.method==='GET'&&path==='/api/v4/identities'){
  const counts=await db.prepare(`SELECT COUNT(*) profiles,SUM(CASE WHEN identity_kind='twitch' THEN 1 ELSE 0 END) linked,SUM(CASE WHEN identity_kind='legacy_login' THEN 1 ELSE 0 END) pending,SUM(CASE WHEN identity_kind IN ('guest','invalid') THEN 1 ELSE 0 END) archived FROM kr36_v4_profiles`).first();
  const result=await db.prepare(`SELECT p.profile_id,p.source_key login,b.xp,b.isotopes FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.identity_kind='legacy_login' ORDER BY b.xp DESC,p.source_key LIMIT 100`).all();
  return send({mode:state.mode,...counts,items:result.results||[]});
 }
 if(path!=='/api/v4/identity/preview'&&path!=='/api/v4/identity/link')return send({error:'Не найдено'},404);
 if(req.method!=='POST')return send({error:'Метод не поддерживается'},405);
 if(req.headers.get('Origin')!==env.ADMIN_ORIGIN)return send({error:'Запрос отклонён'},403);
 if(state.mode!=='maintenance')return send({error:'Привязка доступна только в maintenance'},409);
 const b=await readBody(req);
 if(!b||!Number.isSafeInteger(b.profile_id)||b.profile_id<=0||typeof b.login!=='string'||!LOGIN.test(b.login))return send({error:'Некорректный профиль'},400);
 const p=await db.prepare(`SELECT p.profile_id,p.source_key,p.identity_kind,p.twitch_id,p.twitch_login,b.xp,b.isotopes FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.profile_id=?`).bind(b.profile_id).first();
 if(!p||p.source_key!==b.login)return send({error:'Профиль не найден'},404);
 if(path.endsWith('/link')&&(b.confirmed!==true||typeof b.twitch_id!=='string'||!ID.test(b.twitch_id)))return send({error:'Требуется подтверждение владельца'},400);
 if(p.identity_kind==='twitch'&&path.endsWith('/link')&&p.twitch_id===b.twitch_id&&p.twitch_login===b.login)return send({ok:true,replay:true,profile_id:p.profile_id,login:p.twitch_login,xp:p.xp,isotopes:p.isotopes});
 if(p.identity_kind!=='legacy_login')return send({error:'Профиль уже привязан или не подлежит привязке'},409);
 let candidate;try{candidate=await helix(env,b.login)}catch{return send({error:'Twitch не подтвердил запрос. Повторите позже.'},502)}
 if(!candidate)return send({error:'Twitch-аккаунт с таким ником не найден'},404);
 const conflict=await db.prepare(`SELECT profile_id FROM kr36_v4_profiles WHERE profile_id<>? AND (twitch_id=? OR (identity_kind='twitch' AND twitch_login=?)) LIMIT 1`).bind(p.profile_id,candidate.twitch_id,candidate.login).first();
 if(conflict)return send({error:'Этот Twitch-аккаунт уже связан с другим профилем'},409);
 if(path.endsWith('/preview'))return send({ok:true,profile_id:p.profile_id,login:p.source_key,xp:p.xp,isotopes:p.isotopes,candidate,requires_owner_review:true});
 if(b.twitch_id!==candidate.twitch_id)return send({error:'Twitch ID изменился. Выполните проверку повторно.'},409);
 // A single atomic guarded UPDATE. All progress is kept on the same profile_id.
 const w=await db.prepare(`UPDATE kr36_v4_profiles SET identity_kind='twitch',twitch_id=?,twitch_login=?
 WHERE profile_id=? AND source_key=? AND identity_kind='legacy_login' AND twitch_id IS NULL AND twitch_login IS NULL
 AND EXISTS (SELECT 1 FROM kr36_v4_state WHERE id=1 AND mode='maintenance')
 AND NOT EXISTS (SELECT 1 FROM kr36_v4_profiles q WHERE q.profile_id<>kr36_v4_profiles.profile_id AND (q.twitch_id=? OR (q.identity_kind='twitch' AND q.twitch_login=?)))`).bind(candidate.twitch_id,candidate.login,p.profile_id,p.source_key,candidate.twitch_id,candidate.login).run();
 const after=await db.prepare('SELECT identity_kind,twitch_id,twitch_login FROM kr36_v4_profiles WHERE profile_id=?').bind(p.profile_id).first();
 if(!after||after.identity_kind!=='twitch'||after.twitch_id!==candidate.twitch_id||after.twitch_login!==candidate.login)return send({error:'Привязка не выполнена: режим или профиль изменился'},409);
 return send({ok:true,replay:w.meta.changes!==1,profile_id:p.profile_id,login:candidate.login,xp:p.xp,isotopes:p.isotopes});
}
