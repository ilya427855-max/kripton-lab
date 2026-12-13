import { createHmac, randomBytes } from 'node:crypto';
import { panelOrigin } from '../admin/extension.js';
import { rules, sector, hit } from '../source/core.js';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';
import { schema } from '../tools/schema.js';
import { defaults } from '../admin/catalog.js';
import { hash } from '../admin/economy.js';
import assert from 'node:assert/strict';
const result = await build({
  entryPoints: ['admin/worker.js'],
  bundle: true,
  write: false,
  format: 'esm',
  loader: { '.css': 'text', '.html': 'text', '.txt': 'text' },
});
const base = 'https://lab.test';
const secret = randomBytes(32);
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: result.outputFiles[0].text,
    d1Databases: ['DB'],
    bindings: {
      TWITCH_EXTENSION_SECRET: secret.toString('base64'),
      ADMIN_ORIGIN: base,
      TWITCH_OWNER_ID: '9',
      V7_CUTOVER: 'approved',
    },
    compatibilityDate: '2026-12-01',
  }),
);
try {
  const db = await mf.getD1Database('DB');
  const legacy = `CREATE TABLE kr36_v4_profiles(profile_id INTEGER PRIMARY KEY,twitch_id TEXT,twitch_login TEXT,source_key TEXT,active_days INTEGER,title TEXT,badge TEXT,experiments INTEGER,accidents INTEGER);
CREATE TABLE kr36_v4_balances(profile_id INTEGER PRIMARY KEY,xp INTEGER,isotopes INTEGER,revision INTEGER);
CREATE TABLE kr36_v4_achievements(profile_id INTEGER,achievement_id TEXT);
CREATE TABLE kr36_v4_state(id INTEGER,snapshot_id TEXT);
CREATE TABLE kr36_import_users(snapshot_id TEXT,source_key TEXT,raw_json TEXT);
INSERT INTO kr36_v4_profiles VALUES(1,'1','tester','tester',3,'','',2,1);
INSERT INTO kr36_v4_balances VALUES(1,500,10,0);`;
  const exec = async (s) =>
    db.batch(
      s
        .trim()
        .split(/;\r?\n/)
        .map((q) => db.prepare(q)),
    );
  await exec(legacy);
  await exec(
    "WITH RECURSIVE n(i) AS (SELECT 101 UNION ALL SELECT i+1 FROM n WHERE i<200) INSERT INTO kr36_v4_profiles SELECT i,CAST(i AS TEXT),'load'||i,'load'||i,3,'','',2,1 FROM n;\nINSERT INTO kr36_v4_balances SELECT profile_id,500,10,0 FROM kr36_v4_profiles WHERE profile_id>100;",
  );

  await exec(schema);
  await exec(schema);
  const c = structuredClone(defaults);
  c.mode = 'normal';
  c.safe = false;
  c.flags.capsule = true;
  await db.prepare("INSERT INTO v7_config VALUES(2,?,'test',1)").bind(JSON.stringify(c)).run();
  await db.prepare('UPDATE v7_control SET v=2').run();
  const ticket = 'a'.repeat(64);
  await db
    .prepare("INSERT INTO v7_sessions VALUES(?,'1','tester',unixepoch()+45,'')")
    .bind(await hash('ticket:' + ticket))
    .run();
  const exchange = () =>
    mf.dispatchFetch(base + '/v7/session', {
      method: 'POST',
      headers: {
        Origin: base,
        Cookie: '__Host-kr36_ticket=' + ticket,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
  const session = (await (await exchange()).json()).token;
  assert(session);
  assert.equal((await exchange()).status, 401);

  const request = async (path, b, auth = session) => {
    const r = await mf.dispatchFetch(base + path, {
      method: b ? 'POST' : 'GET',
      headers: {
        Origin: 'https://ilya427855-max.github.io',
        Authorization: 'Bearer ' + auth,
        'Content-Type': 'application/json',
      },
      body: b ? JSON.stringify(b) : undefined,
    });
    const data = await r.json();
    assert.equal(r.status, 200, JSON.stringify(data).slice(0, 150));
    return data;
  };
  assert.equal((await request('/v7/me')).profile.xp, 500);
  await request('/v7/action', {
    id: crypto.randomUUID(),
    kind: 'settings',
    arg: { hud: true, risk: true, public: false, specialty: 'Инженер' },
  });
  assert.equal((await request('/v7/ranking')).total, 100);
  assert.equal((await request('/v7/ranking?q=tester')).total, 0);
  assert.equal((await request('/v7/inbox')).items.length, 0);
  await request('/v7/inbox', { ids: [] });
  assert.deepEqual(await request('/v7/viewer?login=tester'), {});
  const users = Array.from({ length: 100 }, () => crypto.randomUUID() + crypto.randomUUID());
  await db.batch(
    await Promise.all(
      users.map(async (key, i) =>
        db
          .prepare("INSERT INTO v7_sessions VALUES(?,?,?,unixepoch()+300,'')")
          .bind(await hash(key), String(101 + i), 'load' + (101 + i)),
      ),
    ),
  );
  for (const clients of [10, 50, 100]) {
    const times = await Promise.all(
      Array.from({ length: clients }, async (_, i) => {
        const t = performance.now();
        assert.equal((await request('/v7/me', null, users[i])).profile.xp, 500);
        return performance.now() - t;
      }),
    );
    times.sort((a, b) => a - b);
    console.log(
      'Miniflare /v7/me clients',
      clients,
      'p95 ms',
      times[Math.ceil(clients * 0.95) - 1].toFixed(1),
    );
  }
  const id = crypto.randomUUID();
  const results = await Promise.all(
    Array.from({ length: 50 }, () => request('/v7/action', { id, kind: 'capsule' })),
  );
  assert.equal(new Set(results.map((x) => x.xp)).size, 1);
  assert.equal(
    (await db.prepare("SELECT count(*) n FROM v7_ledger WHERE kind='capsule'").first()).n,
    1,
  );
  await db.prepare('UPDATE rx_policy SET enabled=1,rewards=1').run();
  const call = (path, body) => request('/v7/reactor/' + path, body, users[0]);
  const encodeToken = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const unsigned =
    encodeToken({ alg: 'HS256', typ: 'JWT' }) +
    '.' +
    encodeToken({
      channel_id: '9',
      user_id: '101',
      opaque_user_id: 'U123',
      role: 'viewer',
      exp: Math.floor(Date.now() / 1000) + 120,
    });
  const signed = unsigned + '.' + createHmac('sha256', secret).update(unsigned).digest('base64url');
  async function panel(path, b) {
    const res = await mf.dispatchFetch(base + '/v7/reactor/' + path, {
      method: b ? 'POST' : 'GET',
      headers: {
        Origin: panelOrigin,
        Authorization: 'Extension ' + signed,
        'Content-Type': 'application/json',
      },
      body: b ? JSON.stringify(b) : undefined,
    });
    const value = await res.json();
    assert.equal(res.status, 200, JSON.stringify(value).slice(0, 120));
    return value;
  }
  const first = await call('start', { mode: 1, daily: false, rules, nonce: crypto.randomUUID() });
  assert.equal((await panel('state')).active.id, first.id);
  const g = await panel('resume', { id: first.id, seq: 0, resumes: 0 });
  const state = { ...g.state },
    events = [];
  for (let i = 320; i < 11000 && events.length < 6; i += 33) {
    const { distance, width } = sector(state, g, i);
    if (distance < width * 0.94 && distance > width * 0.4 && i - state.last >= 360) {
      assert(hit(state, g, i));
      events.push(i);
    }
  }
  assert.equal(events.length, 6);
  const elapsed = events.at(-1) + 55;
  await new Promise((resolve) => setTimeout(resolve, elapsed));
  const finish = {
    id: g.id,
    seq: 0,
    resumes: 1,
    rules,
    seed: g.seed,
    mode: g.mode,
    elapsed,
    events,
    finish: true,
  };
  const saved = await panel('frame', finish);
  assert(
    saved.saved &&
      saved.place === 1 &&
      saved.best === state.score &&
      saved.xp === 1 &&
      saved.points === 2,
  );
  assert.deepEqual(await panel('frame', finish), saved);
  const history = await call('history?kind=ranked');
  assert.equal(history.items.length, 1);
  assert.equal(history.items[0].score, state.score);
  assert.deepEqual(history, await panel('history?kind=ranked'));
  assert.equal((await call('top?mode=1&period=all')).place, 1);
  assert.deepEqual((await call('state')).profile, (await panel('state')).profile);
  assert.equal((await request('/v7/me', null, users[0])).profile.xp, 501);
  const row = await db.prepare("SELECT summary FROM rx_runs WHERE status='valid'").first();
  const summary = JSON.parse(row.summary);
  assert.equal(summary.twitchId, '101');
  assert.equal(summary.xp, 1);
  assert(!JSON.stringify(history).includes('twitchId'));
  assert.equal(
    (await db.prepare("SELECT count(*) n FROM v7_ledger WHERE kind='reactor'").first()).n,
    1,
  );
  console.log(
    'Miniflare D1, website to signed panel recovery, PB, ranking, shared history and single XP grant verified',
  );
  const viewerOrigin = 'https://ilya427855-max.github.io';
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const encode = (bytes) => Buffer.from(bytes).toString('base64');
  const pub = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
  const sign = async (fields) =>
    encode(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        pair.privateKey,
        new TextEncoder().encode(JSON.stringify(fields)),
      ),
    );
  await request('/v7/device', {
    pub,
    signature: await sign([viewerOrigin, 'device', 'Bearer ' + session]),
  });
  const stamp = String(Math.floor(Date.now() / 1000)),
    nonce = crypto.randomUUID(),
    url = base + '/v7/me';
  const sig = await sign([viewerOrigin, url, 'GET', stamp, nonce, {}]);
  const restore = () =>
    mf.dispatchFetch(url, {
      headers: {
        Origin: viewerOrigin,
        Authorization: 'KR36 ' + [pub, stamp, nonce, sig].join('.'),
      },
    });
  const restored = await restore();
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).login, 'tester');
  assert.equal((await restore()).status, 409);
  assert.equal(
    (
      await mf.dispatchFetch(url, {
        headers: { Origin: viewerOrigin, Authorization: 'Bearer ' + session },
      })
    ).status,
    401,
  );
  console.log('Miniflare restored verified viewer, consumed bearer and rejected proof replay');
  assert.equal(await db.prepare('SELECT * FROM v7_drift').first(), null);
  console.log(
    'Miniflare worker + D1: double migration, private session, opt-in, 50 concurrent HTTP retries, 1 receipt, zero drift',
  );
} finally {
  await mf.dispose();
}
