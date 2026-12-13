// Deterministic, millisecond-based simulation shared by both renderers and D1 adjudication.
export const rules = 3,
  span = 12000,
  blocks = 20;
export const modes = ['Штатный', 'Форсаж', 'Критический'],
  colors = ['#00e2bf', '#ffab48', '#c18cff'];
export const mods = [
  'Ускорение',
  'Узкий сектор',
  'Жар',
  'Инверсия',
  'Двойная цель',
  'Медленное охлаждение',
  'Точная настройка',
];
export const phases = [
  'Запуск',
  'Активация',
  'Нестабильность',
  'Перегрузка',
  'Резонанс',
  'Сингулярность',
  'Аномалия',
];
export const phase = (n) => [10, 20, 30, 50, 75, 100].filter((v) => n >= v).length;
export const skins = [
  'Стандартный Kr-36',
  'Криогенный',
  'Плазменный',
  'Кристаллический',
  'Квантовый',
  'Индустриальный',
  'Пустотный',
  'Северное сияние',
  'Солнце сезона',
];
export const unlock = [1, 2, 4, 5, 8, 10, 15, 20, 21];
export const mastery = (n) => Math.min(20, 1 + Math.floor((n || 0) / 30));
export const title = (n) =>
  n >= 20
    ? 'Повелитель сингулярности'
    : n >= 15
      ? 'Специалист по аномалиям'
      : n >= 10
        ? 'Инженер реактора'
        : n >= 5
          ? 'Оператор ядра'
          : 'Стажёр реактора';
export const accuracy = (s) => Math.round((100 * s.hits) / Math.max(1, s.hits + s.misses));
export const initial = () => ({
  score: 0,
  combo: 0,
  max: 0,
  hits: 0,
  perfect: 0,
  series: 0,
  longest: 0,
  misses: 0,
  heat: 0,
  peak: 0,
  cooled: false,
  precise: 0,
  tight: 0,
  repeats: 0,
  interval: 0,
  pair: null,
  angle: 0,
  anchor: 0,
  elapsed: 0,
  over: false,
  last: -200,
});
export function mix(seed, n) {
  let x = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
// Integrate the velocity from the previous action, never multiply elapsed
// time by the new velocity. Each checkpoint carries the continuous beam angle.
export function sector(s, game, ms) {
  const { mode, seed, mod } = game,
    stamp = game.seq * span + ms;
  const level = Math.min(1, s.max / 110 + stamp / 600000);
  const advanced = s.max >= 100;
  const invert = mode === 2 || mod === 3 || s.max >= (mode ? 15 : 30);
  const period = advanced ? 3000 : 4000;
  const flip = Math.floor(ms / period);
  const reverse = invert && flip % 2 === 1;
  const speed = [0.46, 0.69, 0.9][mode] * (1 + 0.43 * level) * (mod === 0 ? 1.14 : 1);
  const surge = advanced ? 0.21 : mode || s.max >= 10 ? 0.14 : 0;
  const omega = (Math.PI * 2000) / period;
  const distanceAt = (x) => {
    const time = (invert ? period - Math.abs((x % (2 * period)) - period) : x) / 1000;
    return speed * (time - (surge * Math.sin(omega * time)) / omega);
  };
  const ray = s.angle + distanceAt(ms) - distanceAt(s.anchor - game.seq * span);
  const t = stamp / 1000,
    wave = mode === 2 || s.max >= (mode ? 6 : 18);
  const width = Math.max(
    [0.067, 0.052, 0.044][mode],
    [0.115, 0.086, 0.069][mode] *
      (1 - 0.32 * level) *
      (mod === 1 ? 0.82 : 1) *
      (wave ? 1 + 0.14 * Math.sin(4 * t) : 1),
  );
  const double =
    s.pair !== null ||
    ((mode > 0 || mod === 4 || s.max >= 20) && (s.combo + 1) % (advanced ? 4 : 6) === 0);
  const center = (mix(seed, s.hits + s.misses) % 10000) / 10000;
  const drift =
    mode || s.max >= 10 ? (advanced ? 0.054 : 0.032) * Math.sin(2.4 * t + center * 6) : 0;
  const target =
    s.pair === null ? center + drift : s.pair + 0.024 * Math.sin((stamp - s.last) * 0.003);
  const preview = target + (reverse ? -1 : 1) * 0.42;
  const distance = Math.abs(ray - target - Math.round(ray - target));
  const warning = [
    invert && ms % period >= period - 1000 ? 'Разворот' : '',
    double ? (s.pair === null ? 'Дубль 1/2' : 'Дубль 2/2') : '',
    surge && Math.cos((omega * ms) / 1000) < -0.2 ? 'Ускорение' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    ray,
    target,
    preview,
    width,
    distance,
    reverse,
    warning,
    double,
    ready: stamp - s.last >= 150,
  };
}
export function checkpoint(s, g) {
  s.angle = sector(s, g, span).ray % 1;
  s.anchor = (g.seq + 1) * span;
}
export function hit(s, g, ms) {
  const stamp = g.seq * span + ms;
  if (s.over || !Number.isInteger(ms) || ms < 0 || ms > span || stamp - s.last < 150) return false;
  const { distance, width, double, preview, ray } = sector(s, g, ms);
  const second = s.pair !== null;
  s.pair = null;
  const gap = stamp - s.last;
  if (s.last >= 0 && gap < 205) s.tight++;
  if (Math.abs(gap - s.interval) <= 2) s.repeats++;
  s.interval = gap;
  s.angle = ray;
  s.anchor = stamp;
  s.last = stamp;
  let message;
  if (distance <= width) {
    const exact = distance <= width * (g.mod === 6 ? 0.18 : 0.32);
    if (double && !second) s.pair = preview;
    s.combo++;
    s.hits++;
    s.max = Math.max(s.max, s.combo);
    s.series = exact ? s.series + 1 : 0;
    s.longest = Math.max(s.longest, s.series);
    if (exact) s.perfect++;
    if (distance < 0.002) s.precise++;
    s.heat = Math.max(0, s.heat - (g.mod === 5 ? 1 : exact ? 10 : 3));
    const resonance = s.series >= 3;
    s.score +=
      (exact ? 150 : 100) * (second ? 2 : 1) + (resonance ? 50 : 0) + 5 * Math.min(s.combo, 30);
    message = second
      ? 'Двойной импульс ×2'
      : s.pair !== null
        ? 'Попади во вторую дугу'
        : resonance
          ? 'Резонанс'
          : exact
            ? 'Идеально'
            : 'Успешно';
  } else {
    s.misses++;
    s.combo = s.series = 0;
    const critical = distance > 0.38;
    s.heat = Math.min(
      100,
      s.heat + [20, 31, 44][g.mode] + (critical ? 16 : 0) + (g.mod === 2 ? 12 : 0),
    );
    s.peak = Math.max(s.peak, s.heat);
    message = critical ? 'Критический промах' : 'Промах';
    if ((critical && g.mode === 2) || s.heat === 100) {
      s.over = true;
      message = 'Аварийная остановка';
    } else if (!s.cooled && s.heat >= 70) {
      s.heat -= 30;
      s.cooled = true;
      message = 'Аварийное охлаждение';
    }
  }
  return message;
}
export function replay(state, game, events, elapsed) {
  if (
    !Array.isArray(events) ||
    events.length > 81 ||
    !Number.isInteger(elapsed) ||
    elapsed < 0 ||
    elapsed > span
  )
    return null;
  const s = { ...state };
  for (const t of events) if (t > elapsed || !hit(s, game, t)) return null;
  if (elapsed === span) checkpoint(s, game);
  s.elapsed = game.seq * span + elapsed;
  return s;
}
