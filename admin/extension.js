import { check } from './catalog.js';
export const panelOrigin = 'https://rgt67y6vcibk4g2ggg1qx5nlk3hdu6.ext-twitch.tv';
const bytes = (s) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (x) => x.charCodeAt(0));
export async function extensionUser(env, auth, t) {
  check(env.TWITCH_EXTENSION_SECRET, 'EXTENSION_OFFLINE', 503);
  try {
    if (
      !/^Extension [a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]{43}$/.test(auth) ||
      auth.length > 4096
    )
      throw Error();
    const [h, p, s] = auth.slice(10).split('.'),
      json = (v) => JSON.parse(new TextDecoder().decode(bytes(v))),
      head = json(h);
    if (head.alg !== 'HS256' || (head.typ && head.typ !== 'JWT') || head.crit) throw Error();
    const signature = bytes(s);
    if (
      btoa(String.fromCharCode(...signature))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '') !== s
    )
      throw Error();
    let ok = false;
    for (const secret of [env.TWITCH_EXTENSION_SECRET, env.TWITCH_EXTENSION_PREVIOUS].filter(
      Boolean,
    )) {
      const key = await crypto.subtle.importKey(
        'raw',
        bytes(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['verify'],
      );
      if (
        await crypto.subtle.verify('HMAC', key, signature, new TextEncoder().encode(h + '.' + p))
      ) {
        ok = true;
        break;
      }
    }
    if (!ok) throw Error();
    const x = json(p);
    if (
      !Number.isSafeInteger(x.exp) ||
      x.exp <= t ||
      (x.nbf != null && (!Number.isSafeInteger(x.nbf) || x.nbf > t)) ||
      !['broadcaster', 'moderator', 'viewer'].includes(x.role) ||
      typeof x.user_id !== 'string' ||
      !/^[1-9]\d{0,19}$/.test(x.user_id) ||
      !/^U[a-zA-Z0-9_-]+$/.test(x.opaque_user_id) ||
      !env.TWITCH_OWNER_ID ||
      x.channel_id !== env.TWITCH_OWNER_ID ||
      (x.role === 'broadcaster' && x.user_id !== x.channel_id)
    )
      throw Error();
    return x.user_id;
  } catch {
    check(false, 'AUTH', 401);
  }
}
