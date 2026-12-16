import { check, level, levels, ranks, badges, release } from './catalog.js';
import { sql, one, rows, hash, apply, daily, wallet, health, currentEvent } from './economy.js';
const aliases = {
  досье: 'профиль',
  допуск: 'уровень',
  lvl: 'уровень',
  лидеры: 'топ',
  exp: 'эксперимент',
  опыт: 'эксперимент',
  сайт: 'сайт',
  терминал: 'сайт',
  web: 'сайт',
  link: 'сайт',
  крафт: 'магазин',
  рынок: 'магазин',
  мята: 'магазин',
  тревога: 'магазин',
  диверсия: 'магазин',
  кофе: 'магазин',
  сброс: 'магазин',
  титул: 'профиль',
  значок: 'профиль',
  код: 'капсула',
  кормить: 'ласка',
  покормить: 'ласка',
  кусь: 'ласка',
  синхрон: 'профиль',
  profile: 'профиль',
  level: 'уровень',
  бал: 'баланс',
  xp: 'баланс',
  balance: 'баланс',
  котик: 'кот',
  cat: 'кот',
  experiment: 'эксперимент',
  help: 'помощь',
  команды: 'помощь',
  register: 'регистрация',
  top: 'топ',
  shop: 'магазин',
  погладить: 'ласка',
  квесты: 'задания',
  ачивки: 'достижения',
};
const site = 'https://ilya427855-max.github.io/kripton-lab/';
export async function service(req, env, b, t, name) {
  const key = name === 'bot' ? env.KR36_BOT_TOKEN : env.KR36_OVERLAY_TOKEN;
  check(
    !req.headers.has('origin') &&
      key?.length >= 48 &&
      (await hash(req.headers.get('Authorization') || '')) === (await hash('Bearer ' + key)),
    'SERVICE',
    401,
  );
  check(
    Number.isInteger(b.time) && Math.abs(t - b.time) <= 60 && /^[\w-]{20,80}$/.test(b.nonce),
    'STALE',
    403,
  );
  const r = await sql(
    env.DB,
    'INSERT OR IGNORE INTO v7_seen VALUES(?,?)',
    name + ':' + b.nonce,
    t + 180,
  ).run();
  check(r.meta.changes, 'REPLAY', 409);
}
export async function limit(db, k, t, n, seconds) {
  const r = await one(
    db,
    'INSERT INTO v7_rate VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN at<=? THEN 1 ELSE n+1 END, at=CASE WHEN at<=? THEN excluded.at ELSE at END RETURNING n',
    k,
    t,
    t - seconds,
    t - seconds,
  );
  check(r.n <= n, 'LIMIT', 429);
}
export async function beat(db, name, t, detail = '') {
  await sql(db, 'INSERT OR REPLACE INTO v7_heartbeat VALUES(?,?,?)', name, t, detail).run();
}
export async function top(db, c) {
  return !c.flags.leaderboards
    ? []
    : rows(
        db,
        "SELECT p.twitch_login user,w.rep,CASE WHEN json_extract(data,'$.settings.achievements')=1 THEN coalesce(json_array_length(data,'$.grants'),0)+coalesce(json_array_length(data,'$.legacy'),0) END achievements FROM kr36_players w JOIN kr36_v4_profiles p ON p.profile_id=w.pid WHERE json_extract(data,'$.settings.public')=1 AND w.banned=0 ORDER BY rep DESC,achievements DESC LIMIT 10",
      );
}
export async function chat(env, b, t, c, register) {
  const db = env.DB,
    uid = b.uid;
  if (b.type === 'heartbeat') {
    await beat(db, 'bot', t, /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(b.version) ? b.version : '');
    return {};
  }
  if (b.type === 'stop') {
    await db.batch([
      sql(db, 'UPDATE v7_control SET stop=stop+1'),
      sql(
        db,
        "UPDATE v7_outbox SET status=CASE WHEN status='started' THEN 'uncertain' ELSE 'cancelled' END WHERE status IN ('queued','leased','started')",
      ),
      sql(db, "INSERT INTO v7_audit(actor,action,detail,at) VALUES('bot','stop','hotkey',?)", t),
    ]);
    return {};
  }
  check(
    /^[\w-]{8,96}$/.test(b.event) &&
      ['chat', 'command', 'follow', 'raid', 'gift', 'sub', 'redeem', 'bits'].includes(b.type),
  );
  const id = 'tw:' + b.event;
  if (
    !(await sql(db, 'INSERT OR IGNORE INTO v7_seen VALUES(?,?)', id, t + 604800).run()).meta.changes
  )
    return {};
  if (!['chat', 'command'].includes(b.type)) {
    await sql(db, "DELETE FROM v7_heartbeat WHERE name LIKE 'alert:%' AND at<?", t - 15).run();
    await sql(db, 'INSERT INTO v7_heartbeat VALUES(?,?,?)', 'alert:' + b.event, t, b.type).run();
    return {};
  }
  check(
    typeof uid === 'string' && /^[1-9]\d{0,24}$/.test(uid) && /^[a-z0-9_]{3,25}$/.test(b.login),
  );
  if (
    (uid === env.TWITCH_OWNER_ID && b.type !== 'command') ||
    (uid === env.TWITCH_BOT_ID && uid !== env.TWITCH_OWNER_ID) ||
    /^(wizebot|nightbot|streamlabs|streamelements|moobot|fossabot)$/.test(b.login)
  )
    return {};
  if (b.type === 'chat') {
    await beat(db, 'reaction', t, 'chat');
    if (b.qualified === true && c.flags.chat) await apply(db, uid, id, 'chat', null, t);
    return {};
  }
  const raw = String(b.command).normalize('NFKC').toLowerCase();
  if (!/^![a-zа-яё0-9]{1,24}$/u.test(raw)) return {};
  const k = aliases[raw.slice(1)] || raw.slice(1);
  if (
    !'сайт помощь профиль уровень баланс достижения кот задания событие вклад коллекция топ магазин статус эксперимент регистрация ласка капсула реактор'
      .split(' ')
      .includes(k)
  )
    return {};
  await limit(db, 'command:' + uid, t, 1, 10);
  await limit(db, 'global', t, 1, 2);
  const reply = (text) => ({
    reply: ('@' + b.login + ' · ' + text)
      .replace(/[\r\n]+/g, ' ')
      .slice(0, text.includes('https://') ? 220 : 140),
  });
  if (['сайт', 'регистрация'].includes(k)) return reply('Лаборатория · ' + site);
  if (k === 'реактор') return reply('Реактор Kr-36 · ' + site + '#reactor');
  if (k === 'помощь') return reply('!сайт · !профиль · Подробнее · ' + site + '#help');
  if (k === 'статус')
    return reply(
      c.mode === 'normal' && !c.safe && !c.frozen
        ? 'Лаборатория открыта'
        : 'Доступен только просмотр',
    );
  if (k === 'эксперимент' || k === 'капсула') {
    const kind = k === 'капсула' ? 'capsule' : 'experiment';
    if (c[kind].cost_xp === 0) {
      if (!c.flags[kind] || c.mode !== 'normal' || c.safe || c.frozen)
        return reply('Попытки временно недоступны');
      return reply(
        'Без платы за запуск · можно потерять XP · подтверди на сайте ' + site + '#' + kind,
      );
    }
  }
  if (k === 'капсула')
    return reply(
      c.flags.capsule && c.mode === 'normal' && !c.safe && !c.frozen
        ? 'Капсула · ' + c.capsule.cost_xp + ' XP · ' + site + '#capsule'
        : 'Капсула временно недоступна',
    );
  if (k === 'магазин') return reply('Эффекты эфира · ' + site + '#shop');
  if (k === 'топ') return reply('Топ · ' + site + '#top');
  if (k === 'кот' || k === 'ласка') await beat(db, 'reaction', t, k === 'кот' ? 'stretch' : 'pet');
  if (k === 'ласка' && uid === env.TWITCH_OWNER_ID) return reply('Кот мурчит');
  const e = ['событие', 'вклад'].includes(k) ? await currentEvent(db, t) : null;
  if (k === 'событие')
    return reply(
      e?.state === 'active'
        ? e.name + ' · ' + e.score + '/' + e.goal
        : 'Сейчас нет активного события',
    );
  const w = await wallet(db, uid);
  if (!w)
    return reply(k === 'кот' ? 'Кот потягивается' : 'Войди через Twitch · ' + site + '#profile');
  const d = daily(w, c, t),
    a = d.settings;
  if (['эксперимент', 'вклад', 'ласка'].includes(k)) {
    try {
      const r = await apply(
        db,
        uid,
        id,
        { эксперимент: 'experiment', вклад: 'contribute', ласка: 'pet' }[k],
        k === 'вклад' ? { id: e?.id, choice: b.choice || '' } : null,
        t,
      );
      if (k === 'эксперимент') await beat(db, 'reaction', t, r.net >= 0 ? 'experiment' : 'unhappy');
      return reply((r.label || 'Зачтено') + ' · ' + (r.net >= 0 ? '+' : '') + r.net + ' XP');
    } catch (err) {
      return reply(
        {
          OPT_IN: 'Участие ограничено · ' + site + '#settings',
          BALANCE: 'Недостаточно XP',
          COOLDOWN: 'Лимит исчерпан или ещё идёт перезарядка',
          INACTIVE: 'Сейчас нет активного события',
          CONTRIBUTED: 'Вклад уже учтён',
          ANSWER: 'Проверь ответ',
        }[err.code] || 'Сейчас недоступно. Попробуй позже.',
      );
    }
  }
  const lv = level(w.life),
    rank = ranks[Math.min(19, lv - 1)],
    count = new Set([...d.grants, ...(d.legacy || [])]).size;
  const active = c.quests.filter((_, i) => !(i < 4 ? d.day : d.week).quests.includes(i));
  const cards = {
    профиль: ['level', 'Ур. ' + lv + ' · ' + rank, 'Мой профиль'],
    уровень: [
      'level',
      'Уровень ' +
        lv +
        (lv === 100
          ? ' · Максимальный уровень'
          : ' · До следующего ' + (levels[lv] - w.life) + ' XP'),
      'Уровень',
    ],
    баланс: ['balance', w.xp + ' XP · ' + w.kr + ' Kr-36', 'Баланс'],
    достижения: [
      'achievements',
      'Открыто достижений · ' + count,
      'Достижения',
      d.grants.slice(-2).join(', '),
    ],
    коллекция: [
      'collection',
      'Собрано предметов · ' + Object.values(d.inventory).filter((x) => x > 0).length,
      'Коллекция',
      c.catalog[d.lastItem]?.name,
    ],
    задания: [
      'stats',
      'Активных заданий · ' + active.length,
      'Задания',
      active.slice(0, 2).join(' · '),
    ],
    кот: ['stats', 'Кот потягивается', 'Кот', 'Доверие ' + d.trust + ' / 100'],
  };
  const [scope, text, label, extra] = cards[k];
  if (!a.public || !a[scope] || w.banned)
    return reply(
      k === 'кот'
        ? text
        : k === 'профиль'
          ? 'Мой профиль · ' + site + '#profile'
          : label + ' — в профиле',
    );
  if (a.hud && c.flags.overlay && c.overlay.hud && !c.overlay.pause && (await health(db, t)).obs) {
    const card = {
      name: b.login,
      title: k,
      text: text + (extra ? ' · ' + extra : ''),
    };
    if (scope === 'level') {
      const pic = await one(
        db,
        'SELECT avatar FROM v7_sessions WHERE uid=? AND expires>? ORDER BY expires DESC LIMIT 1',
        uid,
        t,
      );
      if (pic?.avatar?.startsWith('https://static-cdn.jtvnw.net/')) card.avatar = pic.avatar;
      card.progress = lv === 100 ? 1 : (w.life - levels[lv - 1]) / (levels[lv] - levels[lv - 1]);
    }
    await queueCard(db, uid, k, t, card);
  }
  return reply(text);
}
function queueCard(db, uid, k, t, card) {
  return sql(
    db,
    "INSERT INTO v7_heartbeat SELECT ?,?,? WHERE (SELECT count(*) FROM v7_heartbeat WHERE name LIKE 'hud:%' AND at>?)<6 ON CONFLICT(name) DO UPDATE SET at=excluded.at,detail=excluded.detail WHERE at<=?",
    'hud:' + uid + ':' + k,
    t,
    JSON.stringify(card),
    t - 30,
    t - 20,
  ).run();
}
export async function settle(db, t) {
  await sql(
    db,
    "UPDATE v7_outbox SET status=CASE WHEN status='started' THEN 'uncertain' ELSE 'failed' END WHERE expires<=? AND status IN ('queued','leased','started')",
    t,
  ).run();
  const pending = await rows(
    db,
    "SELECT o.id,p.twitch_id uid FROM v7_outbox o JOIN kr36_v4_profiles p ON p.profile_id=o.pid WHERE status IN ('failed','cancelled') LIMIT 3",
  );
  for (const q of pending) await apply(db, q.uid, 'refund:' + q.id, 'refund', q.id, t, 'system');
}
export async function relay(db, b, t, c) {
  if (b.ack) {
    const next = { started: 'leased', delivered: 'started', failed: 'leased' }[b.ack];
    check(next && typeof b.id === 'string' && typeof b.lease === 'string');
    const r = await sql(
      db,
      'UPDATE v7_outbox SET status=?,expires=?+duration+20 WHERE id=? AND lease=? AND status=? AND expires>?',
      b.ack,
      t,
      b.id,
      b.lease,
      next,
      t,
    ).run();
    check(r.meta.changes, 'LEASE', 409);
    return { ok: true };
  }
  if (b.online) await beat(db, 'obs', t);
  else await sql(db, "DELETE FROM v7_heartbeat WHERE name='obs'").run();
  await settle(db, t);
  const state = { stop: c.stop, settings: c.overlay, version: 7 };
  if (!b.online || !c.flags.overlay || c.overlay.pause || c.safe || c.frozen || c.mode !== 'normal')
    return { ...state, clear: true };
  const hud = c.overlay.hud
    ? await rows(
        db,
        "SELECT at,detail FROM v7_heartbeat WHERE name LIKE 'hud:%' AND at>? ORDER BY at LIMIT 6",
        t - 30,
      )
    : [];
  const reaction = await one(
    db,
    "SELECT at,detail FROM v7_heartbeat WHERE name='reaction' AND at>?",
    t - 15,
  );
  const effect = await one(
    db,
    "UPDATE v7_outbox SET status='leased',lease=?,expires=? WHERE seq=(SELECT seq FROM v7_outbox WHERE status='queued' AND expires>? AND NOT EXISTS(SELECT 1 FROM v7_outbox WHERE status IN ('leased','started')) ORDER BY seq LIMIT 1) RETURNING id,kind,lease,duration",
    crypto.randomUUID(),
    t + 15,
    t,
  );
  const alerts = await rows(
    db,
    "SELECT substr(name,7) id,at,detail kind FROM v7_heartbeat WHERE name LIKE 'alert:%' AND at>? ORDER BY at DESC LIMIT 8",
    t - 12,
  );
  return { ...state, hud, reaction, effect, alerts };
}
