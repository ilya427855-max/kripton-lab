import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { apply, config, hash, reconcile, wallet } from '../admin/economy.js';
import { control } from '../admin/control.js';
import { api, site } from '../admin/v7.js';
import { outcome, validate } from '../admin/catalog.js';
import { chat } from '../admin/stream.js';
const t = 1797010000;
test('read existing v2 as luck20 without rewriting rows, gate old requests, replay and roll back safely', async (ctx) => {
  const DB = fixture(3, { historic: true }),
    env = {
      DB,
      TWITCH_OWNER_ID: '1',
      ADMIN_ORIGIN: 'https://local.invalid',
      V7_CUTOVER: 'approved',
    };
  ctx.after(() => DB.db.close());
  const secret = crypto.randomUUID() + crypto.randomUUID();
  DB.db
    .prepare('INSERT INTO v7_sessions VALUES(?,?,?,?,?)')
    .run(await hash(secret), '2', 'viewer2', t + 86400, '');
  const call = async (path, b, expected = 200, when = t) => {
    const u = new URL('/v7/' + path, env.ADMIN_ORIGIN);
    const r = await api(
      new Request(u, {
        method: b ? 'POST' : 'GET',
        headers: {
          Origin: site,
          Authorization: 'Bearer ' + secret,
          'Content-Type': 'application/json',
        },
        body: b ? JSON.stringify(b) : undefined,
      }),
      env,
      u,
      when,
    );
    const x = await r.json();
    assert.equal(r.status, expected, path + ' ' + x.error);
    return x;
  };
  let n = 0;
  const random = crypto.getRandomValues.bind(crypto);
  ctx.mock.method(crypto, 'getRandomValues', (a) =>
    a instanceof Uint32Array && a.length === 1 ? a.fill(n) : random(a),
  );
  const previous = { id: crypto.randomUUID(), kind: 'capsule', arg: null };
  // Load an old paid receipt and its wallet into an independent, pre-edition
  // database. Both databases keep the original immutability triggers enabled.
  const prior = fixture(3);
  ctx.after(() => prior.db.close());
  const saved = await apply(prior, '2', 'web:2:' + previous.id, 'capsule', null, t);
  assert.equal(saved.cost, 100);
  assert.equal(saved.xp, 400);
  const row = prior.db.prepare('SELECT * FROM v7_ledger WHERE pid=2 AND rev=1').get();
  const values = Object.values(row);
  DB.db
    .prepare('INSERT INTO v7_ledger VALUES(' + values.map(() => '?').join(',') + ')')
    .run(...values);
  const old = prior.db.prepare('SELECT * FROM v7_wallet WHERE pid=2').get();
  DB.db
    .prepare('UPDATE v7_wallet SET xp=?,rev=?,life=?,kr=?,rep=?,data=? WHERE pid=2')
    .run(old.xp, old.rev, old.life, old.kr, old.rep, old.data);
  assert.equal(await reconcile(DB), 0);
  const snapshot = () => DB.db.prepare('SELECT * FROM v7_config WHERE v=2').get();
  const original = snapshot(),
    player = await wallet(DB, '2');
  const { v, stop, frozen, ...rules } = await config(DB);
  assert.equal(v, 2);
  const stats = validate(rules);
  const view = await call('catalog');
  for (const k of ['capsule', 'experiment']) {
    assert.deepEqual(Object.keys(view[k]).sort(), [
      'cooldown_seconds',
      'cost_xp',
      'daily_cap',
      'max_loss_xp',
      'min_balance_xp',
      'rule',
    ]);
    assert.equal(view[k].cost_xp, 0);
    assert.equal(view[k].min_balance_xp, 250);
    assert.equal(view[k].max_loss_xp, k === 'capsule' ? 200 : 250);
    assert.equal(stats[k].rtp, null);
    const draws = Array.from({ length: 10000 }, (_, i) => outcome(rules[k], i).payout_xp);
    assert.equal(
      draws.reduce((a, b) => a + b, 0),
      200000,
    );
    assert.equal(Math.min(...draws), -view[k].max_loss_xp);
    assert.equal(Math.max(...draws), k === 'capsule' ? 1500 : 2000);
    const stale = await call('action', { kind: k, id: crypto.randomUUID(), arg: null }, 409);
    assert.equal(stale.error, 'STALE');
  }
  assert.doesNotMatch(JSON.stringify(view), /weight_bps|payout_xp|outcomes|вероятност|шанс/iu);
  assert.deepEqual(await call('action', previous), saved);
  const r = await chat(
    env,
    {
      type: 'command',
      uid: '2',
      login: 'viewer2',
      event: crypto.randomUUID(),
      command: '!эксперимент',
    },
    t,
    await config(DB),
  );
  assert.match(r.reply, /подтверди на сайте/);
  assert.deepEqual(await wallet(DB, '2'), player);
  assert.deepEqual(snapshot(), original);
  const request = (kind) => ({
    id: crypto.randomUUID(),
    kind,
    version: 2,
    arg: { rule: view[kind].rule, maxLoss: view[kind].max_loss_xp, version: 2 },
  });
  const attempt = request('experiment');
  const entries = await Promise.all(Array.from({ length: 12 }, () => call('action', attempt)));
  assert.equal(new Set(entries.map(JSON.stringify)).size, 1);
  assert.equal(entries[0].net, -250);
  assert.equal(entries[0].xp, 150);
  assert.equal(entries[0].life, 500);
  assert.equal(entries[0].cost, 0);
  assert.equal((await call('action', request('capsule'), 409, t + 3600)).error, 'BALANCE');
  const large = request('capsule');
  n = 9999;
  const result = await chat(
    env,
    {
      type: 'command',
      uid: '3',
      login: 'viewer3',
      event: crypto.randomUUID(),
      command: '!капсула',
    },
    t + 12,
    await config(DB),
  );
  assert.match(result.reply, /подтверди на сайте/);
  assert.equal((await wallet(DB, '3')).rev, 0);
  await control(env, '1', { op: 'mute' }, t + 3700);
  assert.equal((await config(DB)).capsule.cost_xp, 0);
  assert.equal((await call('action', large, 409, t + 3701)).error, 'STALE');
  await control(env, '1', { op: 'rollback', v: 2 }, t + 3900);
  assert.equal((await config(DB)).capsule.cost_xp, 100);
  assert.equal((await call('action', large, 409, t + 3901)).error, 'STALE');
  assert.deepEqual(await call('action', attempt, 200, t + 3902), entries[0]);
  assert.deepEqual(snapshot(), original);
  assert.equal(await reconcile(DB), 0);
});
