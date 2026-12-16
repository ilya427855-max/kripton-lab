import { adminCore } from './reactor.js';
import { effectiveAttempts } from './luck.js';
import { channel } from './twitch.js';
import { check, validate, int, release } from './catalog.js';
import {
  one,
  rows,
  sql,
  guard,
  apply,
  config,
  wallet,
  currentEvent,
  health,
  reconcile,
  hash,
} from './economy.js';
import { settle } from './stream.js';
export function role(env, uid) {
  return typeof uid === 'string' && /^[1-9]\d{0,24}$/.test(uid) && uid === env.TWITCH_OWNER_ID
    ? 'owner'
    : null;
}
export async function report(db, t) {
  const drift = await reconcile(db);
  return {
    twitch: await channel(db, t),
    release,
    schema: (await one(db, 'SELECT max(version) v FROM kr36_schema')).v,
    botRelease:
      (await one(db, "SELECT detail FROM v7_heartbeat WHERE name='bot' AND at>?", t - 45))
        ?.detail || null,
    drift,
    ...(await health(db, t)),
    config: await config(db),
    event: await currentEvent(db, t),
    pending: await rows(
      db,
      "SELECT id,kind,status,at,cost,duration,(pid IS NULL AND cost=0) preview FROM v7_outbox WHERE status NOT IN ('delivered','refunded','preview_unconfirmed','owner_confirmed') ORDER BY (status='uncertain') DESC,seq DESC LIMIT 30",
    ),
  };
}
export async function control(env, actor, b, t) {
  const db = env.DB,
    r = role(env, actor);
  check(r === 'owner', 'ROLE', 403);
  const c = await config(db),
    op = b.op,
    s = (q, ...a) => sql(db, q, ...a);
  if (op === 'reactor') return adminCore(db, actor, b, t);
  if (op === 'status') {
    const dist = await rows(
      db,
      "SELECT xp,json_extract(data,'$.days') days FROM v7_wallet ORDER BY xp",
    );
    return {
      ...(await report(db, t)),
      deployment: env.DEPLOYMENT?.id,
      build: env.DEPLOYMENT?.tag || env.BUILD_SHA,
      role: r,
      versions: await rows(db, 'SELECT v,at FROM v7_config ORDER BY v DESC LIMIT 50'),
      draft: JSON.parse((await one(db, 'SELECT draft FROM v7_control')).draft),
      audit: await rows(db, 'SELECT action,at,detail FROM v7_audit ORDER BY id DESC LIMIT 25'),
      analytics: {
        p: [0.1, 0.5, 0.9].map((p) => dist[Math.floor(dist.length * p)]?.xp),
        users: dist.length,
        flows: await rows(
          db,
          'SELECT kind,sum(dx) xp,sum(dk) kr,count(*) n,count(distinct pid) users FROM v7_ledger WHERE at>? GROUP BY kind',
          t - 86400,
        ),
        inventory: await rows(
          db,
          "SELECT j.key item,sum(j.value) quantity FROM v7_wallet,json_each(data,'$.inventory') j GROUP BY 1",
        ),
        days: await rows(
          db,
          'SELECT day,count(*) n FROM v7_archive GROUP BY day ORDER BY day DESC LIMIT 14',
        ),
        delivery: await rows(db, 'SELECT status,count(*) n FROM v7_outbox GROUP BY status'),
      },
    };
  }
  if (op === 'find') {
    const p = await one(
      db,
      'SELECT twitch_id uid FROM kr36_v4_profiles WHERE twitch_id=? OR twitch_login=? ORDER BY twitch_id=? DESC LIMIT 1',
      b.target,
      b.target,
      b.target,
    );
    check(p?.uid, 'UNLINKED', 404);
    const w = await wallet(db, p.uid);
    return {
      uid: p.uid,
      login: w.login,
      xp: w.xp,
      kr: w.kr,
      rev: w.rev,
      banned: w.banned,
      history: await rows(
        db,
        'SELECT kind,dx,dk,at FROM v7_ledger WHERE pid=? ORDER BY rev DESC LIMIT 10',
        w.pid,
      ),
    };
  }
  check(r !== 'reader', 'ROLE', 403);
  const batch = [guard(db, 'EXISTS(SELECT 1 FROM v7_control WHERE v=?)', c.v)];
  let detail = '',
    stats;
  if (op === 'stop' || op === 'safe') {
    batch.push(
      s('UPDATE v7_control SET stop=stop+1'),
      s(
        "UPDATE v7_outbox SET status=CASE WHEN status='started' THEN 'uncertain' ELSE 'cancelled' END WHERE status IN ('queued','leased','started')",
      ),
    );
  }
  if (op === 'skip') {
    const current = await one(
      db,
      "SELECT id,status FROM v7_outbox WHERE status IN ('started','leased','queued') ORDER BY seq LIMIT 1",
    );
    check(current, 'EMPTY', 409);
    detail = current.id;
    batch.push(
      guard(
        db,
        'EXISTS(SELECT 1 FROM v7_outbox WHERE id=? AND status=?)',
        current.id,
        current.status,
      ),
      s(
        "UPDATE v7_outbox SET status=CASE WHEN status='started' THEN 'uncertain' ELSE 'cancelled' END WHERE id=?",
        current.id,
      ),
      s('UPDATE v7_control SET stop=stop+1'),
    );
  } else if (['rollback', 'publish', 'draft', 'safe', 'mute', 'hold'].includes(op)) {
    check(['safe', 'mute', 'hold'].includes(op) || r === 'owner', 'ROLE', 403);
    let body = ['safe', 'mute', 'hold'].includes(op)
      ? effectiveAttempts(JSON.parse((await one(db, 'SELECT body FROM v7_config WHERE v=?', c.v)).body),c.v)
      : op === 'rollback'
        ? JSON.parse((await one(db, 'SELECT body FROM v7_config WHERE v=?', b.v))?.body || 'null')
        : b.config;
    if (op === 'safe') body.safe = true;
    if (op === 'mute') body.overlay.mute = !body.overlay.mute;
    if (op === 'hold') body.overlay.pause = !body.overlay.pause;
    stats = validate(body);
    const str = JSON.stringify(body);
    if (op === 'draft') batch.push(s('UPDATE v7_control SET draft=?', str));
    else {
      if (op === 'publish') batch.push(guard(db, '(SELECT draft FROM v7_control)=?', str));
      if (body.timezone !== c.timezone) {
        check(c.mode === 'maintenance' && body.mode === 'maintenance', 'TIMEZONE', 409);
        batch.push(
          guard(
            db,
            "NOT EXISTS(SELECT 1 FROM v7_ledger WHERE kind<>'opening' AND at>?)",
            t - 86400,
          ),
        );
      }
      if (body.mode === 'normal' && !body.safe)
        check(env.V7_CUTOVER === 'approved' && !(await reconcile(db)), 'CUTOVER', 409);
      batch.push(
        s('INSERT INTO v7_config VALUES(?,?,?,?)', c.v + 1, str, actor, t),
        s('UPDATE v7_control SET v=?,draft=NULL', c.v + 1),
      );
      detail = String(c.v + 1);
    }
  } else if (op === 'schedule') {
    check(int(b.kind, 0, 7) && int(b.start, t - 60, t + 31536000) && c.flags.events);
    await currentEvent(db, t);
    detail = crypto.randomUUID();
    batch.push(
      guard(db, "NOT EXISTS(SELECT 1 FROM v7_events WHERE state NOT IN ('completed','cancelled'))"),
      s(
        "INSERT INTO v7_events(id,kind,state,start,v) VALUES(?,?,'scheduled',?,?)",
        detail,
        b.kind,
        b.start,
        c.v,
      ),
    );
  } else if (['pause', 'resume', 'cancel'].includes(op)) {
    const e = await currentEvent(db, t);
    check(
      e &&
        { pause: ['active'], resume: ['paused'], cancel: ['paused', 'active', 'scheduled'] }[
          op
        ].includes(e.state),
      'STATE',
      409,
    );
    detail = e.id;
    batch.push(
      guard(db, 'EXISTS(SELECT 1 FROM v7_events WHERE id=? AND rev=?)', e.id, e.rev),
      s(
        'UPDATE v7_events SET state=?,until=?,rev=rev+1 WHERE id=?',
        { pause: 'paused', resume: 'active', cancel: 'cancelled' }[op],
        op === 'pause' ? e.until - t : t + e.until,
        e.id,
      ),
    );
  } else if (op === 'ban') {
    check(
      b.uid !== env.TWITCH_OWNER_ID &&
        typeof b.banned === 'boolean' &&
        b.reason?.trim().length >= 3,
    );
    const w = await wallet(db, b.uid);
    check(w);
    batch.push(s('UPDATE v7_wallet SET banned=? WHERE pid=?', Number(b.banned), w.pid));
    detail = JSON.stringify([w.pid, b.banned, b.reason]);
  } else if (op === 'preview') {
    const e = c.effects.find((x) => x.id === b.effect);
    check(
      !c.safe &&
        !c.frozen &&
        c.mode === 'normal' &&
        e?.enabled &&
        c.flags.overlay &&
        (await health(db, t)).obs,
    );
    detail = e.id;
    batch.push(
      guard(
        db,
        "(SELECT count(*) FROM v7_outbox WHERE status IN ('queued','leased','started'))<12",
      ),
      s(
        "INSERT INTO v7_outbox(id,kind,cost,status,at,expires,duration) VALUES(?,?,0,'queued',?,?,?)",
        crypto.randomUUID(),
        e.id,
        t,
        t + 45,
        e.duration_seconds,
      ),
    );
  } else if (op === 'closePreview') {
    check(r === 'owner', 'ROLE', 403);
    check(typeof b.id === 'string');
    const condition = "id=? AND pid IS NULL AND cost=0 AND status='uncertain'";
    check(await one(db, 'SELECT 1 FROM v7_outbox WHERE ' + condition, b.id), 'STATE', 409);
    batch.push(
      guard(db, 'EXISTS(SELECT 1 FROM v7_outbox WHERE ' + condition + ')', b.id),
      s("UPDATE v7_outbox SET status='preview_unconfirmed' WHERE " + condition, b.id),
    );
    detail = b.id;
  } else if (op === 'confirmDelivery') {
    check(
      typeof b.id === 'string' &&
        b.confirm === b.id &&
        typeof b.evidence === 'string' &&
        b.evidence.trim().length >= 12 &&
        b.evidence.length <= 200,
    );
    const condition = "id=? AND pid IS NOT NULL AND status='uncertain'";
    check(await one(db, 'SELECT 1 FROM v7_outbox WHERE ' + condition, b.id), 'STATE', 409);
    batch.push(
      guard(db, 'EXISTS(SELECT 1 FROM v7_outbox WHERE ' + condition + ')', b.id),
      s("UPDATE v7_outbox SET status='owner_confirmed' WHERE " + condition, b.id),
    );
    detail = JSON.stringify({ id: b.id, evidence: b.evidence.trim() });
  } else if (op === 'refund') {
    check(r === 'owner', 'ROLE', 403);
    const q = await one(
      db,
      "SELECT p.twitch_id uid FROM v7_outbox o JOIN kr36_v4_profiles p ON o.pid=p.profile_id WHERE o.id=? AND status='uncertain'",
      b.id,
    );
    check(q, 'STATE', 409);
    return apply(db, q.uid, 'refund:' + b.id, 'refund', b.id, t, actor);
  } else if (op === 'adjust' || op === 'estimate') {
    check(r === 'owner' && b.uid !== actor, 'ROLE', 403);
    const w = await wallet(db, b.uid),
      a = b.arg;
    check(
      w &&
        int(a.xp, -100000, 100000) &&
        int(a.kr, -10000, 10000) &&
        (a.xp || a.kr) &&
        a.reason?.trim().length >= 3,
    );
    const token = await hash(JSON.stringify([actor, b.uid, a, b.id]));
    if (op === 'estimate') {
      check(w.rev === a.rev && w.xp + a.xp >= 0 && w.kr + a.kr >= 0);
      await s('INSERT OR REPLACE INTO v7_seen VALUES(?,?)', token, t + 120).run();
      return { confirm: token, login: w.login, xp: w.xp + a.xp, kr: w.kr + a.kr };
    }
    check(
      b.confirm === token &&
        (await one(db, 'SELECT 1 FROM v7_seen WHERE id=? AND expires>?', token, t)),
      'CONFIRM',
      409,
    );
    return apply(db, b.uid, 'admin:' + b.id, 'adjust', a, t, actor);
  } else check(op === 'stop');
  batch.push(
    s('INSERT INTO v7_audit(actor,action,detail,at) VALUES(?,?,?,?)', actor, op, detail, t),
  );
  await db.batch(batch);
  if (['safe', 'stop', 'skip'].includes(op)) await settle(db, t);
  return { ok: true, stats };
}
