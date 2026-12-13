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
const best =
  "SELECT pid,mode,max(score) score FROM rx_runs WHERE status='valid' AND rules=2 AND challenge='' AND season=? GROUP BY pid,mode";
const overall =
  'SELECT pid,sum(cast(10000.0*score/(score+CASE mode WHEN 0 THEN 6000 WHEN 1 THEN 4500 ELSE 3000 END) AS integer)) score FROM (' +
  best +
  ') GROUP BY pid';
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
      ['day', 'week', 'season', 'all', 'daily', 'overall', 'archive'].includes(period),
  );
  if (period === 'archive')
    return {
      archive: await rows(
        db,
        'SELECT difficulty,combo FROM kr36_import_reactor WHERE snapshot_id=(SELECT snapshot_id FROM kr36_v4_state WHERE id=1) ORDER BY difficulty,combo DESC LIMIT 100',
      ),
    };
  const combined = period === 'overall',
    season = param('season') || cal.season;
  check(/^\d{4}-\d\d$/.test(season));
  const where =
    period === 'daily'
      ? 'challenge=?'
      : "mode=? AND challenge=''" + (period === 'all' ? '' : ' AND ' + period + '=?');
  const args = combined
    ? [season]
    : period === 'daily'
      ? [cal.day]
      : period === 'all'
        ? [mode]
        : [mode, period === 'season' ? season : cal[period]];
  const pool = combined
    ? "SELECT *,0 combo,0 at,0 duration,'' id,NULL accuracy FROM (" + overall + ')'
    : "SELECT pid,score,combo,at,duration,id,json_extract(summary,'$.accuracy') accuracy FROM (SELECT *,row_number() OVER(PARTITION BY pid ORDER BY score DESC,combo DESC,duration,at,id) n FROM rx_runs WHERE status='valid' AND rules=2 AND " +
      where +
      ') WHERE n=1';
  const row = await one(
    db,
    `WITH pool AS (${pool}), people AS (
 SELECT a.*,p.twitch_login login,pr.avatar,json_extract(w.data,'$.title') title,(${publicPlayer}) visible FROM pool a JOIN kr36_players w ON a.pid=w.pid JOIN kr36_v4_profiles p ON p.profile_id=a.pid LEFT JOIN kr36_portal pr ON pr.pid=a.pid WHERE p.twitch_id IS NOT NULL AND p.twitch_login IS NOT NULL AND w.banned=0),
 ranked AS (SELECT *,row_number() OVER(ORDER BY score DESC,combo DESC,duration,at,id,pid) place FROM people WHERE visible),
 matches AS (SELECT * FROM ranked WHERE place<=100 AND instr(lower(login),?)>0)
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
      avatar: x.avatar?.startsWith('https://static-cdn.jtvnw.net/') ? x.avatar : null,
    })),
  };
}
export async function reactor(env, uid, source, u, method, b, t, now = Date.now()) {
  const db = env.DB,
    op = u.pathname.slice('/v7/reactor/'.length),
    cal = calendar(t);
  check(
    method === 'GET'
      ? ['state', 'top', 'history'].includes(op)
      : ['start', 'frame', 'skin', 'cancel'].includes(op),
    'METHOD',
    405,
  );
  const policy = await one(db, 'SELECT * FROM rx_policy WHERE id=1'),
    c = await config(db),
    w = uid ? await wallet(db, uid) : null,
    pid = w?.pid || -1;
  const allowed = !!(
    policy.enabled &&
    !c.safe &&
    !c.frozen &&
    c.mode === 'normal' &&
    c.flags.leaderboards
  );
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
          "SELECT * FROM rx_sessions WHERE pid=? AND status='active' AND expires>=?",
          pid,
          now,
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
      profile,
      prizes,
      occupied: !!active && active.source !== source,
      active: active?.source === source ? game(active) : null,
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
  if (op === 'history')
    return {
      items: await rows(
        db,
        'SELECT mode,challenge,score,combo,at,status,summary FROM rx_runs WHERE pid=? ORDER BY at DESC LIMIT 30',
        pid,
      ),
    };
  check(allowed, 'DISABLED', 403);
  const shape = (fields) => check(Object.keys(b).sort().join() === fields.split(' ').sort().join());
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
    shape('mode daily rules nonce');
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
      state: JSON.stringify(initial()),
    };
    await sql(
      db,
      "UPDATE rx_sessions SET status='expired' WHERE pid=? AND status='active' AND expires<?",
      pid,
      now,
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
  check(s && s.source === source && s.rules === rules, 'SESSION', 403);
  if (op === 'cancel') {
    shape('id seq');
    check(
      (
        await sql(
          db,
          "UPDATE rx_sessions SET status='cancelled' WHERE id=? AND seq=? AND status='active'",
          s.id,
          b.seq,
        ).run()
      ).meta.changes,
      'STALE',
      409,
    );
    return { cancelled: true };
  }
  shape('id seq rules mode seed elapsed events finish');
  check(b.rules === rules && s.mode === b.mode && typeof b.finish === 'boolean');
  const fingerprint = await hash(JSON.stringify(b));
  if (s.status === 'finished') {
    const row = await one(db, 'SELECT summary FROM rx_runs WHERE id=?', s.id);
    const result = JSON.parse(row.summary);
    check(result.fingerprint === fingerprint, 'REPLAY', 409);
    return result;
  }
  check(s.status === 'active' && b.seq === s.seq && b.seed === s.seed, 'STALE', 409);
  check(
    s.expires >= now &&
      cal.day === calendar(Math.floor(s.started / 1000)).day &&
      now - s.issued + 50 >= b.elapsed &&
      now - s.started + 80 >= s.seq * span + b.elapsed,
    'CLOCK',
    409,
  );
  const g = game(s),
    state = replay(g.state, g, b.events, b.elapsed);
  check(state && (b.finish || state.over || b.elapsed === span), 'INPUT', 400);
  if (!b.finish && !state.over && s.seq + 1 < blocks) {
    const seed = s.challenge ? mix(cal.seed, s.seq + 1) : random();
    const r = await sql(
      db,
      "UPDATE rx_sessions SET seed=?,seq=seq+1,issued=?,expires=?,state=? WHERE id=? AND seq=? AND status='active'",
      seed,
      now,
      now + span + 8500,
      JSON.stringify(state),
      s.id,
      s.seq,
    ).run();
    check(r.meta.changes, 'REPLAY', 409);
    return { ...g, seq: s.seq + 1, seed, state };
  }
  const suspicious =
    (state.precise >= 8 && state.precise * 2 >= state.hits) ||
    state.longest >= 24 ||
    (state.hits >= 12 && state.hits * 340 > state.elapsed);
  const status = suspicious ? 'review' : state.hits && state.elapsed >= 1000 ? 'valid' : 'practice';
  const result = {
    ...state,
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
          "EXISTS(SELECT 1 FROM rx_sessions WHERE id=? AND seq=? AND status='active')",
          s.id,
          b.seq,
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
          JSON.stringify(result),
        ),
      ]);
    } catch {
      check(false, 'REPLAY', 409);
    }
    return result;
  }
  const rankUrl = new URL(u);
  rankUrl.search = '?mode=' + s.mode + '&period=' + (s.challenge ? 'daily' : 'all');
  const prior = await board(db, rankUrl, cal, pid);
  const receipt = await apply(
    db,
    uid,
    'rx:' + s.id,
    'reactor',
    { result, seq: s.seq, session: s.id, policy, cal, previous: prior.best, place: prior.place },
    t,
  );
  const after = await board(db, rankUrl, cal, pid);
  return { ...receipt.run, place: after.place };
}
export async function settleCore(db, t) {
  const cal = calendar(t);
  await sql(db, 'DELETE FROM rx_sessions WHERE expires<?', (t - 86400) * 1000).run();
  const old = await one(
    db,
    "SELECT season FROM rx_runs WHERE season<? AND status='valid' AND rules=2 AND NOT EXISTS(SELECT 1 FROM rx_closed WHERE period=season) ORDER BY season LIMIT 1",
    cal.season,
  );
  const policy = await one(db, 'SELECT * FROM rx_policy WHERE id=1');
  if (!policy?.enabled || !policy.rewards) return;
  const c = await config(db);
  if (c.safe || c.frozen || c.mode !== 'normal') return;
  if (old) {
    await db.batch([
      sql(
        db,
        `INSERT OR IGNORE INTO rx_prizes SELECT ?,a.pid,'Легенда сектора №36',? FROM (${overall}) a JOIN kr36_players w ON w.pid=a.pid WHERE ${publicPlayer} ORDER BY score DESC,a.pid LIMIT 1`,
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
    check(previous && previous.status !== 'practice' && previous.status !== b.action, 'STATE', 409);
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
