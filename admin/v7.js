import { ranking, viewer, inbox } from './portal.js';
import { check, level, levels, ranks, specialties, badges, release } from './catalog.js';
import {
  one,
  rows,
  sql,
  guard,
  config,
  apply,
  daily,
  hash,
  wallet,
  currentEvent,
  reconcile,
} from './economy.js';
import { chat, relay, service, limit, top, settle } from './stream.js';
import { refreshChannel, channel } from './twitch.js';
import { control, report, role } from './control.js';
export const site = 'https://ilya427855-max.github.io';
export async function register(env, uid, login, verified = false) {
  const db = env.DB,
    w = await wallet(db, uid),
    s = (q, ...a) => sql(db, q, ...a);
  if (w && w.login === login) return;
  const c = await config(db);
  if (c.safe || c.mode !== 'normal' || c.frozen || env.V7_CUTOVER !== 'approved') return;
  if (!verified) {
    const { findTwitch } = await import('./register-v4.js');
    check(await findTwitch(env, uid, login), 'IDENTITY', 403);
  }
  const batch = [
    guard(
      db,
      "NOT EXISTS(SELECT 1 FROM kr36_v4_profiles WHERE (identity_kind='legacy_login' AND source_key=?) OR (twitch_login=? AND twitch_id<>?)) AND EXISTS(SELECT 1 FROM v7_control WHERE v=? AND frozen=0)",
      login,
      login,
      uid,
      c.v,
    ),
  ];
  if (w) batch.push(s('UPDATE kr36_v4_profiles SET twitch_login=? WHERE twitch_id=?', login, uid));
  else {
    const pid = '(SELECT profile_id FROM kr36_v4_profiles WHERE twitch_id=?)';
    batch.push(
      s(
        "INSERT INTO kr36_v4_profiles(source_key,identity_kind,twitch_id,twitch_login,active_days,experiments,accidents,title,badge) VALUES(?,'twitch',?,?,0,0,0,'','')",
        'twitch:' + uid,
        uid,
        login,
      ),
      s('INSERT INTO kr36_v4_balances(profile_id,xp,isotopes) VALUES(' + pid + ',0,0)', uid),
      s(
        'INSERT INTO v7_wallet(pid,xp,life,kr,data,legacy_rev) VALUES(' + pid + ',0,0,0,?,0)',
        uid,
        JSON.stringify({
          days: 0,
          trust: 20,
          legacy: [],
          settings: {
            public: true,
            level: true,
            achievements: true,
            collection: true,
            stats: true,
            balance: true,
            hud: true,
            risk: true,
          },
        }),
      ),
      s(
        "INSERT INTO v7_ledger SELECT 'opening:'||pid,pid,0,'opening','',0,0,0,0,'{}',?,unixepoch() FROM v7_wallet WHERE pid=" +
          pid,
        c.v,
        uid,
      ),
    );
  }
  try {
    await db.batch(batch);
  } catch (e) {
    if (!/constraint/i.test(e.message)) throw e;
  }
}
async function body(req, max) {
  check(
    req.headers.get('content-type')?.split(';')[0] === 'application/json' && req.body,
    'TYPE',
    415,
  );
  const reader = req.body.getReader(),
    bytes = new Uint8Array(max);
  let n = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    if (n + part.value.length > max) {
      await reader.cancel();
      check(false, 'SIZE', 413);
    }
    bytes.set(part.value, n);
    n += part.value.length;
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, n)));
  } catch {}
  check(data && typeof data === 'object' && !Array.isArray(data));
  return data;
}

async function publicStatus(db, t) {
  // Public projection only. The queued effects and Twitch state use the same freshness
  // windows as health() and channel(). Never expose heartbeat details for other keys.
  const snapshot = () =>
    one(
      db,
      `
    SELECT (SELECT detail FROM v7_heartbeat WHERE name='twitch' AND at>?) AS twitch,
      (SELECT count(*) FROM v7_heartbeat WHERE name IN ('bot','obs') AND at>?) AS active,
      (SELECT count(*) FROM v7_outbox WHERE status IN ('queued','leased','started')) AS pending,
      (SELECT state FROM v7_events ORDER BY rowid DESC LIMIT 1) AS lastState,
      (SELECT json_group_array(json_object('kind',kind,'score',score,'goal',goal,'until',until,'name',name))
        FROM (SELECT e.kind,e.score,e.goal,e.until,json_extract(c.body,'$.events['||e.kind||'].name') name
          FROM v7_events e JOIN v7_config c ON e.v=c.v WHERE e.state='completed' ORDER BY e.rowid DESC LIMIT 10)) AS completed,
      (SELECT json_group_array(json_object('kind',kind,'at',at))
        FROM (SELECT kind,max(at) at FROM v7_outbox GROUP BY kind)) AS cooldowns
  `,
      t - 420,
      t - 45,
    );
  let x = await snapshot();
  const event = x.lastState ? await currentEvent(db, t) : null;
  if (event?.state === 'completed' && x.lastState !== 'completed') x = await snapshot();
  return {
    twitch: x.twitch ? JSON.parse(x.twitch) : { verified: false, live: null },
    effectsAvailable: x.active === 2 && x.pending < 12,
    event,
    completed: JSON.parse(x.completed),
    time: t,
    cooldowns: JSON.parse(x.cooldowns),
  };
}
async function route(req, env, u, t, admin) {
  const db = env.DB,
    p = u.pathname,
    m = req.method,
    o = req.headers.get('Origin');
  check(
    u.origin === env.ADMIN_ORIGIN && (!o || o === site || o === env.ADMIN_ORIGIN),
    'ORIGIN',
    403,
  );
  if (p === '/health' && m === 'GET') return { ok: true };
  if (m === 'OPTIONS') return {};
  const svc = ['/v7/bot', '/v7/relay', '/ready'].includes(p);
  check(m === 'GET' || (m === 'POST' && (svc || o)), 'ORIGIN', 403);
  const b = m === 'POST' ? await body(req, p === '/v7/admin' ? 65536 : 4096) : {};
  if (svc) {
    await service(req, env, b, t, p === '/v7/bot' ? 'bot' : 'overlay');
    if (p === '/ready') {
      if ((await channel(db, t)).live === null) {
        const claim = await sql(
          db,
          "INSERT INTO v7_heartbeat VALUES('helix-refresh',?,'') ON CONFLICT(name) DO UPDATE SET at=excluded.at WHERE at<=?",
          t,
          t - 60,
        ).run();
        if (claim.meta.changes) await refreshChannel(env, t);
      }
      const r = await report(db, t);
      return {
        release: r.release,
        schema: r.schema,
        botRelease: r.botRelease,
        bot: r.bot,
        obs: r.obs,
        queue: r.queue,
        drift: r.drift,
        twitch: r.twitch,
        deployment: env.DEPLOYMENT?.id,
        ownerConfigured: /^[1-9]\d+$/.test(env.TWITCH_OWNER_ID || ''),
        pending: r.pending.map(({ status }) => ({ status })),
        config: {
          v: r.config.v,
          safe: r.config.safe,
          mode: r.config.mode,
          frozen: r.config.frozen,
          flags: {
            capsule: r.config.flags.capsule,
            experiment: r.config.flags.experiment,
            overlay: r.config.flags.overlay,
          },
          overlay: {
            hud: r.config.overlay.hud,
            mute: r.config.overlay.mute,
            pause: r.config.overlay.pause,
          },
        },
      };
    }
    const c = await config(db);
    return p === '/v7/bot'
      ? chat(env, b, t, c, (id, name) => register(env, id, name))
      : relay(db, b, t, c);
  }
  if (m === 'GET' && p === '/v7/catalog') {
    const c = await config(db);
    const {
      season,
      welcome,
      timezone,
      capsule,
      experiment,
      catalog,
      quests,
      recipes,
      effects,
      snow,
    } = c;
    const enabled = c.mode === 'normal' && !c.safe && !c.frozen;
    return {
      recipeVersion: c.v,
      season,
      welcome,
      timezone,
      capsule,
      experiment,
      catalog,
      quests,
      recipes,
      effects,
      snow,
      levels,
      ranks,
      specialties,
      badges,
      shopOnline: enabled && c.flags.overlay && !c.overlay.pause,
      enabled,
      mode: enabled ? 'normal' : 'maintenance',
      flags: Object.fromEntries(
        Object.entries(c.flags).map(([k, v]) => [
          k,
          v && (enabled || ['snow', 'leaderboards'].includes(k)),
        ]),
      ),
    };
  }
  if (m === 'GET' && p === '/v7/status') return publicStatus(db, t);
  if (m === 'GET' && p === '/v7/top') return { items: await top(db, await config(db)) };
  if (p === '/v7/session' && m === 'POST' && o === env.ADMIN_ORIGIN) {
    const ticket = /(?:^|;\s*)__Host-kr36_ticket=([0-9a-f]{64})(?:;|$)/.exec(
      req.headers.get('Cookie') || '',
    )?.[1];
    check(ticket && ticket.length === 64, 'AUTH', 401);
    const token = crypto.randomUUID() + crypto.randomUUID();
    const s = await one(
      db,
      'UPDATE v7_sessions SET token=?,expires=? WHERE token=? AND expires>? RETURNING uid',
      await hash(token),
      t + 3600,
      await hash('ticket:' + ticket),
      t,
    );
    check(s, 'AUTH', 401);
    return { token };
  }
  if (m === 'GET' && ['/v7/ranking', '/v7/viewer'].includes(p)) {
    const login = u.searchParams.get('login');
    if (p === '/v7/viewer') return viewer(db, login);
    if (!req.headers.get('Authorization')) return ranking(db, await config(db), u, t);
  }
  const a = admin && o === env.ADMIN_ORIGIN ? await admin() : null;
  const token = await hash((req.headers.get('Authorization') || '').replace(/^Bearer /, ''));
  const user = a
    ? { uid: a.owner_id, login: a.owner_login }
    : await one(
        db,
        'SELECT uid,login,avatar FROM v7_sessions WHERE token=? AND expires>?',
        token,
        t,
      );
  check(user, 'AUTH', 401);
  const uid = user.uid;
  await limit(db, 'user:' + uid, t, 60, 60);
  if (p === '/v7/ranking' && m === 'GET') return ranking(db, await config(db), u, t, uid);
  if (p === '/v7/logout' && m === 'POST') {
    await sql(db, 'DELETE FROM v7_sessions WHERE token=?', token).run();
    return { ok: true };
  }
  if (p === '/v7/admin' && m === 'POST') return control(env, uid, b, t);
  if (p === '/v7/admin') {
    check(role(env, uid) === 'owner', 'ROLE', 403);
    check(false, 'METHOD', 405);
  }
  if (p === '/v7/me' && m === 'GET') {
    // One consistent read after authentication and rate limiting. No cross-user cache.
    const w = await one(
      db,
      `
      SELECT w.xp,w.kr,w.life,w.rep,w.data,w.banned,(SELECT inherited FROM kr36_portal WHERE pid=w.pid) inherited,(SELECT count(*) FROM v7_contribution WHERE pid=w.pid AND event=(SELECT id FROM v7_events ORDER BY rowid DESC LIMIT 1)) contribution,
        json_extract(c.body,'$.timezone') AS timezone,
        NOT EXISTS(SELECT 1 FROM kr36_visits WHERE uid=p.twitch_id) AS onboarding,
        (SELECT json_group_array(json_object('name',name,'at',at))
          FROM v7_grant WHERE pid=w.pid) AS dates,
        (SELECT json_group_array(json_object('day',day,'season',season,'body',body))
          FROM (SELECT day,season,body FROM v7_archive WHERE pid=w.pid ORDER BY day DESC LIMIT 30)) AS recent
      FROM kr36_v4_profiles p JOIN v7_wallet w ON w.pid=p.profile_id
      JOIN v7_control ctl ON ctl.id=1 JOIN v7_config c ON c.v=ctl.v
      WHERE p.twitch_id=?`,
      uid,
    );
    return {
      login: user.login,
      avatar: user.avatar,
      role: role(env, uid),
      onboarding: !!w?.onboarding,
      dates: w ? JSON.parse(w.dates) : [],
      profile: w
        ? {
            contribution: w.contribution,
            xp: w.xp,
            life: w.life,
            kr: w.kr,
            rep: w.rep,
            banned: w.banned,
            level: level(w.life),
            ...daily(w, { timezone: w.timezone }, t),
          }
        : null,
      recent: w ? JSON.parse(w.recent) : [],
    };
  }
  const w = await wallet(db, uid);
  check(w, 'UNLINKED', 403);
  if (p === '/v7/inbox') return inbox(db, w.pid, m === 'POST' ? b : null);
  if (p === '/v7/receipt' && m === 'GET') {
    const id = u.searchParams.get('id');
    check(/^[a-f0-9-]{36}$/.test(id || ''));
    const row = await one(
      db,
      'SELECT receipt FROM v7_ledger WHERE id=? AND pid=?',
      'web:' + uid + ':' + id,
      w.pid,
    );
    return { receipt: row ? JSON.parse(row.receipt) : null };
  }
  if (p === '/v7/onboarding' && m === 'POST') {
    check(['completed', 'skipped'].includes(b.result) && Object.keys(b).length === 1);
    await sql(db, 'INSERT OR IGNORE INTO kr36_visits VALUES(?,?,?)', uid, t, b.result).run();
    return { ok: true };
  }
  if (p === '/v7/history' && m === 'GET') {
    const start = Number(u.searchParams.get('from') || 0),
      offset = Number(u.searchParams.get('offset') || 0);
    check(Number.isSafeInteger(start) && Number.isSafeInteger(offset) && offset >= 0);
    return {
      items: (
        await rows(
          db,
          'SELECT l.receipt,l.kind,l.at,o.status FROM v7_ledger l LEFT JOIN v7_outbox o ON l.id=o.id WHERE l.pid=? AND l.at>=? ORDER BY l.rev DESC LIMIT 20 OFFSET ?',
          w.pid,
          start,
          offset,
        )
      ).map((x) => ({
        ...JSON.parse(x.receipt),
        kind: x.kind,
        at: x.at,
        status: x.status,
      })),
    };
  }
  check(
    p === '/v7/action' &&
      m === 'POST' &&
      [
        'privacy',
        'pause',
        'specialty',
        'wear',
        'settings',
        'experiment',
        'capsule',
        'pet',
        'sample',
        'buy',
        'craft',
        'recycle',
        'contribute',
      ].includes(b.kind) &&
      /^[a-f0-9-]{36}$/.test(b.id) &&
      Object.keys(b).every((k) => ['id', 'kind', 'arg'].includes(k)),
  );
  if (b.kind === 'craft') check(b.arg && Number.isInteger(b.arg.version), 'STALE', 409);
  return apply(db, uid, 'web:' + uid + ':' + b.id, b.kind, b.arg ?? null, t);
}
export async function api(req, env, u, t, admin) {
  const id = crypto.randomUUID(),
    headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'private,no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
      'X-Request-Id': id,
    };
  if (req.headers.get('Origin') === site)
    Object.assign(headers, {
      'Access-Control-Allow-Origin': site,
      'Access-Control-Allow-Headers': 'authorization,content-type',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    });
  try {
    const data = await route(req, env, u, t, admin),
      text = JSON.stringify(data);
    if (u.pathname === '/v7/catalog' && req.method === 'GET') {
      headers.ETag = '"' + (await hash(text)) + '"';
      headers['Cache-Control'] = 'public,max-age=30,must-revalidate';
      if (req.headers.get('If-None-Match') === headers.ETag)
        return new Response(null, { status: 304, headers });
    }
    return new Response(text, { headers });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.status ? e.code : 'UNAVAILABLE', request: id }), {
      status: e.status || 503,
      headers,
    });
  }
}
export async function scheduled(event, env) {
  const db = env.DB,
    t = Math.floor(event.scheduledTime / 1000);
  await refreshChannel(env, t);
  await reconcile(db);
  await currentEvent(db, t);
  await settle(db, t);
  await db.batch(
    ['v7_seen', 'v7_sessions']
      .map((k) => sql(db, 'DELETE FROM ' + k + ' WHERE expires<?', t))
      .concat(
        sql(db, 'DELETE FROM v7_rate WHERE at<?', t - 3600),
        sql(db, "DELETE FROM v7_heartbeat WHERE name<>'twitch' AND at<?", t - 120),
      ),
  );
}
