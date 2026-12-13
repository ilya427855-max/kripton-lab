import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { validate, draw, outcome, defaults, level, dateKeys } from '../admin/catalog.js';
import { apply, config, one, hash, reconcile, wallet, currentEvent } from '../admin/economy.js';
import { api, site } from '../admin/v7.js';
import { control } from '../admin/control.js';
import { chat, beat, relay, settle } from '../admin/stream.js';
const t = 1797010000,
  act = (db, k, arg = null, time = t, id = crypto.randomUUID()) => apply(db, '1', id, k, arg, time);
const env = (db) => ({
  DB: db,
  ADMIN_ORIGIN: 'https://example.org',
  TWITCH_OWNER_ID: '99',
  OPERATORS: '8',
  READERS: '7',
  V7_CUTOVER: 'approved',
});
test('math, thresholds, ranges, rejection, Moscow midnight', () => {
  const stats = validate(defaults);
  assert.equal(stats.capsule.payout, 69.35);
  assert.equal(stats.experiment.payout, 31.2);
  assert.equal(stats.capsule.loss, 76);
  assert.equal(stats.experiment.loss, 58);
  for (const g of [defaults.capsule, defaults.experiment]) {
    let n = 0;
    for (const o of g.outcomes) {
      assert.equal(outcome(g, n), o);
      n += o.weight_bps;
      assert.equal(outcome(g, n - 1), o);
    }
  }
  let a = [4294967295, 4294960000, 9999];
  assert.equal(
    draw(() => a.shift()),
    9999,
  );
  assert.equal(level(4000), 11);
  assert.equal(level(1e6), 100);
  assert.notEqual(dateKeys(75599, 'Europe/Moscow')[0], dateKeys(75600, 'Europe/Moscow')[0]);
});
test('50 copies, changed payload, distinct parallel actions, persisted receipt', async () => {
  const db = fixture(),
    id = crypto.randomUUID();
  const results = await Promise.all(
    Array.from({ length: 50 }, () => act(db, 'capsule', null, t, id)),
  );
  assert.equal(new Set(results.map(JSON.stringify)).size, 1);
  assert.equal((await wallet(db, '1')).rev, 1);
  await assert.rejects(act(db, 'experiment', null, t, id), /CONFLICT/);
  const out = await Promise.allSettled(Array.from({ length: 50 }, () => act(db, 'experiment')));
  assert.equal(out.filter((x) => x.status === 'fulfilled').length, 1);
  await assert.rejects(act(db, 'capsule', null, t + 3599), /COOLDOWN/);
  assert.deepEqual(await act(db, 'capsule', null, t + 86400, id), results[0]);
  assert.equal(await reconcile(db), 0);
});
test('chat, trust, samples, quests, inventory and active days', async () => {
  const db = fixture();
  db.db.exec("UPDATE v7_wallet SET data=json_set(data,'$.trust',58)");
  for (let i = 0; i < 12; i++) await act(db, 'chat', null, t + 600 * i);
  await assert.rejects(act(db, 'chat', null, t + 7200), /COOLDOWN/);
  for (let i = 0; i < 3; i++) {
    await act(db, 'pet', null, t + i * 1800);
    await act(db, 'sample', null, t + i * 1800);
  }
  await assert.rejects(act(db, 'sample'), /NO_SAMPLE/);
  assert.equal((await wallet(db, '1')).xp, 500 + 104 + 15);
  await act(db, 'craft', 12);
  await assert.rejects(act(db, 'recycle', 12));
  for (let i = 1; i <= 2; i++) await act(db, 'chat', null, t + i * 86400);
  assert.equal((await wallet(db, '1')).kr, 11);
  assert.equal(await reconcile(db), 0);
});
test('offline, injection between write and outbox, lost ack, refund once', async () => {
  const db = fixture(),
    c = await config(db);
  await assert.rejects(act(db, 'buy', 'alarm'), /OFFLINE/);
  await beat(db, 'bot', t);
  await beat(db,'twitch',t,JSON.stringify({verified:true,live:true}));await beat(db,'obs',t);
  db.fault = 4;
  await assert.rejects(act(db, 'buy', 'alarm'), /injected/);
  delete db.fault;
  assert.equal((await wallet(db, '1')).kr, 10);
  await act(db, 'buy', 'alarm');
  await settle(db, t + 121);
  await settle(db, t + 122);
  assert.equal((await wallet(db, '1')).kr, 10);
  await beat(db, 'bot', t + 125);
  await beat(db, 'obs', t + 125);
  await act(db, 'buy', 'radio', t + 125);
  const { effect } = await relay(db, { online: true }, t + 126, c);
  await relay(db, { ...effect, ack: 'started' }, t + 127, c);
  await assert.rejects(relay(db, { ...effect, ack: 'started' }, t + 127, c));
  await settle(db, t + 200);
  assert.equal(
    (await one(db, 'SELECT status FROM v7_outbox WHERE id=?', effect.id)).status,
    'uncertain',
  );
  await control(env(db), '99', { op: 'refund', id: effect.id }, t + 201);
  assert.equal((await wallet(db, '1')).kr, 10);
  assert.equal(await reconcile(db), 0);
});
test('RBAC, publish and rollback, events, safe, freeze', async () => {
  const db = fixture(10),
    run = (op, extra = {}, user = '99') => control(env(db), user, { op, ...extra }, t);
  await assert.rejects(run('safe', {}, '7'), /ROLE/);
  await assert.rejects(run('draft', { config: defaults }, '8'), /ROLE/);
  const c = structuredClone(defaults);
  c.experiment.outcomes[0].weight_bps = 1;
  await assert.rejects(run('draft', { config: c }));
  await run('draft', { config: defaults });
  await run('publish', { config: defaults });
  await run('rollback', { v: 2 });
  for (let i = 1; i < 10; i++) await apply(db, String(i), crypto.randomUUID(), 'chat', null, t);
  await run('schedule', { kind: 0, start: t }, '99');
  const e = await currentEvent(db, t);
  assert.equal(e.goal, 4);
  await act(db, 'contribute', { id: e.id });
  await assert.rejects(act(db, 'contribute', { id: e.id }));
  await run('pause');
  await run('resume');
  await run('cancel');
  await run('safe');
  await assert.rejects(act(db, 'pet'), /READ_ONLY/);
  db.db.exec('UPDATE v7_wallet SET xp=xp+1 WHERE pid=1');
  assert.equal(await reconcile(db), 1);
  assert.equal((await config(db)).frozen, 1);
});
test('origin, payload, user isolation, service auth, replay and fallback', async () => {
  const db = fixture(),
    e = env(db),
    c = await config(db);
  const call = (path, origin = site, b, token = 'bad') => {
    const u = new URL(e.ADMIN_ORIGIN + path),
      req = new Request(u, {
        method: b ? 'POST' : 'GET',
        headers: {
          ...(origin ? { Origin: origin } : {}),
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(b),
      });
    return api(req, e, u, t);
  };
  assert.equal((await call('/v7/me?u=1')).status, 401);
  assert.equal((await call('/v7/action', 'https://wrong.com', {})).status, 403);
  assert.equal((await call('/v7/action', site, { text: 'x'.repeat(4100) })).status, 413);
  db.db
    .prepare('INSERT INTO v7_sessions VALUES(?,?,?,?,?)')
    .run(await hash('auth'), '1', 'viewer1', t + 60, '');
  assert.equal(
    (await call('/v7/action', site, { kind: 'pet', uid: '99', id: crypto.randomUUID() }, 'auth'))
      .status,
    400,
  );
  e.KR36_BOT_TOKEN = crypto.randomUUID().repeat(2);
  const b = { type: 'heartbeat', nonce: crypto.randomUUID(), time: t };
  assert.equal((await call('/v7/bot', null, b, e.KR36_BOT_TOKEN)).status, 200);
  assert.equal((await call('/v7/bot', null, b, e.KR36_BOT_TOKEN)).status, 409);
  const cmd = {
    type: 'command',
    event: crypto.randomUUID(),
    uid: '1',
    login: 'viewer1',
    command: '!профиль',
  };
  assert.match((await chat(e, cmd, t, c)).reply, /Ур\./);
  assert.deepEqual(await chat(e, cmd, t, c), {});
});
