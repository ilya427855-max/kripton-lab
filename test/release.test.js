import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { config, one } from '../admin/economy.js';
import { chat, beat } from '../admin/stream.js';
import { report } from '../admin/control.js';
test('Live bot version, D1 stamp, owner commands, privacy and HUD', async () => {
  const db = fixture(),
    env = { DB: db, TWITCH_OWNER_ID: '1', TWITCH_BOT_ID: '1' },
    c = await config(db);
  const t = 1797010000;
  const cmd = (command, dt) =>
    chat(
      env,
      { type: 'command', command, event: crypto.randomUUID(), uid: '1', login: 'viewer1' },
      t + dt,
      c,
    );
  await chat(env, { type: 'heartbeat', version: '7.0.4' }, t, c);
  assert.match((await cmd('!версия', 0)).reply, /Бот 7.0.4 · API 7.0.0 · D1 v7/);
  await beat(db, 'obs', t);
  assert.match((await cmd('!профиль', 11)).reply, /500 XP.*очереди/);
  assert.equal((await report(db, t + 12)).botRelease, '7.0.4');
  assert.equal((await one(db, "select count(*) n from v7_heartbeat where name like 'hud:%'")).n, 1);
  db.db.exec("UPDATE v7_wallet SET data=json_remove(data,'$.settings')");
  for (const [i, key] of [
    'достижения',
    'кот',
    'задания',
    'коллекция',
    'баланс',
    'профиль',
    'эксперимент',
    'помощь',
    'капсула',
  ].entries()) {
    const r = await cmd('!' + key, 22 + i * 11);
    assert.ok(r.reply?.length > 40);
    assert.doesNotMatch(r.reply, /500 XP/);
    if (key === 'эксперимент') assert.match(r.reply, /разреши участие/);
  }
  assert.match((await cmd('!версия', 130)).reply, /нет связи/);
  assert.equal((await one(db, 'SELECT rev FROM v7_wallet')).rev, 0);
});
