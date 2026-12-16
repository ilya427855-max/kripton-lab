import assert from 'node:assert/strict';
import { api, site } from '../admin/v7.js';
import { hash } from '../admin/economy.js';

export function localGrant(DB, origin) {
  const env = {
    DB,
    ADMIN_ORIGIN: origin,
    TWITCH_OWNER_ID: '1',
    TWITCH_CLIENT_ID: crypto.randomUUID(),
    TWITCH_CLIENT_SECRET: crypto.randomUUID(),
  };
  const state = { env, allowed: true, down: false, requests: 0 };
  const fetch = async (url, opts) => {
    const u = new URL(url);
    if (u.origin === 'https://id.twitch.tv' && u.pathname === '/oauth2/token')
      return Response.json({ access_token: crypto.randomUUID(), expires_in: 7100 });
    if (
      u.origin === 'https://api.twitch.tv' &&
      u.pathname === '/helix/authorization/users' &&
      opts.headers['Client-Id'] === env.TWITCH_CLIENT_ID
    ) {
      state.requests++;
      if (state.down) return new Response('', { status: 503 });
      return Response.json({
        data: u.searchParams
          .getAll('user_id')
          .map((user_id) => ({ user_id, has_authorized: state.allowed, scopes: [] })),
      });
    }
    throw Error('unexpected network operation');
  };
  async function issue(uid, at) {
    const ticket =
      crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
    DB.db
      .prepare("INSERT INTO v7_sessions VALUES(?,?,?,?,'')")
      .run(await hash('ticket:' + ticket), uid, 'viewer' + uid, at + 45);
    const target = new URL('/v7/session', origin);
    const request = new Request(target, {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: '__Host-kr36_ticket=' + ticket,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    const response = await api(request.clone(), env, target, at);
    assert.equal(response.status, 200);
    assert.equal((await api(request, env, target, at)).status, 401);
    return (await response.json()).token;
  }
  return Object.assign(state, { fetch, issue });
}

export async function device(g, uid, t) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const encode = (x) => Buffer.from(x).toString('base64');
  const pub = encode(await crypto.subtle.exportKey('raw', pair.publicKey));
  const sign = async (x) =>
    encode(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        pair.privateKey,
        new TextEncoder().encode(JSON.stringify(x)),
      ),
    );
  async function request(path, at, body, auth) {
    const url = new URL('/v7/' + path, g.env.ADMIN_ORIGIN),
      method = body ? 'POST' : 'GET',
      stamp = String(at),
      nonce = crypto.randomUUID();
    const proof =
      auth ||
      'KR36 ' +
        [pub, stamp, nonce, await sign([site, url.href, method, stamp, nonce, body || {}])].join(
          '.',
        );
    return api(
      new Request(url, {
        method,
        headers: { Origin: site, Authorization: proof, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      }),
      g.env,
      url,
      at,
    );
  }
  const bearer = 'Bearer ' + (await g.issue(uid, t));
  const input = [site, 'device', bearer];
  const wrong = { pub, remember: '30d', signature: await sign(input) };
  assert.equal((await request('device', t, wrong, bearer)).status, 401);
  const valid = { ...wrong, signature: await sign([...input, '30d']) };
  assert.equal((await request('device', t, valid, bearer)).status, 200);
  assert.equal((await request('device', t, valid, bearer)).status, 401);
  assert.equal((await request('me', t, null, bearer)).status, 401);
  return request;
}
