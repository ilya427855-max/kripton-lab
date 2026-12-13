import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { config, one } from '../admin/economy.js';
import { chat, beat } from '../admin/stream.js';
import { report, control } from '../admin/control.js';
test('Only owner can archive unconfirmed free previews, never viewer orders', async () => {
  const DB = fixture(),
    env = { DB, TWITCH_OWNER_ID: '9', OPERATORS: '8' };
  DB.db.exec(
    "INSERT INTO v7_outbox(id,pid,kind,cost,status) VALUES('preview',NULL,'radio',0,'uncertain'),('viewer',1,'pet',0,'uncertain'),('paid',1,'radio',3,'uncertain')",
  );
  const close = (id, actor = '9') => control(env, actor, { op: 'closePreview', id }, 1797010000);
  await assert.rejects(close('preview', '8'), /ROLE/);
  await assert.rejects(close('viewer'), /STATE/);
  await assert.rejects(close('paid'), /STATE/);
  await close('preview');
  await assert.rejects(close('preview'), /STATE/);
  assert.equal((await one(DB, "select count(*) n from v7_outbox where status='uncertain'")).n, 2);
  assert.equal(
    (await one(DB, "select status from v7_outbox where id='preview'")).status,
    'preview_unconfirmed',
  );
  assert.equal((await one(DB, 'select rev from v7_wallet')).rev, 0);
});
test('Live bot version, D1 stamp, owner commands, privacy and HUD', async () => {
  const db = fixture(),
    env = { DB: db, TWITCH_OWNER_ID: '1', TWITCH_BOT_ID: '1' },
    c = await config(db);
  const t = 1797010000;
  const cmd = (command, dt) =>
    chat(
      env,
      {
        type: 'command',
        command,
        event: crypto.randomUUID(),
        uid: '1',
        login: 'viewer1',
      },
      t + dt,
      c,
    );
  await chat(env, { type: 'heartbeat', version: '7.0.4' }, t, c);
  assert.deepEqual(await cmd('!версия', 0), {});
  await beat(db, 'obs', t);
  assert.match((await cmd('!профиль', 11)).reply, /Ур\./);
  assert.equal((await report(db, t + 12)).botRelease, '7.0.4');
  assert.equal((await one(db, "select count(*) n from v7_heartbeat where name like 'hud:%'")).n, 1);
  db.db.exec("UPDATE v7_wallet SET data=json_set(data,'$.settings',json_object('public',0,'hud',0,'risk',1))");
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
    assert.ok(r.reply?.length > 5 && r.reply.length <= 220);
    assert.doesNotMatch(r.reply, /500 XP/);
    if (key === 'эксперимент') assert.match(r.reply, /[+-]?[0-9]+ XP/);
  }
  assert.deepEqual(await cmd('!версия', 0), {});
  assert.equal((await one(db, 'SELECT rev FROM v7_wallet')).rev, 1);
});

test('Owner can document a confirmed uncertain delivery exactly once, with no wallet changes or replay', async () => {
  const DB = fixture(),
    env = { DB, TWITCH_OWNER_ID: '9' };
  DB.db.exec(
    "INSERT INTO v7_outbox(id,pid,kind,cost,status) VALUES('paid',1,'alarm',2,'uncertain'),('free',NULL,'alarm',0,'uncertain')",
  );
  const request = {
    op: 'confirmDelivery',
    id: 'paid',
    confirm: 'paid',
    evidence: 'Observed from start until end',
  };
  const act = (body = request, actor = '9') => control(env, actor, body, 1797010000);
  await assert.rejects(act(request, '1'), /ROLE/);
  await assert.rejects(act({ ...request, confirm: null }));
  await assert.rejects(act({ ...request, evidence: '' }));
  await assert.rejects(act({ ...request, id: 'free', confirm: 'free' }), /STATE/);
  await act();
  await assert.rejects(act(), /STATE/);
  await assert.rejects(act({ op: 'refund', id: 'paid' }), /STATE/);
  assert.equal(
    (await one(DB, "SELECT status FROM v7_outbox WHERE id='paid'")).status,
    'owner_confirmed',
  );
  assert.equal(
    (await one(DB, "SELECT count(*) n FROM v7_audit WHERE action='confirmDelivery'")).n,
    1,
  );
  assert.equal((await one(DB, 'SELECT rev FROM v7_wallet')).rev, 0);
});

test('Public snapshot honors TTL, excludes private heartbeat data, updates completed events', async () => {
  const { api, site } = await import('../admin/v7.js');
  const DB = fixture(),
    ADMIN_ORIGIN = 'https://lab.test',
    t = 1797010000;
  const read = async (now = t) => {
    const u = new URL('/v7/status', ADMIN_ORIGIN);
    const res = await api(
      new Request(u, { headers: { Origin: site } }),
      { DB, ADMIN_ORIGIN },
      u,
      now,
    );
    assert.equal(res.status, 200);
    const body = await res.text();
    assert(!body.includes('test-private'));
    return JSON.parse(body);
  };
  assert.equal((await read()).twitch.live, null);
  await beat(DB, 'bot', t, 'test-private');
  await beat(DB, 'obs', t, 'test-private');
  await beat(DB, 'twitch', t, JSON.stringify({ verified: true, live: false }));
  DB.db
    .prepare(
      "INSERT INTO v7_events(id,kind,state,start,until,goal,v) VALUES('ev',0,'active',?,?,20,2)",
    )
    .run(t - 10, t + 20);
  DB.db
    .prepare("INSERT INTO v7_outbox(id,kind,status,at) VALUES('test-private','pet','delivered',?)")
    .run(t);
  const first = await read();
  assert.equal(first.effectsAvailable, true);
  assert.equal(first.twitch.live, false);
  assert.deepEqual(first.cooldowns, [{ kind: 'pet', at: t }]);
  assert.equal(first.completed.length, 0);
  const end = await read(t + 45);
  assert.equal(end.effectsAvailable, false);
  assert.equal(end.completed.length, 1);
  assert.equal(end.completed[0].name, end.event.name);
  assert.deepEqual((await read(t + 420)).twitch, {
    verified: false,
    live: null,
  });
});
