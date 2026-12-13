import { fixture } from './db.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { api, site } from '../admin/v7.js';
import { extensionUser, panelOrigin } from '../admin/extension.js';
import { reactor, calendar, settleCore, board, needsReview } from '../admin/reactor.js';
import { rules, sector, hit, initial, phase, replay, span } from '../source/core.js';
import { apply, reconcile, one } from '../admin/economy.js';
import { control } from '../admin/control.js';
const t = 1797010000,
  base = 'https://lab.test';
function setup(n = 2) {
  const DB = fixture(n);
  DB.db.exec(
    "UPDATE rx_policy SET enabled=1,rewards=1;UPDATE v7_wallet SET data=json_set(data,'$.settings.stats',1)",
  );
  const env = {
    DB,
    ADMIN_ORIGIN: base,
    TWITCH_OWNER_ID: '2',
    TWITCH_EXTENSION_SECRET: randomBytes(32).toString('base64'),
  };
  const call = (path, b, dt = 0, uid = '1', source = 'site') =>
    reactor(
      env,
      uid,
      source,
      new URL(base + '/v7/reactor/' + path),
      b ? 'POST' : 'GET',
      b,
      t + Math.floor(dt / 1000),
      t * 1000 + dt,
    );
  return { DB, env, call };
}
const start = (mode = 0, daily = false) => ({ mode, daily, nonce: crypto.randomUUID(), rules });
function frame(g, finish = true) {
  const { seed, mode, id, seq } = g;
  const s = { ...g.state },
    events = [];
  for (let i = 200; i < span - 100; i += 37) {
    const { distance, width } = sector(s, g, i);
    if (i - (events.at(-1) || 0) > 420 && distance < width * 0.91 && distance > width * 0.4) {
      hit(s, g, i);
      events.push(i);
    }
  }
  return { id, seed, mode, seq, resumes: g.state.resumes, rules, elapsed: span, events, finish };
}
test('Extension scoped origin, signed JWT, exp, role, channel, owner and anonymous', async () => {
  const { env } = setup();
  const jwt = (changes) => {
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const raw =
      enc({ alg: 'HS256', typ: 'JWT' }) +
      '.' +
      enc({
        exp: t + 60,
        user_id: '1',
        channel_id: '2',
        role: 'viewer',
        opaque_user_id: 'U12345',
        ...changes,
      });
    return (
      'Extension ' +
      raw +
      '.' +
      createHmac('sha256', Buffer.from(env.TWITCH_EXTENSION_SECRET, 'base64'))
        .update(raw)
        .digest('base64url')
    );
  };
  assert.equal(await extensionUser(env, jwt(), t), '1');
  for (const bad of [
    { exp: t },
    { role: 'external' },
    { role: 'broadcaster' },
    { channel_id: '1' },
    { opaque_user_id: 'A1' },
    { user_id: '' },
  ])
    await assert.rejects(extensionUser(env, jwt(bad), t));
  await assert.rejects(extensionUser(env, jwt() + 'a', t));
  const request = async (origin, path, auth = jwt()) => {
    const u = new URL(base + '/v7/' + path);
    return api(new Request(u, { headers: { Origin: origin, Authorization: auth } }), env, u, t);
  };
  const r = await request(panelOrigin, 'reactor/state');
  assert.equal(r.status, 200);
  assert.equal((await r.json()).linked, true);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), panelOrigin);
  for (const [o, p] of [
    [site, 'reactor/state'],
    [panelOrigin, 'admin'],
    ['https://bad.test', 'reactor/state'],
  ])
    assert((await request(o, p)).status >= 400);
  await assert.rejects(control(env, '1', { op: 'reactor' }, t), /ROLE/);
});
test('shared slot, clock, tampering, checkpoint expiry, repeated settlement, recovery and caps', async () => {
  const { DB, call } = setup();
  const race = await Promise.allSettled([
    call('start', start()),
    call('start', start(), 0, '1', 'twitch'),
  ]);
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1);
  const src = race[0].status === 'fulfilled' ? 'site' : 'twitch',
    g = (await call('state', null, 0, '1', src)).active;
  const a = frame(g, false),
    submit = (x, dt = span) => call('frame', x, dt, '1', src);
  for (const delta of [
    { score: 1 },
    { seq: 1 },
    { mode: 1 },
    { seed: -1 },
    { elapsed: -1 },
    { events: [1, 2] },
    { events: [0.3] },
    { rules: 1 },
  ])
    await assert.rejects(submit({ ...a, ...delta }));
  await assert.rejects(submit(a, 1000));
  await assert.rejects(submit(a, 30000));
  await assert.rejects(call('frame', a, span, '2', src));
  const g2 = await submit(a);
  assert.equal(g2.seq, 1);
  await assert.rejects(submit(a));
  assert.deepEqual((await call('state', null, span, '1', src)).active, g2);
  const b = frame(g2);
  const r = await Promise.allSettled([submit(b, span * 2), submit(b, span * 2)]);
  assert(
    r.some((x) => x.status === 'fulfilled'),
    String(r[0].reason),
  );
  const saved = await submit(b, span * 2);
  assert.equal(saved.status, 'valid');
  assert.equal(saved.xp, 1);
  assert.equal((await one(DB, "SELECT count(*) n FROM v7_ledger WHERE kind='reactor'")).n, 1);
  await assert.rejects(submit({ ...b, events: [] }, span * 2));
  for (let i = 2; i < 10; i++) {
    const g = await call('start', start(i >= 8 ? 0 : i % 3, i >= 8), span * i);
    await call('frame', frame(g), span * (i + 1));
  }
  assert.equal((await one(DB, 'SELECT xp FROM v7_wallet WHERE pid=1')).xp, 505);
  assert.equal((await one(DB, 'SELECT sum(energy) e FROM rx_runs')).e, 60);
  assert.equal((await call('state')).profile.today.points, 30);
  assert.equal((await one(DB, 'SELECT count(*) n FROM v7_drift')).n, 0);
  await settleCore(DB, t + 32 * 86400);
  await settleCore(DB, t + 32 * 86400);
  assert.equal((await one(DB, 'SELECT count(*) n FROM rx_prizes')).n, 1);
});
test('periods, visibility, tie order, exclusion, archive, collective idempotence', async () => {
  const { DB, call, env } = setup(6),
    cal = calendar(t);
  DB.db.exec(
    "CREATE TABLE kr36_import_reactor(snapshot_id TEXT,difficulty TEXT,combo INTEGER);INSERT INTO kr36_v4_state VALUES(1,'old');INSERT INTO kr36_import_reactor VALUES('old','lvl2',41)",
  );
  for (let j = 1; j <= 6; j++) {
    const uid = String(j);
    for (let i = 0; i < 9; i++) {
      const g = await call('start', start(), i * span, uid);
      const b = frame(g);
      await call('frame', b, (i + 1) * span, uid);
      if ((await call('state', null, (i + 1) * span, uid)).energy.mine === 60) break;
    }
  }
  const rank = (p) => board(DB, new URL(base + '/?period=' + p), cal, 1);
  for (const period of ['day', 'week', 'season', 'overall', 'all'])
    assert.equal((await rank(period)).total, 6);
  assert.equal((await rank('archive')).archive[0].combo, 41);
  assert.equal((await call('state')).energy.total, 360);
  await settleCore(DB, t);
  await settleCore(DB, t);
  assert.equal((await one(DB, 'SELECT count(*) n FROM rx_prizes')).n, 6);
  await apply(DB, '1', crypto.randomUUID(), 'privacy', false, t + 120);
  const hidden = await rank('day');
  assert.equal(hidden.total, 6);
  assert(hidden.items.some((x) => x.login === 'Скрытый игрок' && !x.avatar && !x.title));
  const id = (await one(DB, 'SELECT id FROM rx_runs LIMIT 1')).id;
  for (const [i, action] of ['excluded', 'valid'].entries())
    await control(env, '2', { op: 'reactor', action, id, reason: 'reviewed', rev: 1 + i }, t);
  assert.equal((await one(DB, "SELECT count(*) n FROM v7_audit WHERE action='reactor'")).n, 2);
});
test('legacy opt-out, parts, cosmetics, pins, no last copy recycle, no score injection', async () => {
  const { DB, call } = setup();
  const act = (k, arg) => apply(DB, '1', crypto.randomUUID(), k, arg, t);
  DB.db.exec("UPDATE v7_wallet SET data=json_set(data,'$.materials',10)");
  await assert.rejects(act('craft', 30));
  await act('exchange', 0);
  await act('craft', { item: 30, version: 2 });
  await act('wear', { slot: 'frame', value: 30 });
  await act('favorite', 30);
  await assert.rejects(act('recycle', 30));
  await assert.rejects(act('wear', { slot: 'frame', value: 31 }));
  await act('pin', 'Коллекционер · 1');
  await act('resetLook');
  await assert.rejects(call('skin', { skin: 8, id: crypto.randomUUID() }));
  await reconcile(DB);
  assert.equal((await one(DB, 'SELECT count(*) n FROM v7_drift')).n, 0);
  assert.equal(phase(200), 6);
  assert.equal(replay(initial(), { mode: 0, seq: 0, seed: 1 }, [1, 1], span), null);
});
test('server resume from the last checkpoint, stale tab fencing and isolated practice', async () => {
  const { DB, call } = setup();
  const g = await call('start', start(2));
  const next = await call('frame', frame(g, false), span);
  const t2 = span + 57000;
  const active = (await call('state', null, t2, '1', 'twitch')).active;
  assert.deepEqual(active, next);
  const req = { id: next.id, seq: 1, resumes: 0 };
  await assert.rejects(call('resume', req, t2, '2', 'twitch'));
  const resumed = await call('resume', req, t2, '1', 'twitch');
  assert.equal(resumed.state.score, next.state.score);
  await assert.rejects(call('resume', req, t2));
  await assert.rejects(call('frame', frame(next), t2 + span));
  const receipt = await call('frame', frame(resumed), t2 + span, '1', 'twitch');
  assert.equal(receipt.status, 'valid');
  assert.equal(receipt.place, 1);
  assert.equal((await call('top?mode=2&period=week')).best, receipt.score);
  DB.db.exec('UPDATE rx_policy SET enabled=0,rewards=0');
  await assert.rejects(call('start', start(), t2 + span));
  const practice = await call('start', { ...start(1), practice: true }, t2 + span);
  const before = await one(DB, 'SELECT * FROM v7_wallet WHERE pid=1');
  const result = await call('frame', frame(practice), t2 + 2 * span);
  assert.equal(result.status, 'practice');
  assert(result.saved && result.best === result.score);
  assert.deepEqual(await one(DB, 'SELECT * FROM v7_wallet WHERE pid=1'), before);
  assert.equal((await call('top?mode=1')).total, 0);
  assert.equal((await call('history?kind=practice')).items.length, 1);
  assert.equal((await call('history?kind=ranked')).items.length, 1);
  assert.equal((await call('history', null, t2, '2')).items.length, 0);
  const row = await one(DB, "SELECT * FROM rx_runs WHERE status='practice'");
  const summary = JSON.parse(row.summary);
  assert.equal(summary.twitchId, '1');
  assert.equal(summary.phase, phase(row.combo));
  assert.equal(summary.xp + summary.points + row.energy, 0);
  assert(!('twitchId' in result));
  await assert.rejects(
    control(
      { DB, TWITCH_OWNER_ID: '2' },
      '2',
      { op: 'reactor', action: 'valid', id: row.id, rev: 1, reason: 'testing' },
      t,
    ),
  );
});
test('all modes stay playable through combo 100, smooth beam, precision alone is not suspicious', async () => {
  const { call } = setup();
  for (let mode = 0; mode < 3; mode++) {
    let g = await call('start', start(mode), mode * span * 20),
      doubles = 0;
    for (let j = 0; j < 20; j++) {
      const s = { ...g.state },
        events = [];
      for (let i = 300; i < span; i += 13) {
        const z = sector(s, g, i);
        if (z.distance > z.width * 0.28 || span * j + i - s.last < 320) continue;
        if (s.pair !== null) doubles++;
        assert(hit(s, g, i));
        events.push(i);
        assert(Math.abs(z.ray - sector(s, g, i).ray) < 1e-8);
      }
      const finish = s.max > 105 || j === 19;
      const r = await call(
        'frame',
        { id: g.id, seq: j, mode, rules, seed: g.seed, events, elapsed: span, finish, resumes: 0 },
        (mode * 20 + j + 1) * span,
      );
      if (finish) {
        assert(r.max > 100 && doubles > 0);
        assert.equal(r.perfect, r.hits);
        assert.equal(r.accuracy, 100);
        assert.equal(r.status, 'valid');
        assert.equal(r.score, s.score);
        break;
      }
      const a = sector(s, g, span).ray,
        b = sector(r.state, r, 0).ray;
      assert(Math.abs(a - b - Math.round(a - b)) < 1e-8);
      g = r;
    }
  }
  assert(needsReview({ ...initial(), hits: 20, precise: 19, repeats: 18, elapsed: 24000 }));
});
test('rules archive and daily/overall windows keep accuracy, combo and separate scores', async () => {
  const { DB, call } = setup();
  for (let i = 0; i < 2; i++) {
    const g = await call('start', start(0, i === 1), i * span);
    const r = await call('frame', frame(g), (i + 1) * span);
    assert.equal(r.status, 'valid');
  }
  for (const type of ['daily', 'overall'])
    for (const window of ['day', 'week', 'season', 'all']) {
      const row = (await call('top?period=' + type + '&window=' + window)).items[0];
      assert(row.combo > 0 && row.accuracy === 100 && row.place === 1);
    }
  DB.db.exec("UPDATE rx_runs SET rules=2 WHERE challenge=''");
  assert.equal((await call('top?period=legacy')).total, 1);
  assert.equal((await call('top?period=all')).total, 0);
});
