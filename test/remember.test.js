import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { device, localGrant } from './grant-fixture.js';
const t = 1797010000,
  month = 30 * 86400;
function setup(c) {
  const DB = fixture(2);
  const g = localGrant(DB, 'https://lab.test');
  c.mock.method(globalThis, 'fetch', g.fetch);
  c.after(() => DB.db.close());
  return g;
}
test('30 days on device, one hour on privileged actions, signed policy and fixed expiry', async (c) => {
  const g = setup(c),
    call = await device(g, '1', t);
  const me = async (offset) => (await call('me', t + offset)).json();
  const first = await me(0);
  assert.equal(first.rememberUntil, t + month);
  assert.equal(first.role, 'owner');
  assert.equal((await me(3599)).role, 'owner');
  assert.equal(g.requests, 0);
  const replies = await Promise.all(Array.from({ length: 8 }, () => me(3600)));
  for (const item of replies) {
    assert.equal(item.role, null);
    assert.equal(item.login, 'viewer1');
    assert.equal(item.renewOwner, true);
  }
  assert.equal(g.requests, 1);
  assert.equal((await call('admin', t + 3610, { op: 'status' })).status, 403);
  assert.equal((await me(7199)).rememberUntil, t + month);
  assert.equal(g.requests, 1);
  const last = await me(month - 1);
  assert.equal(last.login, 'viewer1');
  assert.equal(last.rememberUntil, t + month);
  assert.equal((await call('me', t + month)).status, 401);
  assert.equal(g.requests, 2);
});
test('service interruption preserves key while explicit Twitch revocation ends linked sessions only', async (c) => {
  const g = setup(c),
    a = await device(g, '2', t),
    b = await device(g, '2', t),
    owner = await device(g, '1', t);
  g.down = true;
  assert.equal((await a('me', t + 3600)).status, 503);
  assert.equal(g.env.DB.db.prepare('SELECT count(*) n FROM v7_sessions').get().n, 3);
  g.down = false;
  assert.equal((await a('me', t + 3630)).status, 200);
  assert.equal((await b('me', t + 3630)).status, 200);
  g.allowed = false;
  assert.equal((await b('reactor/history', t + 7500)).status, 401);
  assert.equal((await a('me', t + 7501)).status, 401);
  g.allowed = true;
  assert.equal((await owner('me', t + 7501)).status, 200);
  g.down = true;
  assert.equal((await owner('logout', t + 18000, {})).status, 200);
  assert.equal(g.env.DB.db.prepare('SELECT count(*) n FROM v7_sessions').get().n, 0);
  assert.equal(g.env.DB.db.prepare('SELECT * FROM v7_drift').get(), undefined);
});
