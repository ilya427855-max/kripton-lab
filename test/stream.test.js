import test from 'node:test';
import assert from 'node:assert/strict';
import { Cat } from '../source/companion.js';
import { fixture } from './db.js';
import { apply, config, one, wallet, reconcile } from '../admin/economy.js';
import { chat, beat, relay } from '../admin/stream.js';
import { control } from '../admin/control.js';
const t = 1797010000;
test('sleep, wake, coalescing, priority, stop and bounded queue', () => {
  const cat = new Cat(0);
  assert.equal(cat.pose(90000), 'sleep');
  cat.send('chat', 90001);
  assert.equal(cat.pose(90002), 'waking');
  for (let i = 0; i < 50; i++) cat.send('chat', 90100 + i);
  assert.equal(cat.queue.length, 0);
  cat.send('alarm', 91000, 180000);
  cat.send('follow', 92000);
  assert.equal(cat.pose(110000), 'alarm');
  assert.equal(cat.pose(271001), 'sleep');
  cat.stop();
  assert.equal(cat.current, null);
});
test('privacy, bot loop, HUD, bounded rate and delivery', async () => {
  const db = fixture(),
    env = { DB: db, TWITCH_OWNER_ID: '99', TWITCH_BOT_ID: '88' };
  const c = await config(db),
    b = {
      uid: '1',
      login: 'viewer1',
      type: 'command',
      command: '!баланс',
      event: crypto.randomUUID(),
    };
  await beat(db, 'bot', t);
  await beat(db,'twitch',t,JSON.stringify({verified:true,live:true}));await beat(db,'obs',t);
  assert.deepEqual(await chat(env, { ...b, uid: '88', event: crypto.randomUUID() }, t, c), {});
  await chat(env, b, t, c);
  await assert.rejects(chat(env, { ...b, event: crypto.randomUUID() }, t + 1, c), /LIMIT/);
  await apply(db, '1', crypto.randomUUID(), 'buy', 'pet', t);
  const { effect, hud } = await relay(db, { online: true }, t + 1, c);
  assert.equal(hud.length, 1);
  await relay(db, { ...effect, ack: 'started' }, t + 2, c);
  await relay(db, { ...effect, ack: 'delivered' }, t + 6, c);
  assert.equal((await one(db, 'select status from v7_outbox')).status, 'delivered');
  await apply(
    db,
    '1',
    crypto.randomUUID(),
    'settings',
    { specialty: 'Инженер', risk: false, hud: false, public: false },
    t + 12,
  );
  const r = await chat(env, { ...b, event: crypto.randomUUID() }, t + 15, c);
  assert(!r.reply.includes('XP'));
  await assert.rejects(apply(db, '1', crypto.randomUUID(), 'capsule', null, t + 16), /OPT_IN/);
});
test('two-step adjustment, limit and duplicate receipt', async () => {
  const db = fixture(),
    env = { DB: db, TWITCH_OWNER_ID: '99' };
  const data = {
    uid: '1',
    arg: { xp: -251, kr: 0, reason: 'Test correction', rev: 0 },
    id: crypto.randomUUID(),
  };
  const { confirm } = await control(env, '99', { op: 'estimate', ...data }, t);
  const act = () => control(env, '99', { op: 'adjust', ...data, confirm }, t + 1);
  assert.deepEqual(await act(), await act());
  assert.equal((await wallet(db, '1')).xp, 249);
  await assert.rejects(apply(db, '1', crypto.randomUUID(), 'experiment', null, t + 10), /BALANCE/);
  assert.equal(await reconcile(db), 0);
});
test('synthetic viewer activity and ledger p95', async () => {
  for (const n of [10, 50, 100]) {
    const db = fixture(n);
    const timings = await Promise.all(
      Array.from({ length: n }, async (_, i) => {
        const start = performance.now();
        await apply(db, String(i + 1), crypto.randomUUID(), 'chat', null, t);
        return performance.now() - start;
      }),
    );
    timings.sort((a, b) => a - b);
    console.log(
      n,
      'p95 ms',
      timings[Math.ceil(n * 0.95) - 1].toFixed(1),
      'heap MB',
      Math.round(process.memoryUsage().heapUsed / 1048576),
    );
    assert.equal(await reconcile(db), 0);
  }
});
