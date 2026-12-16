import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refreshAvatars, signInAvatar, avatarURL } from '../admin/avatars.js';
import { fixture } from './db.js';
import { ranking, viewer } from '../admin/portal.js';
import { config } from '../admin/economy.js';
import { scheduled } from '../admin/v7.js';

const cdn = 'https://static-cdn.jtvnw.net/';
const t = 1797000000;
function isolated(test, n = 1) {
  const DB = fixture(n);
  const env = {
    DB,
    TWITCH_OWNER_ID: '1',
    TWITCH_CLIENT_ID: crypto.randomUUID(),
    TWITCH_CLIENT_SECRET: crypto.randomUUID(),
  };
  const pages = [];
  const state = {
    env,
    db: DB.db,
    pages,
    reply: (ids) =>
      Response.json({
        data: ids.reverse().map((id) => ({ id, profile_image_url: cdn + 'p-' + id + '.png' })),
      }),
    picture: (id) => DB.db.prepare('SELECT avatar FROM kr36_portal WHERE pid=?').get(id)?.avatar,
  };
  test.mock.method(globalThis, 'fetch', async (url, options) => {
    const u = new URL(url);
    if (u.origin === 'https://id.twitch.tv')
      return Response.json({ access_token: crypto.randomUUID(), expires_in: 7000 });
    assert.equal(u.origin, 'https://api.twitch.tv');
    assert.equal(options.headers['Client-Id'], env.TWITCH_CLIENT_ID);
    if (u.pathname === '/helix/streams') return Response.json({ data: [] });
    assert.equal(u.pathname, '/helix/users');
    const ids = u.searchParams.getAll('id');
    pages.push([...ids]);
    return state.reply(ids);
  });
  test.after(() => DB.db.close());
  return state;
}
test('six-hour avatar batches are cursor-based, private, idempotent, order-independent and data neutral', async (context) => {
  const f = isolated(context, 107);
  const { env, db, pages, picture } = f;
  db.exec(`UPDATE v7_wallet SET banned=1 WHERE pid=101;
  UPDATE v7_wallet SET data=json_set(data,'$.settings.public',0) WHERE pid=102;
  INSERT INTO kr36_portal(pid,avatar,seen,inherited) VALUES(1,'https://static-cdn.jtvnw.net/old.png','[4,8]',1);`);
  const wallet = () => db.prepare('SELECT * FROM v7_wallet ORDER BY pid').all();
  const before = wallet();
  await Promise.all(Array.from({ length: 12 }, () => refreshAvatars(env, t)));
  assert.equal(pages.length, 1);
  assert.equal(pages[0].length, 100);
  assert.deepEqual(
    pages[0],
    Array.from({ length: 100 }, (_, i) => String(i + 1)),
  );
  assert.equal(picture(1), cdn + 'p-1.png');
  assert.equal(picture(100), cdn + 'p-100.png');
  assert.equal(picture(107), undefined);
  assert.equal(db.prepare('SELECT seen FROM kr36_portal WHERE pid=1').get().seen, '[4,8]');
  assert.equal(db.prepare('SELECT inherited FROM kr36_portal WHERE pid=1').get().inherited, 1);
  await refreshAvatars(env, t + 299);
  assert.equal(pages.length, 1);
  await refreshAvatars(env, t + 300);
  assert.deepEqual(pages[1], ['103', '104', '105', '106', '107']);
  for (const pid of [101, 102]) assert(!picture(pid));
  for (let i = 1; i < 72; i++) await refreshAvatars(env, t + 300 + i * 300);
  assert.equal(pages.length, 2);
  assert.equal(await signInAvatar(env, '1', 'unused'), picture(1));
  assert.equal(pages.length, 2);
  assert.equal((await viewer(env.DB, 'viewer1')).avatar, picture(1));
  assert.deepEqual(await viewer(env.DB, 'viewer102'), {});
  const top = await ranking(env.DB, await config(env.DB), new URL('https://lab.test/'), t);
  assert.equal(top.total, 105);
  assert(top.items.every((x) => x.avatar === cdn + 'p-' + x.login.slice(6) + '.png'));
  f.reply = (ids) =>
    Response.json({
      data: ids.map((id) => ({ id, profile_image_url: cdn + 'fresh-' + id + '.jpg' })),
    });
  await refreshAvatars(env, t + 21900);
  assert.equal(picture(1), cdn + 'fresh-1.jpg');
  assert.equal(pages.length, 3);
  assert.deepEqual(wallet(), before);
  assert.equal(db.prepare('SELECT * FROM v7_drift').get(), undefined);
});
test('mismatched replies, bad images, Twitch outage, racing privacy change and scheduler cleanup', async (context) => {
  const f = isolated(context, 4),
    { db, env, pages, picture } = f;
  for (const value of [
    undefined,
    {},
    'javascript:0',
    cdn + 'x?secret',
    'https://static-cdn.jtvnw.net.evil.example/a.png',
    cdn + 'x'.repeat(1025),
  ])
    assert.equal(avatarURL(value), null);
  await refreshAvatars(env, t);
  f.reply = () => new Response('busy', { status: 429 });
  await refreshAvatars(env, t + 21600);
  await refreshAvatars(env, t + 21900);
  assert.equal(pages.length, 2);
  f.reply = () => {
    db.exec("UPDATE v7_wallet SET data=json_set(data,'$.settings.public',0) WHERE pid=4");
    return Response.json({
      data: [
        { id: '1', profile_image_url: cdn + 'new.jpg' },
        { id: '88', profile_image_url: cdn + 'wrong.jpg' },
        { id: '2', profile_image_url: 'https://other.example/b.png' },
        { id: '4', profile_image_url: cdn + 'private.jpg' },
      ],
    });
  };
  await refreshAvatars(env, t + 23400);
  assert.deepEqual([1, 2, 3, 4].map(picture), [
    cdn + 'new.jpg',
    cdn + 'p-2.png',
    cdn + 'p-3.png',
    cdn + 'p-4.png',
  ]);
  assert.deepEqual(await viewer(env.DB, 'viewer4'), {});
  await scheduled({ scheduledTime: (t + 24000) * 1000 }, env);
  assert(db.prepare("SELECT 1 FROM v7_heartbeat WHERE name='avatar-sync'").get());
  assert.equal(pages.length, 4); // one existing channel status call
  assert.deepEqual(pages[3], ['1']);
});
test('first login remains usable if the profile image service fails or returns a different identity', async (context) => {
  const f = isolated(context);
  f.reply = () => {
    throw Error('unavailable');
  };
  assert.equal(await signInAvatar(f.env, '1', 'test'), '');
  f.reply = () => Response.json({ data: [{ id: '999', profile_image_url: cdn + 'wrong.png' }] });
  assert.equal(await signInAvatar(f.env, '1', 'test'), '');
  assert(!f.picture(1));
});
