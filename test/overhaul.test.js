import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { present, echo, chatFilter } from '../stream/chat.js';
import { Cat, scene } from '../source/companion.js';
import { fixture } from './db.js';
import { api, site } from '../admin/v7.js';
import { config, hash, reconcile, wallet } from '../admin/economy.js';
import { beat, chat, relay } from '../admin/stream.js';
const t = 1797000000,
  base = 'https://lab.test';
test('Common Twitch account: normal owner chat survives, exact echo hidden once, moderation and emotes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kr36-')),
    reply = '@test · Ур. 7 · Научный сотрудник';
  const file = join(dir, 'echo-' + (t % 24) + '.txt');
  try {
    writeFileSync(file, t + ' ' + createHash('sha256').update(reply).digest('hex'));
    const data = {
      user: { login: 'kriptonilya36', id: '42', name: 'Илья' },
      messageId: 'test-1',
      emotes: [
        {
          Name: 'Kappa',
          ImageUrl: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0',
        },
      ],
    };
    const p = (text) => present('ChatMessage', { ...data, text }, {}, (s) => echo(s, dir, t + 2));
    assert.equal(p('Привет, чат!').name, 'Илья');
    assert.equal(p(reply), undefined);
    assert.equal(p(reply).uid, '42');
    const filter = chatFilter();
    const deliver = (messageId, text) =>
      filter(
        'ChatMessage',
        { ...data, broadcaster: { login: 'kriptonIlya36' }, messageId, text },
        {},
        (s) => echo(s, dir, t + 3),
      );
    const a = 'Ссылка на сектор',
      b = 'Результат команды';
    writeFileSync(
      file,
      [a, b].map((x) => t + ' ' + createHash('sha256').update(x).digest('hex')).join('\r\n'),
    );
    assert.equal(deliver('reply-a', a), undefined);
    assert.equal(deliver('reply-b', b), undefined);
    assert.equal(deliver('reply-a', a), undefined);
    assert.equal(deliver('owner-a', a).owner, true);
    assert.equal(deliver('owner-a', a), undefined);
    assert.equal(deliver('owner-b', 'Привет!').owner, true);
    assert.deepEqual(p('Kappa 😃 <svg/onload=x>').parts[0], ['25', 'Kappa']);
    assert.equal(p('!кот'), undefined);
    assert.equal(present('Whisper', data), undefined);
    assert.equal(present('ChatMessage', { ...data, isTest: true, text: 'no' }), undefined);
    assert.deepEqual(present('ChatMessageDeleted', data), { remove: 'test-1' });
    assert.deepEqual(present('UserTimedOut', { targetUser: { id: '99' } }), { ban: '99' });
    assert.deepEqual(present('UserBanned', { targetUser: { id: '42' } }), { ban: '42' });
    assert.deepEqual(present('ChatCleared', {}), { remove: '*' });
  } finally {
    unlinkSync(file);
    rmdirSync(dir);
  }
});
test('Cat choreography, sleep and wake, duplicate and cancellation at each phase', () => {
  for (const k of ['nano_mint', 'experiment', 'energy_pulse']) {
    for (const ms of [300, 1200, 1600, 4500, 8500, 9300, 9930]) {
      const c = new Cat(0);
      c.send(k, 1, 10000, 'one', true);
      assert(!c.send(k, 2, 10000, 'one', true));
      const x = scene(c, ms);
      if (ms < 1400) assert.equal(x.opacity, 0);
      if (ms === 4500) assert.equal(x.play * x.step * x.cushion * x.opacity, 1);
      if (ms > 9100) assert.equal(x.opacity, 0);
      c.stop();
      assert.equal(scene(c, ms + 1).cushion + scene(c, ms + 2).opacity, 0);
      c.stop(true);
      assert.equal(c.pose(ms + 5), 'paused');
    }
  }
  const c = new Cat(0);
  assert.equal(c.pose(90001), 'sleep');
  c.send('chat', 90003);
  assert.equal(c.pose(90004), 'waking');
  for (let i = 0; i < 150; i++) c.send('chat', 90010 + i);
  assert.equal(c.queue.length, 0);
  assert.equal(c.pose(92000), 'chat');
});
test('Independent viewer state, old roles, numeric owner and unchanged wallet after onboarding', async () => {
  const db = fixture(4),
    env = { DB: db, ADMIN_ORIGIN: base, TWITCH_OWNER_ID: '4', OPERATORS: '1', READERS: '1' };
  const req = async (path, body, key = 'viewer', o = site) => {
    const u = new URL('/v7/' + path, base);
    return api(
      new Request(u, {
        method: body ? 'POST' : 'GET',
        headers: { Origin: o, 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: body ? JSON.stringify(body) : null,
      }),
      env,
      u,
      t,
    );
  };
  for (const [key, uid, ttl] of [
    ['viewer', 1, 600],
    ['second', 1, 600],
    ['other', 2, 600],
    ['expired', 3, -1],
    ['owner', 4, 600],
  ])
    db.db
      .prepare('INSERT INTO v7_sessions VALUES(?,?,?,?,?)')
      .run(await hash(key), String(uid), 'viewer' + uid, t + ttl, '');
  const me = async (key) => (await req('me?role=owner&uid=4', null, key)).json();
  assert.equal((await me('viewer')).role, null);
  assert.equal((await me('owner')).role, 'owner');
  assert.equal((await req('admin', { op: 'report' }, 'expired')).status, 401);
  for (const k of ['viewer', 'second', 'other'])
    for (const op of ['report', 'publish', 'audit', 'export', 'stop', 'safe', 'preview'])
      assert.equal((await req('admin?uid=4', { op, role: 'owner', owner_id: '4' }, k)).status, 403);
  assert.equal(
    (await req('onboarding', { result: 'completed' }, 'viewer', 'https://other.test')).status,
    403,
  );
  assert.equal((await req('onboarding', { result: 'completed', uid: 2 })).status, 400);
  assert.equal((await me('viewer')).onboarding, false);
  const before = await wallet(db, '1');
  db.db.exec("DELETE FROM kr36_visits WHERE uid='1'");
  assert.equal((await me('second')).onboarding, true);
  assert.equal((await req('onboarding', { result: 'skipped' })).status, 200);
  assert.equal((await me('second')).onboarding, false);
  assert.equal((await req('onboarding', { result: 'completed' })).status, 200);
  assert.deepEqual(await wallet(db, '1'), before);
  assert.equal((await req('action', { kind: 'pet', uid: 2, id: crypto.randomUUID() })).status, 400);
  assert.equal((await req('history?offset=1%27OR%201=1')).status, 400);
  assert.equal((await req('me', null, 'expired')).status, 401);
  const catalog = await (await req('catalog')).json();
  for (const k of ['overlay', 'v', 'stop', 'frozen', 'safe', 'version'])
    assert(!Object.hasOwn(catalog, k));
});
test('100 unique + duplicate Twitch deliveries. Single reply, safe mode, consent and bounded alerts', async () => {
  const db = fixture(),
    env = { DB: db, TWITCH_OWNER_ID: '99' },
    c = await config(db);
  await beat(db, 'obs', t);
  const call = (b) => chat(env, b, t, c);
  const reply = await Promise.allSettled(
    Array.from({ length: 100 }, async () => {
      const packet = {
        event: crypto.randomUUID(),
        type: 'command',
        uid: '1',
        login: 'viewer1',
        command: '!профиль',
      };
      try {
        return await call(packet);
      } finally {
        assert.deepEqual(await call(packet), {});
      }
    }),
  );
  assert.equal(reply.filter((x) => x.value?.reply).length, 1);
  assert.equal(reply.filter((x) => x.reason?.code === 'LIMIT').length, 99);
  for (const type of ['follow', 'sub', 'raid', 'gift', 'bits']) {
    const event = crypto.randomUUID();
    await call({ event, type });
    await call({ event, type });
  }
  const x = await relay(db, { online: true }, t, c);
  assert.equal(x.alerts.length, 5);
  assert.equal(new Set(x.alerts.map((a) => a.kind)).size, 5);
  assert.equal((await relay(db, { online: true }, t, { ...c, safe: true })).clear, true);
  assert.equal(await reconcile(db), 0);
});
