import { earnedTitles } from './atelier.js';
import { care, puzzle } from './care.js';
import { confirmedAttempt, effectiveAttempts, luckEdition } from './luck.js';
import { expand, goals, reactorBadges } from './atelier.js';
import {
  defaults,
  badges,
  check,
  dateKeys,
  draw,
  int,
  level,
  outcome,
  specialties,
} from './catalog.js';
export const sql = (db, s, ...args) => db.prepare(s).bind(...args);
export const one = (db, s, ...args) => sql(db, s, ...args).first();
export const rows = async (db, s, ...args) => (await sql(db, s, ...args).all()).results;
export const guard = (db, s, ...args) =>
  sql(db, 'INSERT INTO v7_guard VALUES(CASE WHEN ' + s + ' THEN 1 ELSE 0 END)', ...args);
export const hash = async (text) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('');
export async function config(db) {
  const r = await one(db, 'SELECT * FROM v7_control JOIN v7_config USING(v) WHERE id=1');
  const c = effectiveAttempts(JSON.parse(r.body), r.v);
  return {
    ...c,
    overlay: { ...defaults.overlay, ...c.overlay },
    v: r.v,
    frozen: r.frozen,
    stop: r.stop,
  };
}
export async function reconcile(db) {
  const drift = (await one(db, 'SELECT count(*) n FROM v7_drift')).n;
  if (drift)
    await db.batch([
      sql(db, 'UPDATE v7_control SET frozen=1'),
      sql(
        db,
        "INSERT INTO v7_audit(actor,action,detail,at) VALUES('system','drift',?,unixepoch())",
        String(drift),
      ),
    ]);
  return drift;
}
export function daily(w, c, t) {
  const d = JSON.parse(w.data),
    [day, week] = dateKeys(t, c.timezone);
  if (d.day?.key !== day)
    d.day = {
      key: day,
      chat: 0,
      pet: 0,
      sample: 0,
      rep: 0,
      event: 0,
      quests: [],
      capsule: 0,
      experiment: 0,
    };
  if (d.week?.key !== week) d.week = { key: week, chat: 0, pet: 0, event: 0, craft: 0, quests: [] };
  const settings = d.settings || {};
  return {
    experiments: 0,
    accidents: 0,
    materials: 0,
    inventory: {},
    parts: [0, 0, 0, 0],
    look: {},
    pins: [],
    favorites: [],
    pets: 0,
    events: 0,
    seasons: [],
    grants: [],
    ...d,
    settings: {
      hud: false,
      public: false,
      risk: true,
      specialty: specialties[0],
      level: !!settings.public,
      achievements: !!settings.hud,
      collection: !!settings.hud,
      stats: !!settings.hud,
      balance: !!settings.hud,
      ...settings,
      ...(w.inherited ? { risk: true } : {}),
    },
  };
}
export const wallet = (db, uid) =>
  one(
    db,
    'SELECT w.*,(SELECT inherited FROM kr36_portal WHERE pid=w.pid) inherited,p.twitch_login login FROM kr36_players w JOIN kr36_v4_profiles p ON w.pid=p.profile_id WHERE p.twitch_id=?',
    uid,
  );
export async function currentEvent(db, t) {
  let e = await one(db, 'SELECT * FROM v7_events ORDER BY rowid DESC LIMIT 1');
  if (!e) return null;
  if (e.state === 'scheduled' && t >= e.start) {
    const c = await config(db),
      rule = c.events[e.kind];
    const { n } = await one(
      db,
      "SELECT count(distinct pid) n FROM v7_ledger WHERE at>? AND kind='chat'",
      t - 1800,
    );
    await sql(
      db,
      "UPDATE v7_events SET state='active',goal=?,v=?,until=?,rev=rev+1 WHERE id=? AND state='scheduled'",
      Math.min(rule.max, Math.max(rule.min, Math.ceil(0.4 * n))),
      c.v,
      t + rule.seconds,
      e.id,
    ).run();
    return currentEvent(db, t);
  }
  if ((e.state === 'active' && e.until <= t) || e.state === 'resolving') {
    await sql(
      db,
      "UPDATE v7_events SET state='completed',rev=rev+1 WHERE id=? AND rev=?",
      e.id,
      e.rev,
    ).run();
    return currentEvent(db, t);
  }
  const rule = JSON.parse((await one(db, 'SELECT body FROM v7_config WHERE v=?', e.v)).body).events[
    e.kind
  ];
  const votes =
    e.kind === 2
      ? await rows(
          db,
          'SELECT choice,count(*) n FROM v7_contribution WHERE event=? GROUP BY choice',
          e.id,
        )
      : [];
  return { ...e, ...rule, votes, ...([1, 4].includes(e.kind) ? { question: puzzle(e)[0] } : {}) };
}
export async function health(db, t) {
  const h = Object.fromEntries(
    (await rows(db, 'SELECT * FROM v7_heartbeat')).map((r) => [r.name, t - r.at < 45]),
  );
  const q = await one(
    db,
    "SELECT count(*) n FROM v7_outbox WHERE status IN ('queued','leased','started')",
  );
  return { bot: !!h.bot, obs: !!h.obs, queue: q.n };
}
export async function apply(db, uid, id, kind, arg, t, actor = uid) {
  try {
    return await commitAction(db, uid, id, kind, arg, t, actor);
  } catch (error) {
    // A concurrent commit can land after the first receipt read but before a cooldown check.
    if (!error.status || typeof id !== 'string' || id.length > 128) throw error;
    const saved = await one(db, 'SELECT fingerprint,receipt FROM v7_ledger WHERE id=?', id);
    if (!saved) throw error;
    check(
      saved.fingerprint === (await hash(JSON.stringify([uid, actor, kind, arg]))),
      'CONFLICT',
      409,
    );
    return JSON.parse(saved.receipt);
  }
}
async function commitAction(db, uid, id, kind, arg, t, actor) {
  check(typeof id === 'string' && /^[a-z0-9:_-]{8,128}$/i.test(id));
  const fp = await hash(JSON.stringify([uid, actor, kind, arg]));
  for (let attempt = 0; attempt < 6; attempt++) {
    const prev = await one(db, 'SELECT fingerprint,receipt FROM v7_ledger WHERE id=?', id);
    if (prev) {
      check(prev.fingerprint === fp, 'CONFLICT', 409);
      return JSON.parse(prev.receipt);
    }
    const c = await config(db),
      w = await wallet(db, uid);
    check(w, 'UNLINKED', 403);
    const pid = w.pid,
      refund = kind === 'refund',
      admin = kind === 'adjust',
      personal = [
        'skin',
        'pin',
        'favorite',
        'exchange',
        'resetLook',
        'settings',
        'privacy',
        'pause',
        'specialty',
        'wear',
      ].includes(kind);
    check(!c.frozen, 'DRIFT', 503);
    check(
      refund ||
        admin ||
        ['settings', 'privacy', 'pause'].includes(kind) ||
        (!w.banned && c.mode === 'normal' && !c.safe),
      'READ_ONLY',
      403,
    );
    const d = daily(w, c, t),
      day = d.day,
      week = d.week,
      extra = [],
      news = [],
      notify = (type, value) => news.push({ type, value }),
      s = (q, ...a) => sql(db, q, ...a);
    let run,
      cost = 0,
      payout = 0,
      dk = 0,
      dl = 0,
      rep = 0,
      label = '',
      item = null;
    const flag = (k) => check(c.flags[k], 'DISABLED', 403);
    function award(index, xp) {
      const list = index < 4 ? day.quests : week.quests;
      if (!c.flags.quest || list.includes(index)) return;
      list.push(index);
      notify('quest', c.quests[index]);
      payout += xp;
      rep++;
      d.materials += index < 4 ? 1 : 3;
      d.parts[index % 4]++;
      give((d.completed || 0) % 12);
      d.completed = (d.completed || 0) + 1;
    }
    function give(i) {
      notify(kind === 'craft' && arg === i ? 'craft' : 'item', i);
      d.received ??= {};
      if (!d.inventory[i]) d.received[i] = t;
      d.inventory[i] = (d.inventory[i] || 0) + 1;
      item = d.lastItem = i;
    }
    if (kind === 'chat') {
      flag('chat');
      check(t >= (d.nextChat || 0) && day.chat < 60, 'COOLDOWN', 429);
      d.nextChat = t + 600;
      day.chat += 5;
      payout += 5;
      if (!day.active) {
        day.active = true;
        d.days++;
        rep++;
        week.chat++;
        payout += 10;
        if (d.days % 3 === 0) dk++;
        award(0, 5);
      }
      if (!day.lastSample || t - day.lastSample >= care.sampleSeconds) {
        day.windows = Math.min(3, (day.windows || 0) + 1);
        day.lastSample = t;
      }
    } else if (kind === 'pet') {
      flag('pet');
      check(day.pet < care.pet && t >= (d.nextPet || 0), 'COOLDOWN', 429);
      d.nextPet = t + care.petSeconds;
      d.pets++;
      if (!day.pet) {
        d.trust = Math.min(100, d.trust + 2);
        week.pet++;
      }
      day.pet++;
      payout += care.xp;
      award(3, 5);
      if (d.trust >= 60 && !day.bonus) {
        day.bonus = true;
        payout += 10;
      }
    } else if (kind === 'skin') {
      d.reactor ??= {};
      d.reactor.skin = arg;
    } else if (kind === 'reactor') {
      const { result: r, seq, session, policy, cal, previous, place } = arg;
      const profile = (d.reactor ??= {});
      const today = profile.day === cal.day ? profile.today : { points: 0, xp: 0 };
      const bonus = r.challenge && !today.daily && r.max >= 5 ? 4 : 0;
      const points = policy.rewards
        ? Math.min(30 - today.points, Math.min(6, Math.floor(r.hits / 3)) + bonus)
        : 0;
      payout = policy.rewards && r.hits >= 5 && today.xp < 5 ? 1 : 0;
      if (bonus && points) today.daily = true;
      today.points += points;
      today.xp += payout;
      profile.today = today;
      profile.day = cal.day;
      profile.points = (profile.points || 0) + points;
      profile.games = (profile.games || 0) + 1;
      profile.best = Math.max(profile.best || 0, r.score);
      if (profile.week !== cal.week) {
        profile.week = cal.week;
        profile.energy = 0;
      }
      const energy = policy.collective ? Math.min(60 - profile.energy, r.hits, 12) : 0;
      profile.energy += energy;
      d.maxCombo = Math.max(d.maxCombo || 0, r.max);
      const isRecord = r.score > (previous || 0);
      const stats = await one(
        db,
        "SELECT (SELECT max(score) FROM rx_runs WHERE status='valid' AND rules=? AND mode=? AND challenge=?) high,(SELECT coalesce(sum(energy),0) FROM rx_runs WHERE week=? AND status='valid') total",
        r.rules,
        r.mode,
        r.challenge,
        cal.week,
      );
      const absolute = r.score > (stats.high || 0),
        won = stats.total < 360 && stats.total + energy >= 360;
      label = (isRecord ? 'Личный рекорд · ' : '') + r.score + ' очков';
      const badges = [
        [r.longest >= 6, 'Идеальный оператор'],
        [r.hits >= 10 && !r.peak, 'Абсолютный ноль'],
        [previous && isRecord, 'Охотник за рекордами'],
        [r.mode === 1 && r.max >= 20, 'Мастер форсажа'],
        [r.mode === 2 && r.max >= 15, 'Повелитель критического ядра'],
        [bonus, 'Исследователь аномалий'],
        [r.cooled && r.max === 36, 'За гранью льда'],
      ];
      if (c.flags.achievements && policy.rewards)
        for (const [yes, name] of badges)
          if (yes && !d.grants.includes(name)) {
            d.grants.push(name);
            notify('badge', name);
            extra.push(s('INSERT INTO v7_grant VALUES(?,?,?)', pid, name, t));
          }
      if (isRecord || bonus) notify('reactor', label);
      run = { ...r, previous, previousPlace: place, xp: payout, points, energy, bonuses: news };
      extra.push(
        guard(
          db,
          "EXISTS(SELECT 1 FROM rx_sessions WHERE id=? AND pid=? AND seq=? AND issued=? AND status='active') AND EXISTS(SELECT 1 FROM rx_policy WHERE rev=? AND enabled=1)",
          session,
          pid,
          seq,
          arg.issued,
          policy.rev,
        ),
        s("UPDATE rx_sessions SET status='finished' WHERE id=?", session),
        s(
          'INSERT INTO rx_runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          session,
          pid,
          r.mode,
          r.rules,
          r.challenge,
          cal.season,
          cal.week,
          cal.day,
          r.score,
          r.max,
          r.perfect,
          r.elapsed,
          energy,
          'valid',
          t,
          JSON.stringify({ ...run, twitchId: uid }),
        ),
      );
      if (
        policy.alerts &&
        c.flags.overlay &&
        c.overlay.hud &&
        !c.overlay.pause &&
        d.settings.hud &&
        d.settings.public &&
        d.settings.stats &&
        (won || absolute || (isRecord && r.max >= 10) || r.max >= 50)
      ) {
        const event = won
          ? 'Общее ядро заряжено'
          : absolute
            ? 'Новый лидер реактора'
            : r.max >= 50
              ? 'Редкая серия'
              : 'Личный рекорд';
        extra.push(
          s(
            "INSERT INTO v7_heartbeat SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM v7_heartbeat WHERE name LIKE 'hud:%:reactor' AND at>?) AND (SELECT count(*) FROM v7_heartbeat WHERE name LIKE 'hud:%' AND at>?)<6 ON CONFLICT(name) DO UPDATE SET at=excluded.at,detail=excluded.detail",
            'hud:' + uid + ':reactor',
            t,
            JSON.stringify({
              title: event,
              name: w.login,
              text: label,
              progress: Math.min(1, (stats.total + energy) / 360),
            }),
            t - 30,
            t - 30,
          ),
        );
      }
    } else if (kind === 'sample') {
      flag('sample');
      check(day.sample < (day.windows || 0), 'NO_SAMPLE', 409);
      day.sample++;
      d.samples = (d.samples || 0) + 1;
      d.parts[2]++;
      payout += care.xp;
      award(1, 5);
    } else if (kind === 'capsule' || kind === 'experiment') {
      flag(kind);
      check(d.settings.risk, 'OPT_IN', 403);
      const g = c[kind];
      check(confirmedAttempt(kind, g, c.v, arg), 'STALE', 409);
      check(w.xp >= g.min_balance_xp, 'BALANCE', 409);
      check(day[kind] < g.daily_cap && t >= (d[kind] || 0), 'COOLDOWN', 429);
      if (kind === 'experiment') d.experiments++;
      day[kind]++;
      d[kind] = t + g.cooldown_seconds;
      const o = outcome(g, draw());
      cost = g.cost_xp;
      payout = o.payout_xp;
      label = o.name;
    } else if (kind === 'privacy') {
      check(typeof arg === 'boolean');
      for (const key of [
        'public',
        'level',
        'collection',
        'achievements',
        'stats',
        'balance',
        'hud',
      ])
        d.settings[key] = arg;
    } else if (kind === 'pause') {
      check(typeof arg === 'boolean');
      d.settings.risk = !arg;
    } else if (kind === 'specialty') {
      check(specialties.includes(arg));
      d.settings.specialty = arg;
    } else if (kind === 'exchange') {
      check(int(arg, 0, 3) && d.materials >= 2, 'MATERIALS', 409);
      d.materials -= 2;
      d.parts[arg]++;
    } else if (kind === 'resetLook') {
      d.look = {};
      d.ornament = null;
      d.badge = d.title = '';
    } else if (kind === 'favorite' || kind === 'pin') {
      const pin = kind === 'pin',
        a = pin ? d.pins : d.favorites;
      check(
        pin
          ? [...d.grants, ...(d.legacy || [])].includes(arg)
          : int(arg, 0, 39) && d.inventory[arg] > 0,
        'LOCKED',
        403,
      );
      if (a.includes(arg)) a.splice(a.indexOf(arg), 1);
      else {
        check(a.length < (pin ? 3 : 40), 'FULL', 409);
        a.push(arg);
      }
    } else if (
      kind === 'wear' &&
      typeof arg?.slot === 'string' &&
      expand(c).catalog.some((x) => x.slot === arg.slot)
    ) {
      check(
        arg.value === null ||
          (int(arg.value, 30, 39) &&
            expand(c).catalog[arg.value]?.slot === arg.slot &&
            d.inventory[arg.value] > 0),
        'LOCKED',
        403,
      );
      d.look[arg.slot] = arg.value;
    } else if (kind === 'wear' && arg?.slot === 'ornament') {
      check(
        arg.value === null ||
          (int(arg.value, 12, 19) &&
            c.recipes.some((r) => r.item === arg.value) &&
            d.inventory[arg.value] > 0),
        'LOCKED',
        403,
      );
      d.ornament = arg.value;
    } else if (kind === 'wear') {
      const titles = [
        ...earnedTitles(d),
        'Стажёр',
        'Лаборант',
        d.days >= 10 && 'Следопыт бункера',
        d.experiments >= 25 && 'Укротитель Плазмы',
        level(w.life) >= 20 && 'Создатель Вселенной',
        level(w.life) >= 20 && 'Верховный Архитектор Сингулярности',
        d.legacyTitle || d.title,
      ];
      const marks = [
        '[Стажёр]',
        d.pets >= 15 && '[🐾]',
        level(w.life) >= 10 && '[⚡]',
        d.legacyBadge || d.badge,
      ];
      check(
        ['title', 'badge'].includes(arg?.slot) &&
          typeof arg.value === 'string' &&
          (!arg.value || (arg.slot === 'title' ? titles : marks).includes(arg.value)),
        'LOCKED',
        403,
      );
      d.legacyTitle ??= d.title || '';
      d.legacyBadge ??= d.badge || '';
      d[arg.slot] = arg.value;
    } else if (kind === 'settings') {
      check(
        arg &&
          ['hud', 'public', 'risk'].every((k) => typeof arg[k] === 'boolean') &&
          specialties.includes(arg.specialty),
      );
      for (const k of [
        'hud',
        'public',
        'risk',
        'level',
        'achievements',
        'collection',
        'stats',
        'balance',
      ]) {
        if (Object.hasOwn(arg, k)) {
          check(typeof arg[k] === 'boolean');
          d.settings[k] = arg[k];
        } else if (!arg.hud && k !== 'level') d.settings[k] = false;
      }
      d.settings.specialty = arg.specialty;
    } else if (kind === 'craft' || kind === 'recycle') {
      if (kind === 'craft' && typeof arg === 'object') {
        check(arg?.version === c.v, 'STALE', 409);
        arg = arg.item;
      }
      check(int(arg, 0, 39));
      if (kind === 'craft') {
        const r = expand(c).recipes.find((x) => x.item === arg);
        check(r && d.materials >= r.materials, 'MATERIALS', 409);
        check((d.inventory[arg] || 0) < 999, 'FULL', 409);
        if (r.units) {
          check(d.parts[r.part] >= r.units, 'MATERIALS', 409);
          d.parts[r.part] -= r.units;
        }
        d.materials -= r.materials;
        give(arg);
        week.craft++;
      } else {
        check(d.inventory[arg] > 1, 'DUPLICATE_REQUIRED', 409);
        d.inventory[arg]--;
        d.materials++;
      }
    } else if (kind === 'contribute') {
      flag('events');
      const e = await currentEvent(db, t);
      check(e && e.state === 'active' && e.id === arg?.id, 'INACTIVE', 409);
      const choice = String(arg.choice ?? '');
      check(
        e.kind === 1
          ? choice === puzzle(e)[1]
          : e.kind === 4
            ? choice === puzzle(e)[1]
            : e.kind === 2
              ? ['север', 'юг'].includes(choice)
              : !choice,
        'ANSWER',
      );
      const slot = e.kind === 3 ? Math.floor((t - e.start) / 300) : 0;
      check(
        !(await one(
          db,
          'SELECT 1 FROM v7_contribution WHERE event=? AND pid=? AND slot=?',
          e.id,
          pid,
          slot,
        )),
        'CONTRIBUTED',
        409,
      );
      extra.push(
        guard(
          db,
          "EXISTS(SELECT 1 FROM v7_events WHERE id=? AND state='active' AND until>?)",
          e.id,
          t,
        ),
        s('INSERT INTO v7_contribution VALUES(?,?,?,?)', e.id, pid, slot, choice),
        s(
          "UPDATE v7_events SET score=score+1,rev=rev+1,state=CASE WHEN score+1>=goal THEN 'resolving' ELSE state END WHERE id=?",
          e.id,
        ),
      );
      if (d.lastEvent !== e.id) {
        d.lastEvent = e.id;
        week.event++;
        day.eventCount = (day.eventCount || 0) + 1;
        d.parts[3]++;
        d.events++;
        rep++;
        const xp = Math.min(100 - day.event, e.reward);
        day.event += xp;
        payout += xp;
        award(2, 10);
        d.materials += 2;
        give(e.kind === 7 ? 29 : 20 + ((d.events - 1) % 9));
      }
    } else if (kind === 'buy') {
      flag('shop');
      flag('overlay');
      const e = c.effects.find((x) => x.id === arg);
      check(e?.enabled && !c.overlay.pause, 'DISABLED', 409);
      const h = await health(db, t);
      const channel = await one(
        db,
        "SELECT 1 ok FROM v7_heartbeat WHERE name='twitch' AND at>? AND json_extract(detail,'$.verified')=1 AND json_extract(detail,'$.live')=1",
        t - 420,
      );
      extra.push(
        guard(
          db,
          "EXISTS(SELECT 1 FROM v7_heartbeat WHERE name='twitch' AND at>? AND json_extract(detail,'$.verified')=1 AND json_extract(detail,'$.live')=1)",
          t - 420,
        ),
      );
      check(channel && h.obs && h.bot && h.queue < 12, 'OFFLINE', 409);
      dk = -e.price_kr36;
      label = e.name;
      check(
        !(await one(
          db,
          'SELECT 1 FROM v7_outbox WHERE at>? OR (kind=? AND at>?) LIMIT 1',
          t - 5,
          arg,
          t - e.global_cooldown_seconds,
        )),
        'COOLDOWN',
        429,
      );
      extra.push(
        guard(
          db,
          "(SELECT count(*) FROM v7_outbox WHERE status IN ('queued','leased','started'))<12 AND NOT EXISTS(SELECT 1 FROM v7_outbox WHERE at>? OR (kind=? AND at>?)) AND (SELECT count(*) FROM v7_heartbeat WHERE name IN ('bot','obs') AND at>?)=2",
          t - 5,
          arg,
          t - e.global_cooldown_seconds,
          t - 45,
        ),
        s(
          "INSERT INTO v7_outbox(id,pid,kind,cost,status,at,expires,duration) VALUES(?,?,?,?,'queued',?,?,?)",
          id,
          pid,
          arg,
          -dk,
          t,
          t + 120,
          e.duration_seconds,
        ),
      );
    } else if (refund) {
      const q = await one(
        db,
        "SELECT * FROM v7_outbox WHERE id=? AND pid=? AND status IN ('failed','cancelled','uncertain')",
        arg,
        pid,
      );
      check(q, 'STATE', 409);
      dk = q.cost;
      extra.push(
        guard(db, 'EXISTS(SELECT 1 FROM v7_outbox WHERE id=? AND status=?)', arg, q.status),
        s("UPDATE v7_outbox SET status='refunded' WHERE id=?", arg),
      );
    } else if (admin) {
      check(
        int(arg.xp, -100000, 100000) &&
          int(arg.kr, -10000, 10000) &&
          typeof arg.reason === 'string' &&
          arg.reason.trim().length >= 3 &&
          arg.reason.length <= 180,
      );
      check(arg.rev === w.rev, 'STALE', 409);
      payout = Math.max(0, arg.xp);
      cost = Math.max(0, -arg.xp);
      dk = arg.kr;
      label = arg.reason;
    } else check(false);
    if (!refund && !admin && !personal) {
      if (['chat', 'sample', 'pet', 'craft', 'contribute'].includes(kind) && c.flags.quest) {
        if (d.activeSeason !== c.season) {
          d.activeSeason = c.season;
          d.seasonActions = 0;
        }
        d.seasonActions++;
        goals(d, c).forEach((g, i) => {
          if (g.done || g.progress < g.need) return;
          [day, week, d][i].mission = g.id;
          d.parts[i]++;
          notify('quest', g.name);
          d.completed = (d.completed || 0) + 1;
        });
      }
      if (['craft', 'contribute', 'pet', 'sample', 'chat'].includes(kind)) {
        d.sets ??= [];
        for (const set of new Set(expand(c).catalog.map((x) => x.set))) {
          if (
            !d.sets.includes(set) &&
            expand(c).catalog.every((x, i) => x.set !== set || d.inventory[i] > 0)
          ) {
            d.sets.push(set);
            d.parts[3]++;
            notify('quest', 'Набор «' + set + '» · аномальный образец');
          }
        }
      }
      if (week.chat >= 3) award(4, 0);
      if (week.pet >= 3) award(5, 0);
      if (week.event >= 2) award(6, 0);
      if (week.craft >= 1) award(7, 0);
      if (!d.seasons.includes(c.season)) d.seasons.push(c.season);
      dl = Math.max(0, payout - cost);
    }
    const dr = Math.min(5 - day.rep, rep);
    day.rep += dr;
    const xp = w.xp + payout - cost,
      kr = w.kr + dk,
      life = w.life + dl;
    check(
      [xp, kr, life, w.rep + dr].every((x) => int(x)),
      'BALANCE',
      409,
    );
    if (c.flags.achievements && !refund && !admin && !personal) {
      const values = {
        ...d,
        items: Object.keys(d.inventory).length,
        level: level(life),
        seasons: d.seasons.length,
      };
      const added = [...badges, ...(kind === 'reactor' && !arg.policy.rewards ? [] : reactorBadges)]
        .filter(
          (b) => values[b.key] >= b.n && !d.grants.includes(b.name) && !d.legacy?.includes(b.name),
        )
        .map((b) => b.name);
      d.grants.push(...added);
      for (const name of added) notify('badge', name);
      if (added.length)
        extra.push(
          s(
            'INSERT INTO v7_grant SELECT ?,value,? FROM json_each(?)',
            pid,
            t,
            JSON.stringify(added),
          ),
        );
    }
    if (level(life) > level(w.life)) notify('level', level(life));
    if (run)
      extra.push(
        s(
          'UPDATE rx_runs SET summary=? WHERE id=?',
          JSON.stringify({ ...run, twitchId: uid }),
          arg.session,
        ),
      );
    if (w.inherited) extra.push(s('UPDATE kr36_portal SET inherited=0 WHERE pid=?', pid));
    const r = {
      ...(run ? { run } : {}),
      ...((kind === 'capsule' || kind === 'experiment') && !cost ? { attempt: luckEdition } : {}),
      news,
      id,
      kind,
      at: t,
      v: c.v,
      cost,
      payout,
      net: payout - cost,
      dk,
      xp,
      kr,
      life,
      rep: w.rep + dr,
      label,
      item,
    };
    const batch = [
      guard(
        db,
        'EXISTS(SELECT 1 FROM v7_control WHERE v=? AND frozen=0) AND EXISTS(SELECT 1 FROM v7_wallet w JOIN kr36_v4_balances b ON b.profile_id=w.pid WHERE w.pid=? AND w.rev=? AND b.revision=w.legacy_rev AND w.banned=?)',
        c.v,
        pid,
        w.rev,
        w.banned,
      ),
      s(
        'UPDATE v7_wallet SET rev=rev+1,xp=?,kr=?,life=?,rep=?,data=? WHERE pid=?',
        xp,
        kr,
        life,
        r.rep,
        JSON.stringify(d),
        pid,
      ),
      s(
        'INSERT INTO v7_ledger VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        pid,
        w.rev + 1,
        kind,
        fp,
        r.net,
        dk,
        dl,
        dr,
        JSON.stringify(r),
        c.v,
        t,
      ),
      ...extra,
    ];
    if (admin || refund)
      batch.push(
        s(
          'INSERT INTO v7_audit(actor,action,detail,at) VALUES(?,?,?,?)',
          actor,
          kind,
          JSON.stringify(r),
          t,
        ),
      );
    if (kind === 'settings' || kind === 'privacy')
      batch.push(s('DELETE FROM v7_heartbeat WHERE name LIKE ?', 'hud:' + uid + ':%'));
    if (day.quests.length)
      batch.push(
        s(
          'INSERT OR REPLACE INTO v7_archive VALUES(?,?,?,?)',
          pid,
          day.key,
          c.season,
          JSON.stringify(day.quests),
        ),
      );
    try {
      await db.batch(batch);
      return r;
    } catch (err) {
      if (!/constraint|UNIQUE/i.test(err.message)) throw err;
    }
  }
  check(false, 'BUSY', 409);
}
