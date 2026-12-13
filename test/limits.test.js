import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { apply, wallet, one, reconcile, currentEvent, config } from '../admin/economy.js';
import { control } from '../admin/control.js';
import { beat, chat } from '../admin/stream.js';
const t = 1797010000;
const act = (db, kind, arg = null, time = t) =>
  apply(db, '1', crypto.randomUUID(), kind, arg, time);
const env = (DB) => ({ DB, TWITCH_OWNER_ID: '99', V7_CUTOVER: 'approved', OPERATORS: '7' });
test('Moscow midnight does not reset rolling chat cooldown, ranks survive spend', async () => {
  const db = fixture();
  const before = 86400 * 21000 + 75599;
  await act(db, 'chat', null, before);
  await assert.rejects(act(db, 'chat', null, before + 1), /COOLDOWN/);
  await act(db, 'chat', null, before + 600);
  assert.equal(JSON.parse((await wallet(db, '1')).data).days, 2);
  for (let i = 0; i < 3; i++) await act(db, 'capsule', null, before + 600 + i * 3600);
  await assert.rejects(act(db, 'capsule', null, before + 12000), /COOLDOWN|BALANCE/);
  assert((await wallet(db, '1')).life >= 540);
});
test('shared experiment limit with chat, safe handling of duplicate message', async () => {
  const db = fixture();
  const command = {
    type: 'command',
    command: '!эксперимент',
    login: 'viewer1',
    uid: '1',
    event: crypto.randomUUID(),
  };
  const result = await chat(env(db), command, t, await config(db));
  assert.match(result.reply, /[+-]\d+ XP/);
  await assert.rejects(act(db, 'experiment'), /COOLDOWN/);
  assert.deepEqual(await chat(env(db), command, t + 20, await config(db)), {});
  assert.equal((await wallet(db, '1')).rev, 1);
});
test('free event choice, repeat, cap, TTL, weekly and seasonal progress', async () => {
  const db = fixture();
  for (const kind of [2, 7, 6]) {
    await control(env(db), '99', { op: 'schedule', kind, start: t }, t);
    const e = await currentEvent(db, t);
    await act(db, 'contribute', { id: e.id, choice: kind === 2 ? 'юг' : '' });
    const done = await currentEvent(db, t);
    assert.equal(done.state, 'completed');
    if (kind === 2) assert.equal(done.votes[0].n, 1);
    await assert.rejects(act(db, 'contribute', { id: e.id }), /INACTIVE/);
  }
  const w = await wallet(db, '1'),
    data = JSON.parse(w.data);
  assert.equal(data.day.event, 100);
  assert.equal(w.xp, 610);
  assert(data.week.quests.includes(6));
  assert.equal(data.inventory[29], 1);
  assert.equal(data.grants.length, new Set(data.grants).size);
  await control(env(db), '99', { op: 'schedule', kind: 3, start: t }, t);
  const e = await currentEvent(db, t);
  assert.equal((await currentEvent(db, e.until + 1)).state, 'completed');
});
test('owner mute, pause, skip and exactly one pre-start refund', async () => {
  const db = fixture();
  const run = (op) => control(env(db), '99', { op }, t);
  await beat(db, 'bot', t);
  await beat(db,'twitch',t,JSON.stringify({verified:true,live:true}));await beat(db,'obs',t);
  await run('mute');
  assert.equal((await config(db)).overlay.mute, false);
  await run('hold');
  await assert.rejects(act(db, 'buy', 'alarm'), /DISABLED/);
  await run('hold');
  await act(db, 'buy', 'alarm');
  await run('skip');
  await assert.rejects(run('skip'), /EMPTY/);
  assert.equal((await wallet(db, '1')).kr, 10);
  assert.equal((await one(db, "SELECT count(*) n FROM v7_ledger WHERE kind='refund'")).n, 1);
  assert.equal(await reconcile(db), 0);
});
