import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { ranking, viewer, inbox } from '../admin/portal.js';
import { apply, config, hash } from '../admin/economy.js';
import { register, api, site } from '../admin/v7.js';
const t = 1797010000;
test('ranking across pages, metric scopes, ties and private rank', async () => {
  const db = fixture(15),
    c = await config(db);
  db.db.exec(
    "UPDATE v7_wallet SET life=1000-pid,data=json_set(data,'$.settings.achievements',1,'$.settings.balance',1,'$.settings.collection',1); UPDATE v7_wallet SET life=999 WHERE pid=2",
  );
  const top = (s = '') => ranking(db, c, new URL('https://example.org/?' + s), t, '15');
  assert.equal((await top()).mine.place, 15);
  assert.deepEqual(
    (await top()).items.slice(0, 3).map((x) => x.place),
    [1, 1, 3],
  );
  assert.equal((await top('page=2')).items.length, 5);
  for (const key of ['xp', 'kr', 'rep', 'achievements', 'collection']) await top('metric=' + key);
  assert.equal((await top('period=week')).total, 15);
  await apply(db, '1', crypto.randomUUID(), 'chat', null, t);
  assert.equal((await top('period=week')).total, 15);
  assert((await viewer(db, 'viewer1')).inventory);
  await apply(db, '1', crypto.randomUUID(), 'privacy', false, t);
  assert.deepEqual(await viewer(db, 'viewer1'), {});
  assert.equal(
    (await top('q=viewer1')).items.some((x) => x.login === 'viewer1'),
    false,
  );
  await assert.rejects(top('metric=uid'));
});
test('versioned craft, concurrent last materials, notification read, pause and ownership', async () => {
  const db = fixture(2),
    c = await config(db),
    r = c.recipes[0],
    arg = { item: r.item, version: c.v },
    id = crypto.randomUUID();
  db.db.exec(
    "UPDATE v7_wallet SET data=json_set(data,'$.materials'," +
      r.materials +
      ',\'$.week\',json(\'{"key":"2026-12-07","craft":1,"quests":[7]}\'))',
  );
  const act = (kind, arg, uid = '1', key = crypto.randomUUID()) =>
    apply(db, uid, key, kind, arg, t);
  await assert.rejects(act('craft', { ...arg, version: 0 }), /STALE/);
  const a = await Promise.allSettled([act('craft', arg, '1', id), act('craft', arg)]);
  assert.equal(a.filter((x) => x.status === 'fulfilled').length, 1);
  assert.deepEqual(await act('craft', arg, '1', id), a[0].value);
  const wear = { slot: 'ornament', value: r.item };
  await assert.rejects(act('wear', wear, '2'), /LOCKED/);
  await act('wear', wear);
  await act('wear', { ...wear, value: null });
  const list = await inbox(db, 1);
  assert(list.items.some((x) => x.type === 'craft' && !x.read));
  await inbox(db, 1, { ids: list.items.map((x) => x.id) });
  assert((await inbox(db, 1)).items.every((x) => x.read));
  assert.equal((await inbox(db, 2)).items.length, 0);
  await act('pause', true);
  await assert.rejects(act('experiment', null), /OPT_IN/);
  await act('pause', false);
  await act('experiment', null);
});
test('new registration defaults and private read-only receipt lookup', async () => {
  const DB = fixture(),
    env = { DB, ADMIN_ORIGIN: 'https://example.org', V7_CUTOVER: 'approved' };
  await register(env, '2', 'viewer2', true);
  assert.equal((await viewer(DB, 'viewer2')).xp, 0);
  const id = crypto.randomUUID();
  await apply(DB, '1', 'web:1:' + id, 'pet', null, t);
  for (const uid of ['1', '2']) {
    DB.db
      .prepare("insert into v7_sessions values(?,?,?,?,'')")
      .run(await hash(uid), uid, 'viewer' + uid, t + 1000);
    const u = new URL(env.ADMIN_ORIGIN + '/v7/receipt?id=' + id);
    const result = await api(
      new Request(u, { headers: { Origin: site, Authorization: 'Bearer ' + uid } }),
      env,
      u,
      t,
    );
    assert.equal(result.status, 200);
    assert.equal(!!(await result.json()).receipt, uid === '1');
  }
});
