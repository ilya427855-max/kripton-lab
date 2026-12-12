import { check, level, levels, ranks, badges, release } from './catalog.js';
import { sql, one, rows, hash, apply, daily, wallet, health, currentEvent } from './economy.js';
const aliases = {
  version: 'версия',
  досье: 'профиль',
  допуск: 'уровень',
  lvl: 'уровень',
  лидеры: 'топ',
  exp: 'эксперимент',
  опыт: 'эксперимент',
  сайт: 'помощь',
  терминал: 'помощь',
  web: 'помощь',
  link: 'помощь',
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
        "SELECT p.twitch_login user,w.rep,w.life,json_array_length(data,'$.grants') achievements FROM v7_wallet w JOIN kr36_v4_profiles p ON p.profile_id=w.pid WHERE json_extract(data,'$.settings.public')=1 AND w.banned=0 ORDER BY rep DESC,achievements DESC LIMIT 10",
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
      ['chat', 'command', 'follow', 'raid', 'gift', 'sub', 'redeem'].includes(b.type),
  );
  const id = 'tw:' + b.event;
  if (
    !(await sql(db, 'INSERT OR IGNORE INTO v7_seen VALUES(?,?)', id, t + 604800).run()).meta.changes
  )
    return {};
  if (!['chat', 'command'].includes(b.type)) {
    await beat(db, 'reaction', t, b.type);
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
  const raw = String(b.command).toLowerCase();
  if (!/^![a-zа-яё0-9]{1,24}$/u.test(raw)) return {};
  const k = aliases[raw.slice(1)] || raw.slice(1);
  if (
    !'версия помощь профиль уровень баланс достижения кот задания событие вклад коллекция топ магазин статус эксперимент регистрация ласка капсула'
      .split(' ')
      .includes(k)
  )
    return {};
  await limit(db, 'command:' + uid, t, 1, 10);
  await limit(db, 'global', t, 1, 2);
  const reply = (text) => ({ reply: ('@' + b.login + ' · ' + text).slice(0, 300) });
  if (k === 'версия') {
    const bot = await one(db, "SELECT detail FROM v7_heartbeat WHERE name='bot' AND at>?", t - 45);
    const schema = await one(db, 'SELECT max(version) v FROM kr36_schema');
    const text =
      'Бот ' +
      (bot?.detail || 'нет связи') +
      ' · API ' +
      release +
      ' · D1 v' +
      schema.v +
      ' · правила №' +
      c.v;
    if (
      uid === env.TWITCH_OWNER_ID &&
      c.flags.overlay &&
      c.overlay.hud &&
      (await health(db, t)).obs
    )
      await queueCard(db, uid, k, t, { name: b.login, title: k, text, progress: 1, avatar: null });
    return reply(text);
  }
  if (k === 'помощь')
    return reply(
      'LAB ' +
        release +
        ' · !профиль !уровень !баланс !достижения !кот !погладить !задания !коллекция !событие !вклад !эксперимент !капсула !топ !магазин !регистрация !статус !версия · ' +
        site,
    );
  if (k === 'капсула')
    return reply(
      (c.flags.capsule && !c.safe && !c.frozen && c.mode === 'normal'
        ? 'Капсула · ' +
          c.capsule.cost_xp +
          ' XP · до ' +
          c.capsule.daily_cap +
          ' в сутки. Шансы и открытие на сайте '
        : 'Капсула сейчас недоступна · ') +
        site +
        '#capsule-section',
    );
  if (k === 'магазин') return reply('Эффекты эфира · ' + site + '#sector');
  if (k === 'статус')
    return reply(
      'KRIPTON LAB ' + release + ' · ' + c.mode + (c.safe || c.frozen ? ' · защита' : ''),
    );
  if (k === 'кот' || k === 'ласка') await beat(db, 'reaction', t, k === 'кот' ? 'stretch' : 'pet');
  if (k === 'ласка' && uid === env.TWITCH_OWNER_ID)
    return reply('KR-36 мурчит · ведущему XP не начисляется');
  if (k === 'топ')
    return reply(
      (await top(db, c))
        .slice(0, 3)
        .map((x) => x.user + ' ' + x.rep)
        .join(' · ') || 'Пока нет публичных профилей',
    );
  const e = await currentEvent(db, t);
  if (k === 'событие')
    return reply(
      e?.state === 'active' ? e.name + ' ' + e.score + '/' + e.goal : 'Сейчас нет активной задачи',
    );
  if (k === 'регистрация') await register(uid, b.login);
  const w = await wallet(db, uid);
  if (!w) return reply('Войди через Twitch или подтверди привязку у владельца · ' + site);
  if (k === 'регистрация') return reply('Пропуск активен');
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
      if (k === 'эксперимент') {
        await beat(db, 'reaction', t, 'experiment');
        return {
          reply:
            '🧪 @' +
            b.login +
            ' | ' +
            r.label +
            ' | ' +
            (r.net >= 0 ? '+' : '') +
            r.net +
            ' XP' +
            (daily(w, c, t).settings.hud ? ' | Баланс: ' + r.xp + ' XP' : ''),
        };
      }
      return reply('Зачтено · +' + r.net + ' XP');
    } catch (err) {
      const reason = {
        OPT_IN: 'Сначала изучи шансы и разреши участие в профиле · ' + site + '#settings7',
        BALANCE: 'Для эксперимента нужно минимум ' + c.experiment.min_balance_xp + ' XP',
        COOLDOWN: 'Достигнут лимит или ещё идёт перезарядка',
        INACTIVE: 'Сейчас нет активного события',
        CONTRIBUTED: 'Вклад уже учтён',
        ANSWER: 'Проверь ответ для события',
        DISABLED: 'Действие отключено в настройках сектора',
        READ_ONLY: 'Доступен только просмотр',
        DRIFT: 'Операции приостановлены до сверки балансов',
      }[err.code];
      if (!reason) throw err;
      return reply(reason);
    }
  }
  const d = daily(w, c, t),
    lv = level(w.life),
    rank = ranks[Math.min(19, lv - 1)],
    balance = w.xp + ' XP · ' + w.kr + ' Kr-36';
  const cards = {
    профиль: rank + ' · ур. ' + lv + ' · ' + balance,
    уровень: rank + ' · ' + lv + ' · ' + w.life + ' / ' + (levels[lv] || 'MAX'),
    баланс: balance,
    достижения:
      d.grants.length +
      ' / ' +
      badges.length +
      ' · архив ' +
      (d.legacy?.length || 0) +
      (d.grants.length ? ' · ' + d.grants.slice(-3).join(', ') : ''),
    кот: 'Доверие ' + d.trust + ' / 100 · ' + (d.trust >= 60 ? 'Дружелюбен' : 'Любопытен'),
    задания:
      c.quests
        .slice(0, 4)
        .filter((_, i) => !d.day.quests.includes(i))
        .slice(0, 3)
        .join(' · ') || 'Смена завершена',
    коллекция:
      Object.keys(d.inventory).length + '/30 · ' + (c.catalog[d.lastItem]?.name || 'Пока пусто'),
  };
  if (!d.settings.hud || w.banned) {
    const hints = {
      профиль: 'Профиль V7 · ранг по суммарному XP, смены и специализация',
      уровень: 'Уровень растёт с суммарным XP и сохраняется при тратах',
      баланс: 'Остатки ресурсов доступны в личном профиле',
      достижения: badges.length + ' достижений V7 · прежние награды в архиве профиля',
      кот: 'Кот KR-36 · !погладить для заботы, образцы за активность в чате',
      задания: 'Задания смены · ' + c.quests.slice(0, 4).join(' · '),
      коллекция: c.catalog.length + ' предметов · задания, синтез и события',
    };
    return reply(hints[k] + ' · Личные данные скрыты. Настройки показа ' + site + '#settings7');
  }
  const text = cards[k];
  if (!c.flags.overlay || !c.overlay.hud || !(await health(db, t)).obs) return reply(text);
  const picture = await one(
    db,
    'SELECT avatar FROM v7_sessions WHERE uid=? AND expires>? ORDER BY expires DESC LIMIT 1',
    uid,
    t,
  );
  const card = {
    avatar: picture?.avatar?.startsWith('https://static-cdn.jtvnw.net/') ? picture.avatar : null,
    name: b.login,
    title: k,
    text,
    progress: lv === 100 ? 1 : (w.life - levels[lv - 1]) / (levels[lv] - levels[lv - 1]),
  };
  const result = await queueCard(db, uid, k, t, card);
  return reply(text + (result.meta.changes ? ' · карточка в очереди' : ''));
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
  if (!b.online || !c.flags.overlay || c.overlay.pause) return { ...state, clear: true };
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
  return { ...state, hud, reaction, effect };
}
