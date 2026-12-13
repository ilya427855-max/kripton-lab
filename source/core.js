// Deterministic, millisecond-based simulation shared by both renderers and D1 adjudication.
export const rules = 2,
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
export function sector(s, game, ms) {
  const { mode, seed, mod } = game,
    p = phase(s.combo),
    count = s.hits + s.misses,
    previous = s.last < game.seq * span ? 0 : s.last - game.seq * span;
  const reverse = (mode === 2 || mod === 3 || p >= 3) && Math.floor(ms / 4000) % 2 === 1;
  const wave = mode > 0 || p > 0;
  const speed = [0.48, 0.7, 0.92][mode] * (1 + p * 0.06) * (mod === 0 ? 1.18 : 1);
  const time = ms / 1000;
  const turns = (reverse ? 8 - time : time) + (wave ? 0.055 * Math.sin(Math.PI * time) : 0);
  const ray = turns * speed;
  const width =
    [0.112, 0.088, 0.068][mode] *
    (1 - p * 0.042) *
    (mod === 1 ? 0.8 : 1) *
    (mode === 2 || p > 1 ? 1 + 0.1 * Math.sin(4 * time) : 1);
  const double = (mode > 0 || mod === 4 || p >= 2) && s.combo % 6 === 5;
  const target = (mix(seed, count) % 5000) / 10000 + 0.25;
  const distance = Math.abs(((ray - target + 20.5) % 1) - 0.5);
  const warning =
    (mode === 2 || mod === 3 || p >= 3) && ms % 4000 > 3000
      ? 'Смена направления'
      : double
        ? 'Двойной импульс'
        : wave
          ? 'Пульсация'
          : '';
  return {
    ray,
    target,
    width,
    distance,
    reverse,
    warning,
    double,
    ready: previous === 0 || ms - previous >= 150,
  };
}
export function hit(s, g, ms) {
  const stamp = g.seq * span + ms;
  if (s.over || !Number.isInteger(ms) || ms < 0 || ms > span || stamp - s.last < 150) return false;
  const { distance, width, double } = sector(s, g, ms);
  s.last = stamp;
  let message;
  if (distance <= width) {
    const exact = distance <= width * (g.mod === 6 ? 0.18 : 0.32);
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
      (exact ? 150 : 100) * (double ? 2 : 1) + (resonance ? 50 : 0) + 5 * Math.min(s.combo, 30);
    message = resonance ? 'Резонанс' : exact ? 'Идеально' : double ? 'Двойной импульс' : 'Успешно';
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
  s.elapsed = game.seq * span + elapsed;
  return s;
}
