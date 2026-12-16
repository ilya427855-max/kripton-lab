import base from './balance.json' with { type: 'json' };
import { exactLuck, maximumLoss, luckEdition } from './luck.js';
export const levels = [...base.level_thresholds_1_10];
while (levels.length < 100) levels.push(levels.at(-1) + 800 + 100 * (levels.length - 10));
export const level = (x) => levels.filter((t) => x >= t).length;
export const ranks =
  'Стажёр|Лаборант|Младший техник|Техник ядра|Инженер реактора|Старший инженер|Научный сотрудник|Специалист спектра|Оператор распада|Ведущий физик|Начальник смены|Куратор сектора|Главный технолог|Комиссар безопасности|Архитектор барьера|Магистр излучения|Хранитель изотопа|Заместитель директора|Директор комплекса|Верховный Архитектор Сингулярности'.split(
    '|',
  );
export const specialties = ['Инженер', 'Исследователь', 'Биолог', 'Архивариус', 'Оператор'];
const sets = ['Зима', 'Реактор', 'Исследователь', 'Кот', 'Сектор 36', 'Архив'];
const names =
  'Иней Снежинка Север Сугроб Оттепель Катушка Искра Ядро Электрон Турбина Линза Колба Микроскоп Зонд Дневник Усы Мурчание След Клубок Мята Шлюз Пропуск Сектор Антенна Спектр Свиток Ключ Печать Чертёж Хроника'.split(
    ' ',
  );
const icons = Array.from('❆❅✵☃☂⊛✧⚛⊖✺◉⚗⌕⚙▤≋♫♧◍☘▣▧⬡⚡☄▥⚿✪▨◈');
const events = [
  'Утечка энергии',
  'Неизвестный сигнал',
  'Аномалия №36',
  'Перегрузка реактора',
  'Потерянный образец',
  'Зимний протокол',
  'Восстание кота',
  'Секретный сектор',
];
const effects = [
  'Погладить кота',
  'Нано-мята',
  'Импульс',
  'Боевая тревога',
  'Звуковая диверсия',
  'Заморозка',
  'Вторжение аномалии',
  'Протокол №36',
];
export const badges = Object.entries({
  days: [
    1, 2, 3, 5, 7, 10, 14, 21, 30, 36, 45, 60, 90, 100, 120, 150, 180, 200, 250, 300, 365, 500, 600,
    730,
  ],
  trust: [22, 26, 30, 36, 40, 50, 60, 70, 80, 90, 100],
  items: [1, 2, 3, 5, 8, 10, 12, 16, 20, 25, 30],
  events: [1, 2, 3, 5, 8, 10, 15, 20, 36, 50, 100],
  level: [2, 3, 5, 7, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90, 100],
  seasons: [1, 2, 3, 4],
  pets: [1, 5, 10, 20, 50, 100],
}).flatMap(([key, values]) =>
  values.map((n) => ({
    key,
    n,
    name:
      {
        days: 'Смены',
        trust: 'Доверие',
        items: 'Коллекционер',
        events: 'Участие',
        level: 'Уровень',
        seasons: 'Сезоны',
        pets: 'Забота',
      }[key] +
      ' · ' +
      n,
  })),
);
export const release = '7.2.0';
export const defaults = {
  ...base,
  attemptEdition: 'classic',
  version: '7.0.0',
  mode: 'maintenance',
  safe: true,
  flags: {
    capsule: false,
    experiment: false,
    pet: true,
    sample: true,
    chat: true,
    quest: true,
    events: true,
    achievements: true,
    shop: true,
    overlay: true,
    snow: true,
    leaderboards: true,
  },
  season: 'Зимний протокол',
  welcome: 'Сектор 36',
  snow: { default: true, intensity: 48, theme: 'auto' },
  overlay: {
    ...base.overlay,
    volume: 0.18,
    scale: 1,
    side: 'right',
    hud: true,
    catX: 48,
    catY: 28,
    catScale: 1,
    catSide: 'left',
    hudX: 28,
    hudY: 128,
    hudSeconds: 6,
    catVolume: 0.14,
    alertVolume: 0.16,
    showCat: true,
    alerts: true,
    chatEnabled: true,
    chatSeconds: 30,
    commands: false,
    bots: false,
    badges: true,
    avatars: false,
    timestamps: false,
    opacity: 0.84,
    fontSize: 20,
    spacing: 9,
    reverse: false,
    lines: 4,
    snow: false,
    mute: true,
    pause: false,
  },
  catalog: names.map((name, i) => ({
    name,
    icon: icons[i],
    set: sets[Math.floor(i / 5)],
    rarity: ['common', 'uncommon', 'rare', 'epic', 'legendary', 'anomalous'][i % 6],
    origin:
      i < 12 ? 'Бесплатные задания' : i < 20 ? 'Синтез' : i === 29 ? 'Секретный сектор' : 'События',
    description: 'Знак коллекции «' + sets[Math.floor(i / 5)] + '» №' + (1 + (i % 5)),
  })),
  recipes: Array.from({ length: 8 }, (_, i) => ({ item: i + 12, materials: 2 + i })),
  events: events.map((name, i) => ({ name, reward: 10 + i * 10, min: 1, max: 100, seconds: 1800 })),
  effects: base.effects.map((e, i) => ({ ...e, name: effects[i], enabled: true })),
  quests: [
    'Сообщение в чате',
    'Изучить образец',
    'Помочь событию',
    'Погладить кота',
    'Три смены',
    'Три дня заботы',
    'Два события',
    'Синтез предмета',
  ],
};
export function check(ok, code = 'INVALID', status = 400) {
  if (!ok) throw Object.assign(new Error(code), { code, status });
}
export const int = (x, min = 0, max = 2147483647) =>
  Number.isSafeInteger(x) && x >= min && x <= max;
export function validate(c) {
  check(c?.overlay);
  if (!Object.hasOwn(c, 'attemptEdition')) c.attemptEdition = 'classic';
  check(['classic', luckEdition].includes(c.attemptEdition));
  c.overlay = { ...defaults.overlay, ...c.overlay };
  const o = c.overlay;
  check(
    ['left', 'right'].includes(o.catSide) &&
      o.catScale >= 0.5 &&
      o.catScale <= 1.25 &&
      int(o.catX, 0, 1380) &&
      int(o.catY, 0, 615) &&
      int(o.hudX, 0, 1350) &&
      int(o.hudY, 0, 750) &&
      int(o.hudSeconds, 5, 8) &&
      o.catVolume <= 0.4 &&
      o.alertVolume <= 0.4 &&
      int(o.chatSeconds, 10, 120) &&
      o.opacity <= 1 &&
      int(o.fontSize, 14, 36) &&
      int(o.spacing, 1, 24) &&
      int(o.lines, 1, 8),
  );
  function shape(a, b, field = '') {
    check(typeof a === typeof b && a !== null);
    if (typeof b === 'object') {
      check(
        Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length,
      );
      for (const k of Object.keys(b)) shape(a[k], b[k], k);
    }
    if (typeof b === 'string')
      check(a.trim().length > 0 && a.length < 140 && !/[<>\x00-\x1f]/.test(a));
    if (typeof b === 'number')
      check(int(a, field === 'payout_xp' ? -250 : 0, 100000) || (a >= 0 && a <= 2 && Number.isFinite(a)));
  }
  shape(c, defaults);
  check(
    ['normal', 'degraded', 'maintenance'].includes(c.mode) &&
      ['auto', 'winter', 'standard'].includes(c.snow.theme) &&
      int(c.snow.intensity, 1, 100),
  );
  check(
    ['left', 'right'].includes(c.overlay.side) &&
      c.overlay.volume <= 0.4 &&
      c.overlay.scale >= 0.5 &&
      c.overlay.scale <= 1.25,
  );
  for (const k of ['activity', 'cat', 'level_thresholds_1_10', 'version'])
    check(JSON.stringify(c[k]) === JSON.stringify(defaults[k]));
  for (const k of ['queue_cap', 'profile_queue_cap', 'profile_ttl_seconds'])
    check(c.overlay[k] === defaults.overlay[k]);
  check(['Europe/Moscow', 'UTC'].includes(c.timezone));
  const stats = {};
  for (const k of ['capsule', 'experiment']) {
    const g = c[k];
    const luck = g.cost_xp === 0;
    check(luck === (c.attemptEdition === luckEdition));
    check(
      (luck ? exactLuck(g, k) : int(g.cost_xp, 1, 1000)) &&
        int(g.min_balance_xp, Math.max(250, g.cost_xp)) &&
        int(g.daily_cap, 1, base[k].daily_cap) &&
        int(g.cooldown_seconds, base[k].cooldown_seconds),
    );
    let sum = 0,
      ev = 0,
      loss = 0;
    g.outcomes.forEach((o, i) => {
      check(
        o.id === base[k].outcomes[i].id &&
          int(o.weight_bps, 1, 10000) &&
          int(o.payout_xp, luck ? -maximumLoss(k) : 0, 10000),
      );
      sum += o.weight_bps;
      ev += o.weight_bps * o.payout_xp;
      if (o.payout_xp < g.cost_xp) loss += o.weight_bps;
    });
    check(sum === 10000 && (!luck || ev === 20 * sum));
    stats[k] = {
      payout: ev / 10000,
      net: ev / 10000 - g.cost_xp,
      rtp: luck ? null : ev / 100 / g.cost_xp,
      loss: loss / 100,
    };
  }
  c.effects.forEach((e, i) =>
    check(
      e.id === base.effects[i].id &&
        int(e.price_kr36, 0, 100) &&
        e.duration_seconds === base.effects[i].duration_seconds &&
        int(e.global_cooldown_seconds, base.effects[i].global_cooldown_seconds),
    ),
  );
  c.recipes.forEach((r, i) => check(r.item === 12 + i && int(r.materials, 1, 100)));
  for (const e of c.events)
    check(
      int(e.reward, 10, 100) &&
        int(e.min, 1, 100) &&
        int(e.max, e.min, 1000) &&
        int(e.seconds, 60, 86400),
    );
  return stats;
}
export function draw(random = () => crypto.getRandomValues(new Uint32Array(1))[0]) {
  let n;
  do {
    n = random();
  } while (n >= 4294960000);
  return n % 10000;
}
export function outcome(g, n) {
  check(int(n, 0, 9999));
  return g.outcomes.find((o) => (n -= o.weight_bps) < 0);
}
export function dateKeys(now, timezone) {
  const dt = new Date((now + (timezone === 'UTC' ? 0 : 10800)) * 1000);
  const day = dt.toISOString().slice(0, 10);
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return [day, dt.toISOString().slice(0, 10)];
}
