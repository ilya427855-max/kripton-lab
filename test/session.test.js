import test from 'node:test';
import assert from 'node:assert/strict';
import { api, site } from '../admin/v7.js';
import { fixture } from './db.js';
import { hash } from '../admin/economy.js';

test('viewer key retains only the verified session, expiry and permissions', async () => {
  const DB = fixture(2),
    env = { DB, ADMIN_ORIGIN: 'https://lab.test', TWITCH_OWNER_ID: '2' };
  const t = 1797010000;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  assert.equal(pair.privateKey.extractable, false);
  const encode = (x) => Buffer.from(x).toString('base64');
  const pub = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
  const url = (path) => new URL('/v7/' + path, env.ADMIN_ORIGIN);
  const run = (path, auth, body, at = t, origin = site) => {
    const u = url(path);
    return api(
      new Request(u, {
        method: body ? 'POST' : 'GET',
        headers: { Origin: origin, Authorization: auth, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
      u,
      at,
    );
  };
  async function proof(path, body, at = t) {
    const stamp = String(at),
      nonce = crypto.randomUUID();
    const msg = JSON.stringify([
      site,
      url(path).href,
      body ? 'POST' : 'GET',
      stamp,
      nonce,
      body || {},
    ]);
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.privateKey,
      new TextEncoder().encode(msg),
    );
    return 'KR36 ' + [pub, stamp, nonce, encode(sig)].join('.');
  }
  const bearer = 'Bearer ' + crypto.randomUUID();
  DB.db
    .prepare("INSERT INTO v7_sessions VALUES(?,'1','viewer1',?,'')")
    .run(await hash(bearer.slice(7)), t + 500);
  assert.equal((await run('device', bearer, { pub }, t, 'https://other.test')).status, 403);
  assert.equal((await run('device', bearer, { pub: 'invalid' })).status, 401);
  assert.equal((await run('device', bearer, { pub })).status, 401);
  const signature = encode(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.privateKey,
      new TextEncoder().encode(JSON.stringify([site, 'device', bearer])),
    ),
  );
  assert.equal((await run('device', bearer, { pub, signature })).status, 200);
  assert.equal((await run('me', bearer)).status, 401);
  const signed = await proof('me');
  const viewer = await (await run('me', signed)).json();
  assert.equal(viewer.login, 'viewer1');
  assert.equal(viewer.role, null);
  assert.equal((await run('me', signed)).status, 409);
  assert.equal((await run('me', await proof('me', null, t - 200))).status, 409);
  assert.equal((await run('me', await proof('me', null, t + 500), null, t + 500)).status, 401);
  assert.equal((await run('me', await proof('history'))).status, 401);
  assert.equal(
    (await run('admin', await proof('admin', { op: 'report' }), { op: 'report' })).status,
    403,
  );
  assert.equal((await run('logout', await proof('logout', {}), { uid: '2' })).status, 401);
  assert.equal((await run('logout', await proof('logout', {}), {})).status, 200);
  assert.equal((await run('me', await proof('me'))).status, 401);
  assert.equal(DB.db.prepare('select sum(rev) n from v7_wallet').get().n, 0);
});
