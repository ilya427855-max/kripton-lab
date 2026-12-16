import { check } from './catalog.js';
import { sql } from './economy.js';
import { helix } from './helix.js';

export const rememberSeconds = 30 * 86400;
export const devicePrefix = 'device:month:';
const checking = new WeakMap();

async function getGrant(env, uid, t) {
  const db = env.DB;
  // User access and refresh tokens from sign-in are never retained.
  // Check continued authorization with an application credential.
  let records;
  try {
    records = await helix(env, t, 'authorization/users', [['user_id', uid]]);
  } catch {
    check(false, 'UNAVAILABLE', 503);
  }
  const entry = records.find((x) => x?.user_id === uid);
  if (records.length && typeof entry?.has_authorized !== 'boolean')
    check(false, 'UNAVAILABLE', 503);
  const name = 'grant:' + uid;
  if (!entry?.has_authorized) {
    await db.batch([
      sql(
        db,
        "DELETE FROM v7_sessions WHERE uid=? AND token LIKE 'device:%' AND expires<=?",
        uid,
        t + rememberSeconds,
      ),
      sql(db, 'DELETE FROM v7_heartbeat WHERE name=?', name),
    ]);
    check(false, 'AUTH', 401);
  }
  await sql(
    db,
    "INSERT INTO v7_heartbeat VALUES(?,?,'') ON CONFLICT(name) DO UPDATE SET at=excluded.at WHERE at<excluded.at",
    name,
    t,
  ).run();
}
// Recheck on the first authenticated request each hour, including after the browser was closed.
export async function verifyGrant(env, user, t) {
  if (user.checkedAt > t - 3600 && user.checkedAt <= t) return;
  let current = checking.get(env.DB);
  if (!current) {
    current = new Map();
    checking.set(env.DB, current);
  }
  if (current.has(user.uid)) return current.get(user.uid);
  const work = getGrant(env, user.uid, t);
  current.set(user.uid, work);
  try {
    await work;
  } finally {
    current.delete(user.uid);
  }
}
