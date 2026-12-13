import { sql, one } from './economy.js';
let token,
  until = 0;
export async function refreshChannel(env, t) {
  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET || !env.TWITCH_OWNER_ID) return;
  try {
    if (!token || t >= until) {
      const resp = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.TWITCH_CLIENT_ID,
          client_secret: env.TWITCH_CLIENT_SECRET,
          grant_type: 'client_credentials',
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!resp.ok) return;
      const data = await resp.json();
      token = data.access_token;
      until = t + data.expires_in - 600;
    }
    const options = {
      headers: { Authorization: 'Bearer ' + token, 'Client-Id': env.TWITCH_CLIENT_ID },
      signal: AbortSignal.timeout(4000),
    };
    const [users, streams] = await Promise.all(
      ['users?id=', 'streams?user_id='].map((path) =>
        fetch('https://api.twitch.tv/helix/' + path + encodeURIComponent(env.TWITCH_OWNER_ID), {
          ...options,
          signal: AbortSignal.timeout(5000),
        }),
      ),
    );
    if (!users.ok || !streams.ok) {
      if (users.status === 401 || streams.status === 401) token = null;
      return;
    }
    const channel = (await users.json()).data[0];
    const verified = channel?.id === env.TWITCH_OWNER_ID && channel.login === 'kriptonilya36';
    const live =
      verified &&
      (await streams.json()).data.some(
        (x) => x.user_id === env.TWITCH_OWNER_ID && x.type === 'live',
      );
    await sql(
      env.DB,
      "INSERT OR REPLACE INTO v7_heartbeat VALUES('twitch',?,?)",
      t,
      JSON.stringify({ verified, live }),
    ).run();
  } catch {
    /* A stale sample must expire even if Twitch is unavailable. */
  }
}
export async function channel(db, t) {
  const record = await one(
    db,
    "SELECT detail FROM v7_heartbeat WHERE name='twitch' AND at>?",
    t - 420,
  );
  return record ? JSON.parse(record.detail) : { verified: false, live: null };
}

export async function helixLogin(env, uid, t) {
  if (!token || t >= until) await refreshChannel(env, t);
  if (!token || t >= until) return null;
  const r = await fetch('https://api.twitch.tv/helix/users?id=' + encodeURIComponent(uid), {
    headers: { Authorization: 'Bearer ' + token, 'Client-Id': env.TWITCH_CLIENT_ID },
    signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) return null;
  const row = (await r.json()).data[0];
  return row?.id === uid && /^[a-z0-9_]{3,25}$/.test(row.login) ? row.login : null;
}
