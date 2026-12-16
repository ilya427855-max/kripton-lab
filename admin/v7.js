import { rules } from '../source/core.js';
import { extensionUser, panelOrigin } from './extension.js';
import { reactor, settleCore } from './reactor.js';
import { helixLogin } from './twitch.js';
import {
  expand,
  rankNames,
  reactorBadges,
  badgeTitles,
  goals,
  distinctions,
  earnedTitles,
} from './atelier.js';
import { care } from './care.js';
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
import { refreshAvatars, avatarURL } from './avatars.js';
import { devicePrefix, rememberSeconds, verifyGrant } from './device.js';
import { control, report, role } from './control.js';
import { attemptSummary } from './luck.js';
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
// A bound session has only a public key in D1, never a usable bearer hash.
// The existing expiry and verified Twitch identity are unchanged by binding.
async function importViewerKey(value) {
  check(typeof value === 'string' && /^[A-Za-z0-9+/]{87}=$/.test(value), 'AUTH', 401);
  try {
    const raw = Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0));
    check(raw[0] === 4 && btoa(String.fromCharCode(...raw)) === value, 'AUTH', 401);
    return await crypto.subtle.importKey(
      'raw',
      raw,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
  } catch {
    check(false, 'AUTH', 401);
  }
}
async function verifyViewerSignature(pub, sig, payload) {
  check(typeof sig === 'string' && /^[A-Za-z0-9+/]{86}==$/.test(sig), 'AUTH', 401);
  const key = await importViewerKey(pub);
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    Uint8Array.from(atob(sig), (ch) => ch.charCodeAt(0)),
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  check(valid, 'AUTH', 401);
}
async function viewerSession(env, req, u, b, t) {
  const db = env.DB;
  const auth = req.headers.get('Authorization') || '';
  let token, proof;
  if (auth.startsWith('KR36 ')) {
    check(req.headers.get('Origin') === site, 'ORIGIN', 403);
    const parts = auth.slice(5).split('.');
    check(parts.length === 4, 'AUTH', 401);
    const [pub, stamp, nonce, sig] = parts;
    check(/^\d{10}$/.test(stamp) && /^[a-f0-9-]{36}$/.test(nonce), 'AUTH', 401);
    check(Math.abs(t - Number(stamp)) <= 120, 'CLOCK', 409);
    await verifyViewerSignature(pub, sig, [site, u.href, req.method, stamp, nonce, b]);
    token = 'device:' + pub;
    proof = 'proof:' + nonce;
  } else {
    check(/^Bearer \S+$/.test(auth), 'AUTH', 401);
    token = await hash(auth.slice(7));
  }
  const user = await one(
    db,
    "SELECT s.uid,s.login,s.avatar,s.token,s.expires,(SELECT h.at FROM v7_heartbeat h WHERE h.name='grant:'||s.uid) AS checkedAt FROM v7_sessions s WHERE token IN (?,?) AND expires>? ORDER BY expires DESC LIMIT 1",
    token,
    proof ? devicePrefix + token.slice(7) : token,
    t,
  );
  check(user, 'AUTH', 401);
  if (proof) {
    const result = await sql(db, 'INSERT OR IGNORE INTO v7_seen VALUES(?,?)', proof, t + 300).run();
    check(result.meta.changes, 'REPLAY', 409);
  }
  const stored = user.token;
  const remembered = !!proof && stored.startsWith(devicePrefix);
  const recheck = remembered && t >= user.expires - rememberSeconds + 3600;
  if (recheck && u.pathname !== '/v7/logout') await verifyGrant(env, user, t);
  return { user, token: stored, remembered, recheck };
}
async function route(req, env, u, t, admin) {
  const db = env.DB,
    p = u.pathname,
    m = req.method,
    o = req.headers.get('Origin');
  if (p.startsWith('/v7/reactor/')) {
    check(u.origin === env.ADMIN_ORIGIN && (o === site || o === panelOrigin), 'ORIGIN', 403);
    if (m === 'OPTIONS') return {};
    check(m === 'GET' || m === 'POST', 'METHOD', 405);
    const input = m === 'POST' ? await body(req, 2048) : {};
    const ext = o === panelOrigin;
    const bearer = req.headers.get('Authorization') || '';
    let uid = '';
    if (bearer) {
      uid = ext
        ? await extensionUser(env, bearer, t)
        : (await viewerSession(env, req, u, input, t)).user.uid;
      await limit(db, 'rx-api:' + uid, t, 45, 60);
      if (ext && p.endsWith('/state') && m === 'GET' && !(await wallet(db, uid))) {
        const login = await helixLogin(env, uid, t);
        if (login) await register(env, uid, login, true);
      }
    } else {
      check(m === 'GET' && !p.endsWith('/history'), 'AUTH', 401);
      await limit(
        db,
        'rx-public:' +
          (await hash((req.headers.get('CF-Connecting-IP') || 'local') + Math.floor(t / 3600))),
        t,
        90,
        60,
      );
    }
    return reactor(env, uid, ext ? 'twitch' : 'site', u, m, input, t);
  }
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
      care,
      season,
      welcome,
      timezone,
      capsule: attemptSummary('capsule', capsule),
      experiment: attemptSummary('experiment', experiment),
      catalog,
      quests,
      recipes,
      effects,
      snow,
      levels,
      ranks: [
        ...ranks,
        ...Array.from(
          { length: 80 },
          (_, i) => rankNames[Math.floor(i / 8)] + ' · ' + ((i % 8) + 1),
        ),
      ],
      specialties,
      badges: [...badges, ...reactorBadges].map((b, i) => ({
        ...b,
        title: badgeTitles[i] || b.name,
      })),
      ...expand(c),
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
  const { user, token, remembered, recheck } = a
    ? {
        user: { uid: a.owner_id, login: a.owner_login },
        token: null,
        remembered: false,
        recheck: false,
      }
    : await viewerSession(env, req, u, b, t);
  const uid = user.uid;
  await limit(db, 'user:' + uid, t, 60, 60);
  if (p === '/v7/ranking' && m === 'GET') return ranking(db, await config(db), u, t, uid);
  if (p === '/v7/device' && m === 'POST') {
    check(
      !a && o === site && req.headers.get('Authorization')?.startsWith('Bearer '),
      'ORIGIN',
      403,
    );
    const remember = b.remember === '30d';
    check(remember || b.remember === undefined);
    await verifyViewerSignature(b.pub, b.signature, [
      site,
      'device',
      req.headers.get('Authorization'),
      ...(remember ? ['30d'] : []),
    ]);
    const updated = await one(
      db,
      'UPDATE OR IGNORE v7_sessions SET token=?,expires=min(expires,?)+? WHERE token=? AND expires>? RETURNING expires',
      (remember ? devicePrefix : 'device:') + b.pub,
      t + 3600,
      remember ? rememberSeconds - 3600 : 0,
      token,
      t,
    );
    check(updated, 'AUTH', 401);
    return { ok: true };
  }
  if (p === '/v7/logout' && m === 'POST') {
    await sql(db, 'DELETE FROM v7_sessions WHERE token=?', token).run();
    return { ok: true };
  }
  if (p === '/v7/admin') check(!recheck, 'REAUTH', 403);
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
      SELECT w.xp,w.kr,w.life,w.rep,w.data,w.banned,(SELECT avatar FROM kr36_portal WHERE pid=w.pid) savedAvatar,(SELECT max(score) FROM rx_runs r WHERE r.pid=w.pid AND status='valid' AND rules=${rules}) reactorBest,(SELECT json_group_array(json_object('mode',mode,'score',score)) FROM (SELECT mode,max(score) score FROM rx_runs r WHERE r.pid=w.pid AND status='valid' AND challenge='' AND rules=${rules} GROUP BY mode)) records,(SELECT inherited FROM kr36_portal WHERE pid=w.pid) inherited,(SELECT count(*) FROM v7_contribution WHERE pid=w.pid AND event=(SELECT id FROM v7_events ORDER BY rowid DESC LIMIT 1)) contribution,
        json_extract(c.body,'$.timezone') AS timezone,json_extract(c.body,'$.season') AS season,
        NOT EXISTS(SELECT 1 FROM kr36_visits WHERE uid=p.twitch_id) AS onboarding,
        (SELECT json_group_array(json_object('name',name,'at',at))
          FROM (SELECT name,at FROM v7_grant WHERE pid=w.pid UNION ALL SELECT name,min(at) at FROM rx_prizes WHERE pid=w.pid GROUP BY name)) AS dates,
        (SELECT json_group_array(json_object('day',day,'season',season,'body',body))
          FROM (SELECT day,season,body FROM v7_archive WHERE pid=w.pid ORDER BY day DESC LIMIT 30)) AS recent
      FROM kr36_v4_profiles p JOIN kr36_players w ON w.pid=p.profile_id
      JOIN v7_control ctl ON ctl.id=1 JOIN v7_config c ON c.v=ctl.v
      WHERE p.twitch_id=?`,
      uid,
    );
    return {
      login: user.login,
      avatar: avatarURL(w?.savedAvatar) || avatarURL(user.avatar),
      role: recheck ? null : role(env, uid),
      ...(remembered
        ? { rememberUntil: user.expires, renewOwner: !!(recheck && role(env, uid) === 'owner') }
        : {}),
      onboarding: !!w?.onboarding,
      dates: w ? JSON.parse(w.dates) : [],
      profile: w
        ? {
            contribution: w.contribution,
            records: JSON.parse(w.records),
            xp: w.xp,
            life: w.life,
            kr: w.kr,
            rep: w.rep,
            banned: w.banned,
            level: level(w.life),
            ...daily(w, w, t),
            reactor: { ...JSON.parse(w.data).reactor, best: w.reactorBest },
            missions: goals(daily(w, w, t), w),
            distinctions: distinctions(JSON.parse(w.data)),
            extraTitles: earnedTitles(JSON.parse(w.data)),
            medals: JSON.parse(w.dates)
              .filter((x) => ['Легенда сектора №36', 'Общее ядро'].includes(x.name))
              .map((x) => x.name),
          }
        : null,
      recent: w ? JSON.parse(w.recent) : [],
    };
  }
  const w = await wallet(db, uid);
  check(w, 'UNLINKED', 403);
  if (p === '/v7/inbox')
    return inbox(db, w.pid, m === 'POST' ? b : null, Number(u.searchParams.get('before') || 0));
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
    const filter = u.searchParams.get('kind') || '';
    check(/^[a-z]{0,24}$/.test(filter));
    const start = Number(u.searchParams.get('from') || 0),
      offset = Number(u.searchParams.get('offset') || 0);
    check(Number.isSafeInteger(start) && Number.isSafeInteger(offset) && offset >= 0);
    return {
      items: (
        await rows(
          db,
          'SELECT l.receipt,l.kind,l.at,o.status FROM v7_ledger l LEFT JOIN v7_outbox o ON l.id=o.id WHERE l.pid=? AND l.at>=? AND (?=0 OR l.kind=?) ORDER BY l.rev DESC LIMIT 20 OFFSET ?',
          w.pid,
          start,
          filter.length,
          filter,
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
        'exchange',
        'pin',
        'favorite',
        'resetLook',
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
      Object.keys(b).every((k) => ['id', 'kind', 'arg', 'version'].includes(k)) &&
      (b.version === undefined ||
        (['capsule', 'experiment'].includes(b.kind) &&
          Number.isSafeInteger(b.version) &&
          b.version === b.arg?.version)),
  );
  if (b.kind === 'craft') check(b.arg && Number.isInteger(b.arg.version), 'STALE', 409);
  if (b.kind === 'contribute') await limit(db, 'puzzle:' + uid, t, 5, 60);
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
  if (
    req.headers.get('Origin') === site ||
    (u.pathname.startsWith('/v7/reactor/') && req.headers.get('Origin') === panelOrigin)
  )
    Object.assign(headers, {
      'Access-Control-Allow-Origin': req.headers.get('Origin'),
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
  await settleCore(db, t);
  // Image failures never suspend game settlement, sessions, or cleanup.
  await refreshAvatars(env, t).catch(() => {});

  await db.batch(
    ['v7_seen', 'v7_sessions']
      .map((k) => sql(db, 'DELETE FROM ' + k + ' WHERE expires<?', t))
      .concat(
        sql(db, 'DELETE FROM v7_rate WHERE at<?', t - 3600),
        sql(
          db,
          "DELETE FROM v7_heartbeat WHERE name NOT IN ('twitch','avatar-sync') AND at<? AND (name NOT LIKE 'grant:%' OR at<=?)",
          t - 120,
          t - 3600,
        ),
      ),
  );
}
