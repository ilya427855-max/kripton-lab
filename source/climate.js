const key = 'kripton_lab_winter_settings_v3',
  reduced = matchMedia('(prefers-reduced-motion: reduce)'),
  button = /** @type {HTMLButtonElement} */ (document.getElementById('weather')),
  canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('flakes'));
export const prefs = { snow: !reduced.matches, theme: 'auto', motion: true, sound: false };
let raf,
  last = 0,
  intensity = 42,
  allowed = true,
  custom = false,
  sound;
try {
  const saved = localStorage.getItem(key);
  if (saved) {
    Object.assign(prefs, JSON.parse(saved));
    custom = true;
  } else if (localStorage.getItem('kripton_lab_snow_v2') === 'off') {
    prefs.snow = false;
    custom = true;
  }
} catch {}
export function play(name) {
  if (!prefs.sound || document.hidden) return;
  sound?.pause();
  sound = new Audio(new URL('./' + name + '.wav', import.meta.url).href);
  sound.volume = 0.15;
  sound.play().catch(() => {});
}
export function save() {
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
    custom = true;
  } catch {}
  if (!prefs.sound) sound?.pause();
  weather();
}
export function weather(cfg) {
  if (cfg) {
    allowed = cfg.flags.snow !== false;
    intensity = cfg.snow?.intensity || 42;
    if (!custom && cfg.snow?.theme) prefs.theme = cfg.snow.theme;
  }
  cancelAnimationFrame(raf);
  const root = document.documentElement,
    calm = !prefs.motion || reduced.matches,
    winter =
      prefs.theme === 'winter' ||
      (prefs.theme === 'auto' && [0, 1, 11].includes(new Date().getMonth()));
  root.dataset.kr36Theme = winter ? 'winter' : 'standard';
  root.dataset.calm = String(calm);
  const enabled = prefs.snow && allowed;
  button.setAttribute('aria-pressed', String(enabled));
  button.disabled = !allowed;
  button.setAttribute('aria-label', enabled ? 'Выключить снег' : 'Включить снег');
  button.title = enabled ? 'Выключить снег' : 'Включить снег';
  canvas.hidden = true;
  canvas.width = canvas.height = 0;
  if (!enabled || document.hidden) return;
  const width = innerWidth,
    height = innerHeight;
  canvas.hidden = false;
  const d = Math.min(1.5, devicePixelRatio);
  canvas.width = width * d;
  canvas.height = height * d;
  const ctx = canvas.getContext('2d');
  ctx.scale(d, d);
  ctx.fillStyle = '#bcf3ff92';
  function draw(time) {
    if (!time || time - last > 48) {
      last = time;
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < Math.min(110, (intensity * width) / 800); i++) {
        const x = (i * 199.1 + width + 16 * Math.sin(time / 2600 + i)) % width,
          y = (i * 67 + time * (0.011 + 0.003 * (i % 5))) % height;
        ctx.beginPath();
        ctx.arc(x, y, 0.65 + (i % 5) * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!calm) raf = requestAnimationFrame(draw);
  }
  draw(0);
}
button.onclick = () => {
  prefs.snow = !prefs.snow;
  const toggle = document.getElementById('snow-toggle');
  if (toggle instanceof HTMLInputElement) toggle.checked = prefs.snow;
  save();
};
reduced.onchange = () => weather();
addEventListener('resize', () => weather());
document.addEventListener('visibilitychange', () => weather());
weather();
