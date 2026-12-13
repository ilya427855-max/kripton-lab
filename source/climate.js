const key = 'kripton_lab_winter_settings_v3',
  reduced = matchMedia('(prefers-reduced-motion: reduce)'),
  button = /** @type {HTMLButtonElement} */ (document.getElementById('weather')),
  canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('flakes'));
export const prefs = {
  snow: !reduced.matches,
  theme: 'auto',
  motion: true,
  sound: false,
  volume: 0.15,
  fx: 0.8,
};
let raf = 0,
  last = 0,
  intensity = 42,
  allowed = true,
  sound,
  theme = 'auto',
  width = 0,
  height = 0,
  scale = 0;
const points = [];
try {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  for (const name of Object.keys(prefs))
    if (typeof saved[name] === typeof prefs[name]) prefs[name] = saved[name];
  if (typeof saved.snow !== 'boolean' && localStorage.getItem('kripton_lab_snow_v2') === 'off')
    prefs.snow = false;
} catch {}
export function silence() {
  sound?.pause();
}
export function play(name) {
  if (!prefs.sound || document.hidden) return;
  silence();
  sound = new Audio(new URL('./' + name + '.wav', import.meta.url).href);
  sound.volume = Math.min(0.4, Math.max(0, prefs.volume));
  sound.play().catch(() => {});
}
export function save() {
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch {}
  if (!prefs.sound) silence();
  weather();
}
function tick(time) {
  raf = 0;
  if (document.hidden || canvas.hidden) return;
  if (!last || time - last >= 30) {
    const dt = last ? Math.min(0.08, (time - last) / 1000) : 0;
    last = time;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    const gentle = document.documentElement.dataset.calm === 'true';
    for (const p of points) {
      p.phase += dt * 0.76;
      p.y += dt * p.speed * (gentle ? 0.53 : 1);
      p.x += Math.sin(p.phase) * p.drift * dt;
      if (p.y > height + 6) {
        p.y = -6;
        p.x = Math.random() * width;
      }
      if (p.x < -6) p.x = width + 6;
      if (p.x > width + 6) p.x = -6;
      ctx.globalAlpha = p.alpha * (gentle ? 0.75 : 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      if (p.size > 3) {
        ctx.strokeStyle = p.color;
        ctx.beginPath();
        for (let n = 0; n < 6; n++) {
          const a = (n * Math.PI) / 3;
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + 5 * Math.cos(a), p.y + 5 * Math.sin(a));
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  raf = requestAnimationFrame(tick);
}
export function weather(cfg) {
  if (cfg) {
    allowed = !!cfg.flags.snow;
    intensity = cfg.snow?.intensity ?? 42;
    theme = cfg.snow?.theme || 'auto';
  }
  const root = document.documentElement,
    winter =
      theme === 'winter' ||
      (theme === 'auto' &&
        (prefs.theme === 'winter' ||
          (prefs.theme === 'auto' && [0, 1, 11].includes(new Date().getMonth()))));
  root.dataset.kr36Theme = winter ? 'winter' : 'standard';
  root.dataset.calm = String(!prefs.motion || reduced.matches);
  const enabled = allowed && prefs.snow;
  const label = !allowed
    ? 'Снег временно недоступен'
    : enabled
      ? 'Выключить снег'
      : 'Включить снег';
  button.setAttribute('aria-pressed', String(enabled));
  button.disabled = !allowed;
  button.setAttribute('aria-label', label);
  button.title = label;
  const toggle = document.getElementById('snow-toggle');
  if (toggle instanceof HTMLInputElement) {
    toggle.checked = enabled;
    toggle.disabled = !allowed;
  }
  if (!enabled || document.hidden) {
    cancelAnimationFrame(raf);
    raf = last = 0;
    canvas.hidden = true;
    canvas.width = canvas.height = 0;
    if (document.hidden) silence();
    return;
  }
  const d = Math.min(1.5, devicePixelRatio);
  if (canvas.hidden || width !== innerWidth || height !== innerHeight || scale !== d) {
    for (const p of points) {
      p.x *= innerWidth / width;
      p.y *= innerHeight / height;
    }
    width = innerWidth;
    height = innerHeight;
    scale = d;
    canvas.width = width * d;
    canvas.height = height * d;
    canvas.hidden = false;
    canvas.getContext('2d').setTransform(d, 0, 0, d, 0, 0);
  }
  const count = Math.round(
    width < 700
      ? Math.min(35, Math.max(18, intensity * 0.7))
      : Math.min(90, Math.max(45, (intensity * width) / 850)),
  );
  while (points.length < count) {
    const r = Math.random();
    points.push({
      x: Math.random() * width,
      y: Math.random() * height,
      phase: Math.random() * 6.28,
      speed: 15 + 40 * r,
      drift: 3 + 9 * Math.random(),
      size: r > 0.96 ? 3.2 : 1 + 1.6 * r,
      alpha: 0.23 + 0.4 * Math.random(),
      color: r > 0.6 ? '#f8feff' : '#bceaff',
    });
  }
  points.length = count;
  if (!raf) raf = requestAnimationFrame(tick);
}
button.onclick = () => {
  prefs.snow = !prefs.snow;
  save();
};
reduced.onchange = () => weather();
addEventListener('resize', () => weather());
document.addEventListener('visibilitychange', () => weather());
weather();
