import { one, rows, sql, config, wallet, apply, guard, hash } from './economy.js';
import { check, dateKeys, int } from './catalog.js';
import { limit } from './stream.js';
import {
  rules,
  span,
  blocks,
  initial,
  mix,
  replay,
  accuracy,
  phase,
  mastery,
  unlock,
} from '../source/core.js';
export const goal = 360;
const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
const publicPlayer =
  "w.banned=0 AND json_extract(w.data,'$.settings.public')=1 AND json_extract(w.data,'$.settings.stats')=1";
export function calendar(t) {
  const [day, week] = dateKeys(t, 'Europe/Moscow'),
    season = day.slice(0, 7);
  const seed = mix(Number(day.replaceAll('-', '')), rules);
  return {
    day,
    week,
    season,
    seed,
    mod: seed % 7,
    end: Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 1) / 1000 - 10800,
  };
}
function game(s) {
  return {
    id: s.id,
    seq: s.seq,
    seed: s.seed,
    mode: s.mode,
    rules: s.rules,
    mod: s.challenge ? calendar(Math.floor(s.started / 1000)).mod : -1,
    state: JSON.parse(s.state),
  };
}
const recovery = 120000;
const order = 'score DESC,combo DESC,duration,at,id';
function poolFor(where, combined = false, version = rules) {
  const pick = `SELECT pid,score,combo,at,duration,id,mode,json_extract(summary,'$.accuracy') accuracy FROM
 (SELECT *,row_number() OVER(PARTITION BY pid${combined ? ',mode' : ''} ORDER BY ${order}) n FROM rx_runs WHERE status='valid' AND rules=${version} AND ${where}) WHERE n=1`;
  return combined
    ? `SELECT pid,sum(cast(10000.0*score/(score+CASE mode WHEN 0 THEN 6000 WHEN 1 THEN 4500 ELSE 3000 END) AS integer)) score,max(combo) combo,round(avg(accuracy)) accuracy,sum(duration) duration,max(at) at,min(id) id FROM (${pick}) GROUP BY pid`
    : pick;
}
const overall = poolFor("challenge='' AND season=?", true);
export async function board(db, u, cal, pid) {
  const param = (k) => u.searchParams.get(k),
    period = param('period') || 'day',
    mode = Number(param('mode') || 0),
    page = Number(param('page') || 0),
    q = (param('q') || '').toLowerCase();
  check(
    int(mode, 0, 2) &&
      int(page, 0, 9) &&
      /^[a-z0-9_]{0,25}$/.test(q) &&
      ['day', 'week', 'season', 'all', 'daily', 'overall', 'archive', 'legacy'].includes(period),
  );
  if (period === 'archive')
    return {
      archive: await rows(
        db,
        'SELECT difficulty,combo FROM kr36_import_reactor WHERE snapshot_id=(SELECT snapshot_id FROM kr36_v4_state WHERE id=1) ORDER BY difficulty,combo DESC LIMIT 100',
      ),
    };
  const combined = period === 'overall',
    daily = period === 'daily',
    legacy = period === 'legacy',
    season = param('season') || cal.season,
    window =
      combined || daily
        ? param('window') || (combined ? 'season' : 'day')
        : legacy
          ? 'all'
          : period;
  check(/^\d{4}-\d\d$/.test(season) && ['day', 'week', 'season', 'all'].includes(window));
  const args = combined || daily ? [] : [mode];
  const filter = daily ? "challenge<>''" : (combined ? '' : 'mode=? AND ') + "challenge=''";
  if (window !== 'all') args.push(window === 'season' ? season : cal[window]);
  const pool = poolFor(
    filter + (window === 'all' ? '' : ' AND ' + window + '=?'),
    combined,
    legacy ? 2 : rules,
  );
  const row = await one(
    db,
    `WITH pool AS (${pool}), people AS (
 SELECT a.*,CASE WHEN ${publicPlayer} THEN p.twitch_login END login,CASE WHEN ${publicPlayer} THEN pr.avatar END avatar,CASE WHEN ${publicPlayer} THEN json_extract(w.data,'$.title') END title FROM pool a JOIN kr36_players w ON a.pid=w.pid JOIN kr36_v4_profiles p ON p.profile_id=a.pid LEFT JOIN kr36_portal pr ON pr.pid=a.pid WHERE p.twitch_id IS NOT NULL AND w.banned=0),
 ranked AS (SELECT *,row_number() OVER(ORDER BY score DESC,combo DESC,duration,at,id,pid) place FROM people),
 matches AS (SELECT * FROM ranked WHERE place<=100 AND instr(lower(coalesce(login,'')),?)>0)
 SELECT (SELECT count(*) FROM matches) total,(SELECT score FROM people WHERE pid=?) best,(SELECT place FROM ranked WHERE pid=?) place,
 (SELECT json_group_array(json_object('login',login,'title',title,'avatar',avatar,'place',place,'score',score,'combo',combo,'accuracy',accuracy,'at',at)) FROM (SELECT * FROM matches ORDER BY place LIMIT 10 OFFSET ?)) items`,
    ...args,
    q,
    pid,
    pid,
    page * 10,
  );
  return {
    ...row,
    items: JSON.parse(row.items).map((x) => ({
      ...x,
      login: x.login || 'Скрытый игрок',
      avatar: x.avatar?.startsWith('https://static-cdn.jtvnw.net/') ? x.avatar : null,
    })),
  };
}
export function needsReview(s) {
  // Skill alone is never a rejection signal. A review also needs anomalous cadence.
  const count = s.hits + s.misses;
  return (
    count >= 16 &&
    ((s.precise * 3 >= s.hits && s.hits >= 12) || s.longest >= 14) &&
    (s.tight * 2 >= count || s.repeats * 3 >= count * 2 || count * 245 > s.elapsed)
  );
}
export async function reactor(env, uid, source, u, method, b, t, now = Date.now()) {
  const db = env.DB,
    op = u.pathname.slice('/v7/reactor/'.length),
    cal = calendar(t);
  check(
    method === 'GET'
      ? ['state', 'top', 'history'].includes(op)
      : ['start', 'frame', 'skin', 'cancel', 'resume'].includes(op),
    'METHOD',
    405,
  );
  const policy = await one(db, 'SELECT * FROM rx_policy WHERE id=1'),
    c = await config(db),
    w = uid ? await wallet(db, uid) : null,
    pid = w?.pid || -1;
  const playable = !c.safe && !c.frozen && c.mode === 'normal' && !w?.banned;
  const allowed = !!(playable && policy.enabled && c.flags.leaderboards);
  if (op === 'top') {
    check(c.flags.leaderboards, 'DISABLED', 403);
    return board(db, u, cal, pid);
  }
  const data = w ? JSON.parse(w.data) : {},
    profile = data.reactor || {};
  if (op === 'state') {
    const active = w
      ? await one(
          db,
          "SELECT * FROM rx_sessions WHERE pid=? AND status='active' AND rules=? AND expires>=? AND started>=?",
          pid,
          rules,
          now - recovery,
          Date.parse(cal.day + 'T00:00:00+03:00'),
        )
      : null;
    const prizes = w
      ? await rows(
          db,
          'SELECT name,period FROM rx_prizes WHERE pid=? ORDER BY at DESC LIMIT 36',
          pid,
        )
      : [];
    const energy = await one(
      db,
      "SELECT coalesce(sum(energy),0) total,count(DISTINCT pid) people,coalesce(sum(CASE WHEN pid=? THEN energy ELSE 0 END),0) mine FROM rx_runs WHERE week=? AND status='valid' AND energy>0",
      pid,
      cal.week,
    );
    return {
      rules,
      ...cal,
      now: t,
      allowed: allowed && !w?.banned,
      linked: !!w,
      modes: policy.modes,
      cosmetic: policy.cosmetic,
      rewards: policy.rewards,
      profile: {
        ...profile,
        best: w
          ? (
              await one(
                db,
                "SELECT max(score) best FROM rx_runs WHERE pid=? AND status='valid' AND rules=?",
                pid,
                rules,
              )
            ).best
          : 0,
      },
      badges: [...new Set([...(data.grants || []), ...prizes.map((p) => p.name)])],
      prizes,
      playable,
      active: active ? game(active) : null,
      seasons: (
        await rows(
          db,
          "SELECT DISTINCT season FROM rx_runs WHERE status='valid' AND rules=? ORDER BY season DESC LIMIT 24",
          rules,
        )
      ).map((x) => x.season),
      energy: policy.collective
        ? {
            ...energy,
            goal,
            leaders: c.flags.leaderboards
              ? await rows(
                  db,
                  `SELECT p.twitch_login login,sum(r.energy) energy FROM rx_runs r JOIN kr36_players w ON w.pid=r.pid JOIN kr36_v4_profiles p ON p.profile_id=w.pid WHERE r.week=? AND r.status='valid' AND r.energy>0 AND ${publicPlayer} GROUP BY r.pid ORDER BY energy DESC,login LIMIT 10`,
                  cal.week,
                )
              : [],
          }
        : null,
    };
  }
  check(w && !w.banned, 'UNLINKED', 403);
  if (op === 'history') {
    const page = Number(u.searchParams.get('page') || 0),
      kind = u.searchParams.get('kind') || 'all';
    check(int(page, 0, 100000) && ['practice', 'ranked', 'all'].includes(kind));
    const filter =
      kind === 'all'
        ? ''
        : kind === 'practice'
          ? " AND status='practice'"
          : " AND status<>'practice'";
    const items = await rows(
      db,
      `SELECT mode,rules,challenge,score,combo,perfect,duration,energy,at,status,
    json_extract(summary,'$.phase') phase,json_extract(summary,'$.accuracy') accuracy,json_extract(summary,'$.misses') misses,
    json_extract(summary,'$.xp') xp,json_extract(summary,'$.points') points,json_extract(summary,'$.bonuses') bonuses
    FROM rx_runs WHERE pid=?${filter} ORDER BY at DESC,rowid DESC LIMIT 21 OFFSET ?`,
      pid,
      page * 20,
    );
    return {
      items: items.slice(0, 20).map((x) => ({ ...x, bonuses: JSON.parse(x.bonuses || '[]') })),
      more: items.length > 20,
    };
  }
  check(playable, 'DISABLED', 403);
  const shape = (fields) =>
    check(JSON.stringify(Object.keys(b).sort()) === JSON.stringify(fields.split(' ').sort()));
  if (op === 'skin') {
    shape('skin id');
    check(policy.cosmetic && int(b.skin, 0, unlock.length - 1) && /^[a-f0-9-]{36}$/.test(b.id));
    check(
      unlock[b.skin] <= mastery(profile.points) ||
        (b.skin === 8 &&
          (await one(
            db,
            "SELECT 1 FROM rx_prizes WHERE pid=? AND name='Легенда сектора №36'",
            pid,
          ))),
      'LOCKED',
      403,
    );
    await apply(db, uid, 'skin:' + uid + ':' + b.id, 'skin', b.skin, t);
    return { skin: b.skin };
  }
  if (op === 'start') {
    shape('mode daily rules nonce' + ('practice' in b ? ' practice' : ''));
    check(!('practice' in b) || typeof b.practice === 'boolean');
    check(allowed || b.practice, 'DISABLED', 403);
    check(
      int(b.mode, 0, 2) &&
        typeof b.daily === 'boolean' &&
        (!b.daily || b.mode === 0) &&
        b.rules === rules &&
        /^[a-f0-9-]{36}$/.test(b.nonce) &&
        (1 << b.mode) & policy.modes,
    );
    await limit(db, 'rx:' + uid, t, 8, 60);
    const id = await hash(uid + ':' + b.nonce);
    const s = {
      id,
      mode: b.mode,
      seed: b.daily ? cal.seed : random(),
      seq: 0,
      rules,
      started: now,
      challenge: b.daily ? cal.day : '',
      state: JSON.stringify({ ...initial(), practice: !!b.practice, resumes: 0 }),
    };
    await sql(
      db,
      "UPDATE rx_sessions SET status='expired' WHERE pid=? AND status='active' AND (expires<? OR rules<>? OR started<?)",
      pid,
      now - recovery,
      rules,
      Date.parse(cal.day + 'T00:00:00+03:00'),
    ).run();
    const result = await sql(
      db,
      "INSERT OR IGNORE INTO rx_sessions VALUES(?,?,?,?,?,?,?,?,?,?,?,'active',?)",
      id,
      pid,
      b.mode,
      rules,
      s.challenge,
      s.seed,
      0,
      now,
      now,
      now + span + 8500,
      s.state,
      source,
    ).run();
    check(result.meta.changes, 'ACTIVE', 409);
    return game(s);
  }
  check(typeof b.id === 'string' && /^[a-f0-9]{64}$/.test(b.id) && int(b.seq, 0, blocks - 1));
  const s = await one(db, 'SELECT * FROM rx_sessions WHERE id=? AND pid=?', b.id, pid);
  check(s && s.rules === rules, 'SESSION', 403);
  const current = game(s),
    attempt = current.state;
  if (op === 'resume') {
    shape('id seq resumes');
    check((allowed || attempt.practice) && (1 << s.mode) & policy.modes, 'DISABLED', 403);
    check(
      s.status === 'active' &&
        s.seq === b.seq &&
        s.expires + recovery >= now &&
        attempt.resumes === b.resumes &&
        b.resumes < 3 &&
        cal.day === calendar(Math.floor(s.started / 1000)).day,
      'STALE',
      409,
    );
    attempt.resumes++;
    const issued = Math.max(now, s.issued + 1);
    const r = await sql(
      db,
      "UPDATE rx_sessions SET state=?,issued=?,expires=?,source=? WHERE id=? AND status='active' AND seq=? AND issued=?",
      JSON.stringify(attempt),
      issued,
      issued + span + 8500,
      source,
      s.id,
      b.seq,
      s.issued,
    ).run();
    check(r.meta.changes, 'STALE', 409);
    return current;
  }
  check(b.resumes === attempt.resumes, 'STALE', 409);
  if (op === 'cancel') {
    shape('id seq resumes');
    check(
      (
        await sql(
          db,
          "UPDATE rx_sessions SET status='cancelled' WHERE id=? AND seq=? AND status='active' AND issued=?",
          s.id,
          b.seq,
          s.issued,
        ).run()
      ).meta.changes,
      'STALE',
      409,
    );
    return { cancelled: true };
  }
  check(s.source === source, 'SESSION', 403);
  shape('id seq rules mode seed elapsed events finish resumes');
  const rankUrl = new URL(u);
  rankUrl.search = '?mode=' + s.mode + '&period=' + (s.challenge ? 'daily' : 'all');
  const acknowledge = async (result) => {
    const { twitchId, fingerprint, ...safe } = result;
    const after = result.status === 'valid' ? await board(db, rankUrl, cal, pid) : null;
    return {
      ...safe,
      saved: true,
      best:
        after?.best ??
        (result.status === 'practice'
          ? Math.max(result.previous || 0, result.score)
          : result.previous),
      place: after?.place ?? null,
    };
  };
  check(b.rules === rules && s.mode === b.mode && typeof b.finish === 'boolean');
  const fingerprint = await hash(JSON.stringify(b));
  if (s.status === 'finished') {
    const row = await one(db, 'SELECT status,summary FROM rx_runs WHERE id=?', s.id);
    const result = JSON.parse(row.summary);
    check(result.fingerprint === fingerprint, 'REPLAY', 409);
    return acknowledge({ ...result, status: row.status });
  }
  check((allowed || attempt.practice) && (1 << s.mode) & policy.modes, 'DISABLED', 403);
  check(s.status === 'active' && b.seq === s.seq && b.seed === s.seed, 'STALE', 409);
  check(
    s.expires >= now &&
      cal.day === calendar(Math.floor(s.started / 1000)).day &&
      now - s.issued <= b.elapsed + 8500 &&
      now - s.issued + 50 >= b.elapsed &&
      now - s.started + 80 >= s.seq * span + b.elapsed,
    'CLOCK',
    409,
  );
  const g = current,
    state = replay(g.state, g, b.events, b.elapsed);
  check(state && (b.finish || state.over || b.elapsed === span), 'INPUT', 400);
  if (!b.finish && !state.over && s.seq + 1 < blocks) {
    const seed = s.challenge ? mix(cal.seed, s.seq + 1) : random();
    const r = await sql(
      db,
      "UPDATE rx_sessions SET seed=?,seq=seq+1,issued=?,expires=?,state=? WHERE id=? AND seq=? AND issued=? AND status='active'",
      seed,
      now,
      now + span + 8500,
      JSON.stringify(state),
      s.id,
      s.seq,
      s.issued,
    ).run();
    check(r.meta.changes, 'REPLAY', 409);
    return { ...g, seq: s.seq + 1, seed, state };
  }
  const suspicious = needsReview(state);
  const status = attempt.practice
    ? 'practice'
    : suspicious
      ? 'review'
      : state.hits && state.elapsed >= 1000
        ? 'valid'
        : 'unrated';
  const previous = (
    await one(
      db,
      'SELECT max(score) best FROM rx_runs WHERE pid=? AND mode=? AND challenge=? AND rules=? AND status=?',
      pid,
      s.mode,
      s.challenge,
      rules,
      attempt.practice ? 'practice' : 'valid',
    )
  ).best;
  const result = {
    ...state,
    phase: phase(state.max),
    rules,
    previous,
    at: t,
    xp: 0,
    points: 0,
    energy: 0,
    bonuses: [],
    accuracy: accuracy(state),
    status,
    fingerprint,
    mode: s.mode,
    challenge: s.challenge,
  };
  if (status !== 'valid') {
    try {
      await db.batch([
        guard(
          db,
          "EXISTS(SELECT 1 FROM rx_sessions WHERE id=? AND seq=? AND issued=? AND status='active') AND EXISTS(SELECT 1 FROM rx_policy WHERE rev=?)",
          s.id,
          b.seq,
          s.issued,
          policy.rev,
        ),
        sql(db, "UPDATE rx_sessions SET status='finished' WHERE id=?", s.id),
        sql(
          db,
          'INSERT INTO rx_runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          s.id,
          pid,
          s.mode,
          rules,
          s.challenge,
          cal.season,
          cal.week,
          cal.day,
          state.score,
          state.max,
          state.perfect,
          state.elapsed,
          0,
          status,
          t,
          JSON.stringify({ ...result, twitchId: uid }),
        ),
      ]);
    } catch {
      check(false, 'REPLAY', 409);
    }
    return acknowledge(result);
  }
  const prior = await board(db, rankUrl, cal, pid);
  const receipt = await apply(
    db,
    uid,
    'rx:' + s.id,
    'reactor',
    {
      result,
      seq: s.seq,
      session: s.id,
      issued: s.issued,
      policy,
      cal,
      previous: prior.best,
      place: prior.place,
    },
    t,
  );
  return acknowledge(receipt.run);
}
export async function settleCore(db, t) {
  const cal = calendar(t);
  await sql(db, 'DELETE FROM rx_sessions WHERE expires<?', (t - 86400) * 1000).run();
  const old = await one(
    db,
    "SELECT season FROM rx_runs WHERE season<? AND status='valid' AND rules=? AND NOT EXISTS(SELECT 1 FROM rx_closed WHERE period=season) ORDER BY season LIMIT 1",
    cal.season,
    rules,
  );
  const policy = await one(db, 'SELECT * FROM rx_policy WHERE id=1');
  if (!policy?.enabled || !policy.rewards) return;
  const c = await config(db);
  if (c.safe || c.frozen || c.mode !== 'normal') return;
  if (old) {
    await db.batch([
      sql(
        db,
        `INSERT OR IGNORE INTO rx_prizes SELECT ?,a.pid,'Легенда сектора №36',? FROM (${overall}) a JOIN kr36_players w ON w.pid=a.pid WHERE w.banned=0 ORDER BY score DESC,combo DESC,duration,a.at,a.id,a.pid LIMIT 1`,
        old.season,
        t,
        old.season,
      ),
      sql(db, 'INSERT OR IGNORE INTO rx_closed VALUES(?,?)', old.season, t),
    ]);
  }
  if (policy.collective)
    await sql(
      db,
      "INSERT OR IGNORE INTO rx_prizes SELECT week,pid,'Общее ядро',? FROM rx_runs r WHERE status='valid' AND energy>0 AND week=? AND (SELECT sum(energy) FROM rx_runs WHERE status='valid' AND week=?)>=360 GROUP BY pid,week",
      t,
      cal.week,
      cal.week,
    ).run();
}
export async function adminCore(db, actor, b, t) {
  const before = await one(db, 'SELECT * FROM rx_policy WHERE id=1');
  if (!b.action)
    return {
      policy: before,
      active: await rows(
        db,
        "SELECT mode,source,seq,expires FROM rx_sessions WHERE status='active' AND expires>? ORDER BY expires LIMIT 100",
        t * 1000,
      ),
      resources: await one(
        db,
        "SELECT count(*) games,coalesce(sum(length(CAST(summary AS BLOB))),0) bytes,count(CASE WHEN status='review' THEN 1 END) reviews FROM rx_runs WHERE day=?",
        calendar(t).day,
      ),
      seasons: await rows(db, 'SELECT period,at FROM rx_closed ORDER BY period DESC LIMIT 12'),
      faults: await rows(
        db,
        "SELECT status,count(*) n FROM rx_sessions WHERE expires<? AND status NOT IN ('finished','cancelled') GROUP BY status",
        t * 1000,
      ),
      stats: await rows(
        db,
        'SELECT status,count(*) games,count(DISTINCT pid) players,sum(energy) energy FROM rx_runs GROUP BY status',
      ),
      runs: await rows(
        db,
        "SELECT id,score,status,combo,mode,at FROM rx_runs ORDER BY status='review' DESC,at DESC LIMIT 50",
      ),
    };
  check(
    typeof b.reason === 'string' &&
      b.reason.trim().length >= 5 &&
      b.reason.length < 160 &&
      b.rev === before.rev,
    'STALE',
    409,
  );
  const statements = [guard(db, 'EXISTS(SELECT 1 FROM rx_policy WHERE rev=?)', before.rev)];
  let previous = before;
  if (b.action === 'policy') {
    const fields = ['enabled', 'modes', 'rewards', 'cosmetic', 'collective', 'alerts'];
    check(fields.every((k) => int(b[k], 0, k === 'modes' ? 7 : 1)));
    statements.push(
      sql(
        db,
        'UPDATE rx_policy SET rev=rev+1,enabled=?,modes=?,rewards=?,cosmetic=?,collective=?,alerts=? WHERE id=1',
        ...fields.map((k) => b[k]),
      ),
    );
  } else {
    check(['valid', 'excluded'].includes(b.action) && /^[0-9a-f]{64}$/.test(b.id));
    previous = await one(db, 'SELECT status,season FROM rx_runs WHERE id=?', b.id);
    check(
      previous &&
        ['valid', 'excluded', 'review'].includes(previous.status) &&
        previous.status !== b.action,
      'STATE',
      409,
    );
    statements.push(
      sql(db, 'UPDATE rx_runs SET status=? WHERE id=?', b.action, b.id),
      sql(db, 'UPDATE rx_policy SET rev=rev+1 WHERE id=1'),
    );
  }
  statements.push(
    sql(
      db,
      "INSERT INTO v7_audit(actor,action,detail,at) VALUES(?,'reactor',?,?)",
      actor,
      JSON.stringify({ previous, change: b }),
      t,
    ),
  );
  await db.batch(statements);
  return { ok: true };
}
