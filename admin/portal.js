import { check, level, dateKeys } from './catalog.js';
import { one, rows, sql } from './economy.js';
const avatar = (url) => (url?.startsWith('https://static-cdn.jtvnw.net/') ? url : null);
const scores = {
  life: ['level', 'w.life'],
  xp: ['balance', 'w.xp'],
  kr: ['balance', 'w.kr'],
  rep: ['public', 'w.rep'],
  achievements: [
    'achievements',
    "(SELECT count(*) FROM (SELECT value FROM json_each(w.data,'$.legacy') UNION SELECT value FROM json_each(w.data,'$.grants')))",
  ],
  collection: [
    'collection',
    "(SELECT count(*) FROM json_each(w.data,'$.inventory') WHERE value>0)",
  ],
};
export async function ranking(db, c, u, t, uid = '') {
  const get = (k) => u.searchParams.get(k),
    metric = get('metric') || 'life',
    period = get('period'),
    week = !!period,
    q = (get('q') || '').toLowerCase(),
    page = Number(get('page') || 1);
  check(c.flags.leaderboards, 'DISABLED', 403);
  check(
    Object.hasOwn(scores, metric) &&
      Number.isSafeInteger(page) &&
      page >= 1 &&
      page <= 100000 &&
      /^[a-z0-9_]{0,25}$/.test(q) &&
      (!get('period') || (['month', 'season', 'week'].includes(period) && metric === 'life')),
  );
  const [scope, score] = scores[metric],
    monday =
      Date.parse(dateKeys(t, c.timezone)[1] + 'T00:00:00Z') / 1000 -
      (c.timezone === 'UTC' ? 0 : 10800);
  const local = new Date((t + (c.timezone === 'UTC' ? 0 : 10800)) * 1000),
    month = local.getUTCMonth(),
    year = local.getUTCFullYear(),
    span = period === 'season' ? 3 : 1,
    base = month - (month % span),
    first = (n) => Date.UTC(year, n, 1) / 1000 - (c.timezone === 'UTC' ? 0 : 10800),
    start = period === 'week' ? monday : first(base),
    end = period === 'week' ? start + 604800 : first(base + span);
  const row = await one(
    db,
    `
 WITH players AS (
 SELECT p.twitch_login login,p.twitch_id=? mine,
 json_extract(w.data,'$.settings.public')=1 AND json_extract(w.data,'$.settings.${scope}')=1 visible,
 a.avatar, ${week ? 'coalesce(act.score,0)' : score} score
 FROM kr36_players w JOIN kr36_v4_profiles p ON p.profile_id=w.pid LEFT JOIN kr36_portal a ON a.pid=w.pid
 ${week ? "LEFT JOIN (SELECT pid,sum(dl) score FROM v7_ledger WHERE at>=? AND at<? AND kind IN ('chat','pet','sample','contribute') GROUP BY pid) act ON act.pid=w.pid" : ''}
 WHERE w.banned=0 AND p.twitch_id IS NOT NULL AND p.twitch_login IS NOT NULL),
 board AS (SELECT *,rank() OVER(ORDER BY score DESC) place FROM players WHERE visible),
 matches AS (SELECT * FROM board WHERE instr(lower(login),?)>0),
 own AS (SELECT * FROM players WHERE mine)
 SELECT (SELECT count(*) FROM matches) total,
 (SELECT score FROM own) score, (SELECT visible FROM own) visible,
 (SELECT 1+count(*) FROM board WHERE score>(SELECT score FROM own)) place,
 (SELECT json_group_array(json_object('login',login,'avatar',avatar,'place',place,'score',score))
 FROM (SELECT * FROM matches ORDER BY score DESC,login LIMIT 10 OFFSET ?)) items`,
    uid,
    ...(week ? [start, end] : []),
    q,
    (page - 1) * 10,
  );
  return {
    total: row.total,
    until: week ? end : null,
    items: JSON.parse(row.items).map((x) => ({
      ...x,
      avatar: avatar(x.avatar),
    })),
    mine:
      uid && row.score != null
        ? {
            place: row.place,
            score: row.score,
            listed: !!row.visible,
          }
        : null,
  };
}
export async function viewer(db, login) {
  check(/^[a-z0-9_]{3,25}$/.test(login || ''));
  const w = await one(
    db,
    `SELECT w.life,w.xp,w.kr,w.data,w.rep,a.avatar FROM kr36_players w
 JOIN kr36_v4_profiles p ON p.profile_id=w.pid LEFT JOIN kr36_portal a ON a.pid=w.pid
 WHERE p.twitch_login=? AND p.twitch_id IS NOT NULL AND w.banned=0 AND json_extract(w.data,'$.settings.public')=1`,
    login,
  );
  if (!w) return {};
  const d = JSON.parse(w.data),
    s = d.settings;
  return {
    login,
    avatar: avatar(w.avatar),
    rep: w.rep,
    ...(s.collection ? { appearance: d.look || {}, favorites: d.favorites || [] } : {}),
    title: d.title,
    badge: d.badge,
    ...(s.achievements ? { pins: d.pins || [] } : {}),
    ...(s.level ? { level: level(w.life), life: w.life } : {}),
    ...(s.balance ? { xp: w.xp, kr: w.kr } : {}),
    ...(s.achievements ? { awards: [...new Set([...(d.grants || []), ...(d.legacy || [])])] } : {}),
    ...(s.collection ? { inventory: d.inventory || {}, ornament: d.ornament } : {}),
  };
}
export async function inbox(db, pid, read, before = 0) {
  check(Number.isSafeInteger(before) && before >= 0);
  const past = await rows(
    db,
    `SELECT l.rev,l.at,l.receipt,o.status FROM v7_ledger l LEFT JOIN v7_outbox o ON l.id=o.id
 WHERE l.pid=? AND (?=0 OR l.rev<?) AND (l.kind IN ('buy','refund','craft') OR json_extract(l.receipt,'$.item') IS NOT NULL OR json_array_length(l.receipt,'$.news')>0)
 ORDER BY l.rev DESC LIMIT 11`,
    pid,
    before,
    before,
  );
  const next = past.length > 10 ? past[9].rev : null;
  past.splice(10);
  const items = [];
  for (const { rev, at, receipt, status } of past) {
    const r = JSON.parse(receipt);
    const add = (type, value) =>
      items.push({
        id: rev + '-' + items.length + '-' + (status || ''),
        at,
        type,
        value,
      });
    const base = items.length;
    if (status) add('order', { label: r.label, status });
    if (r.kind === 'refund') add('refund', r.dk);
    if (!r.news && r.item != null) add('item', r.item);
    for (const x of r.news || []) add(x.type, x.value);
    for (let i = base; i < items.length; i++)
      items[i].id = rev + '-' + (i - base) + '-' + (status || '');
  }

  const seen = JSON.parse(
    (await one(db, 'SELECT seen FROM kr36_portal WHERE pid=?', pid))?.seen || '[]',
  );
  if (read) {
    check(
      Array.isArray(read.ids) &&
        read.ids.length <= 120 &&
        read.ids.every((x) => typeof x === 'string' && x.length <= 60),
    );
    const ids = items.map((x) => x.id).filter((id) => read.ids.includes(id));
    await sql(
      db,
      `INSERT INTO kr36_portal(pid,seen) VALUES(?,?) ON CONFLICT(pid) DO UPDATE SET seen=(SELECT json_group_array(value) FROM (SELECT value FROM json_each(excluded.seen) UNION SELECT value FROM json_each(kr36_portal.seen) ORDER BY value DESC LIMIT 500))`,
      pid,
      JSON.stringify(ids),
    ).run();
    seen.push(...ids);
  }
  return { before, next, items: items.map((x) => ({ ...x, read: seen.includes(x.id) })) };
}
