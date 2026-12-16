import { sql, one } from './economy.js';
import { helix } from './helix.js';
export async function refreshChannel(env, t) {
  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET || !env.TWITCH_OWNER_ID) return;
  try {
    const [users, streams] = await Promise.all([
      helix(env, t, 'users', { id: env.TWITCH_OWNER_ID }),
      helix(env, t, 'streams', { user_id: env.TWITCH_OWNER_ID }),
    ]);
    const channel = users[0];
    const verified = channel?.id === env.TWITCH_OWNER_ID && channel.login === 'kriptonilya36';
    const live =
      verified && streams.some((x) => x.user_id === env.TWITCH_OWNER_ID && x.type === 'live');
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
  try {
    const [row] = await helix(env, t, 'users', { id: uid });
    return row?.id === uid && /^[a-z0-9_]{3,25}$/.test(row.login) ? row.login : null;
  } catch {
    return null;
  }
}
