import { one, sql, rows } from './economy.js';
import { helix } from './helix.js';

const interval = 6 * 3600;
export function avatarURL(value) {
  if (
    typeof value !== 'string' ||
    value.length > 1024 ||
    !value.startsWith('https://static-cdn.jtvnw.net/')
  )
    return null;
  try {
    const url = new URL(value);
    return url.origin === 'https://static-cdn.jtvnw.net' &&
      url.pathname.length > 1 &&
      !url.search &&
      !url.hash
      ? url.href
      : null;
  } catch {
    return null;
  }
}
// A previously known image does not need a second network request during login.
export async function signInAvatar(env, uid, access) {
  const db = env.DB;
  try {
    const old = await one(
      db,
      'SELECT a.avatar FROM kr36_v4_profiles p JOIN kr36_portal a ON a.pid=p.profile_id WHERE p.twitch_id=?',
      uid,
    );
    const prior = avatarURL(old?.avatar);
    if (prior) return prior;
    const profile = await fetch('https://api.twitch.tv/helix/users', {
      headers: { Authorization: 'Bearer ' + access, 'Client-ID': env.TWITCH_CLIENT_ID },
      redirect: 'manual',
      signal: AbortSignal.timeout(3500),
    });
    const person = profile.ok ? (await profile.json()).data?.[0] : null;
    const url = person?.id === uid && avatarURL(person.profile_image_url);
    if (!url) return '';
    await sql(
      db,
      `INSERT INTO kr36_portal(pid,avatar) SELECT profile_id,? FROM kr36_v4_profiles WHERE twitch_id=?
        ON CONFLICT(pid) DO UPDATE SET avatar=excluded.avatar WHERE kr36_portal.avatar IS NULL OR kr36_portal.avatar=''`,
      url,
      uid,
    ).run();
    return url;
  } catch {
    return '';
  }
}
// One bounded batch per existing 5-minute tick. D1 owns the cursor across isolates.
// A new pass cannot start until six hours after the previous pass finished.
export async function refreshAvatars(env, t) {
  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) return;
  const db = env.DB;
  const claim = await one(
    db,
    `INSERT INTO v7_heartbeat VALUES('avatar-sync',?,'{"cursor":0,"next":0}')
    ON CONFLICT(name) DO UPDATE SET at=excluded.at
    WHERE at<=? AND json_extract(detail,'$.next')<=? RETURNING detail`,
    t,
    t - 240,
    t,
  );
  if (!claim) return;
  let { cursor } = JSON.parse(claim.detail);
  const done = (next) =>
    sql(
      db,
      "UPDATE v7_heartbeat SET detail=? WHERE name='avatar-sync' AND at=?",
      JSON.stringify({ next, cursor }),
      t,
    );
  const input = await rows(
    db,
    `SELECT w.pid,p.twitch_id uid FROM kr36_players w JOIN kr36_v4_profiles p ON p.profile_id=w.pid
    WHERE w.pid>? AND w.banned=0 AND json_extract(w.data,'$.settings.public')=1 AND p.twitch_id IS NOT NULL
    ORDER BY w.pid LIMIT 101`,
    cursor,
  );
  const page = input.slice(0, 100);
  const ids = new Map(
    page.filter((x) => /^[1-9][0-9]{0,24}$/.test(x.uid)).map((x) => [x.uid, x.pid]),
  );
  let result = [];
  if (ids.size) {
    try {
      result = await helix(
        env,
        t,
        'users',
        [...ids.keys()].map((id) => ['id', id]),
      );
    } catch {
      await done(t + 1800).run();
      return;
    }
  }
  const updated = [];
  for (const user of result) {
    const pid = ids.get(user?.id),
      url = avatarURL(user?.profile_image_url);
    if (pid && url) {
      updated.push([pid, user.id, url]);
      ids.delete(user.id);
    }
  }
  const batch = [];
  if (updated.length) {
    // Recheck privacy, binding and lease when writing. Never replace inbox or migration metadata.
    batch.push(
      sql(
        db,
        `INSERT INTO kr36_portal(pid,avatar)
      SELECT w.pid,json_extract(x.value,'$[2]') FROM json_each(?) x
      JOIN kr36_players w ON w.pid=json_extract(x.value,'$[0]')
      JOIN kr36_v4_profiles p ON p.profile_id=w.pid AND p.twitch_id=json_extract(x.value,'$[1]')
      WHERE w.banned=0 AND json_extract(w.data,'$.settings.public')=1
        AND EXISTS(SELECT 1 FROM v7_heartbeat WHERE name='avatar-sync' AND at=?)
      ON CONFLICT(pid) DO UPDATE SET avatar=excluded.avatar WHERE kr36_portal.avatar IS NOT excluded.avatar`,
        JSON.stringify(updated),
        t,
      ),
    );
  }
  cursor = input.length > 100 ? page[page.length - 1].pid : 0;
  batch.push(done(t + (cursor ? 300 : interval)));
  await db.batch(batch);
  return updated.length;
}
