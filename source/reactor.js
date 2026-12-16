import {
  rules,
  span,
  blocks,
  checkpoint,
  initial,
  sector,
  hit,
  phase,
  phases,
  colors,
  accuracy,
  modes,
  mods,
  skins,
  unlock,
  mastery,
  title,
  mix,
} from './core.js';
const tau = Math.PI * 2;
function draw(ctx, g, s, ms, skin, fx, pulse) {
  const { ray, target, width, reverse, double, preview, ready } = sector(s, g, ms),
    p = phase(s.combo),
    t = ms / 1000;
  const color = colors[g.mode],
    accent =
      [
        '#00d1b2',
        '#9eeeff',
        '#ff7590',
        '#cedcff',
        '#2bc2ff',
        '#ffbc60',
        '#ae87ff',
        '#78ffbd',
        '#ffe486',
      ][skin] || color;
  const arc = (r, start, end, c, w) => {
    ctx.beginPath();
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.arc(0, 0, r, tau * start, tau * end);
    ctx.stroke();
  };
  const line = (r, a, b, c, w = 1) => {
    ctx.beginPath();
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    const x = Math.cos(tau * a),
      y = Math.sin(tau * a);
    ctx.moveTo(r * x, r * y);
    ctx.lineTo(b * x, b * y);
    ctx.stroke();
  };
  const glow = (radius, a, b) => {
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    light.addColorStop(0, a);
    light.addColorStop(1, b);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, tau);
    ctx.fill();
  };
  ctx.setTransform(
    ctx.canvas.width / 360,
    0,
    0,
    ctx.canvas.height / 360,
    ctx.canvas.width / 2,
    ctx.canvas.height / 2,
  );
  ctx.clearRect(-180, -180, 360, 360);
  glow(180, '#0a3260', '#07142800');
  ctx.save();
  ctx.globalAlpha = fx;
  for (let j = 0; j < 3; j++) {
    const a = (j % 2 ? 1 : -1) * t * (0.016 + 0.012 * j) + 0.1 * j;
    for (let i = 0; i < 6; i++)
      arc(
        104 - j * 10,
        i / 6 + a,
        i / 6 + a + 0.115,
        j === 0 ? accent + 'aa' : '#3677ad',
        j === 1 ? 5 : 2,
      );
  }
  for (let i = 0; i < 70; i++) line(156, i / 70, i % 5 ? 159 : 165, i % 5 ? '#375574' : color, 1.5);
  for (let j = 0; j < 28; j++) {
    const a = j * 0.618 + t * 0.024,
      r = 56 + ((j * 17 + t * 17) % 55);
    line(r, a, r + 1.7, accent, 2);
  }
  ctx.restore();
  arc(133, 0, 1, '#081121', 30);
  arc(133, 0, 1, '#203958', 21);
  arc(134, 0, 1, '#4c7896', 1);
  ctx.shadowBlur = 14 * fx;
  ctx.shadowColor = color;
  if (double && s.pair === null) {
    ctx.setLineDash([4, 4]);
    arc(116, preview - width, preview + width, '#ffdc86', 5);
    ctx.setLineDash([]);
  }
  if (s.series >= 3) arc(151, 0, 1, '#ffdc86', 2);
  arc(133, target - width, target + width, color, 21);
  arc(
    133,
    target - width * (g.mod === 6 ? 0.18 : 0.32),
    target + width * (g.mod === 6 ? 0.18 : 0.32),
    '#e6f7f5',
    21,
  );
  for (const n of [-1, 1]) line(115, target + n * width, 151, '#fff', 2);
  ctx.shadowColor = '#fff';
  line(74, ray, 154, ready ? '#e6f7f5' : '#7587af', 4);
  line(105, ray, 151, '#fff', 2);
  ctx.shadowBlur = 0;
  arc(170, -0.25, -0.25 + s.heat / 100, s.heat >= 70 ? '#ff605b' : '#ffac42', 4);
  ctx.save();
  ctx.globalAlpha = 0.65 + fx * 0.35;
  glow(73 + p + Math.sin(t * 5) * 3 * fx, accent + '96', '#00244700');
  arc(59, 0, 1, accent, 1.5);
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i * tau) / 3 + t * 0.32 * fx);
    ctx.scale(1, 0.52);
    arc(72, 0, 1, accent + '99', 2);
    ctx.restore();
  }
  glow(48, '#081826', '#06142cee');
  ctx.restore();
  ctx.fillStyle = '#e6f7f5';
  ctx.textAlign = 'center';
  ctx.font = 'bold 29px system-ui';
  ctx.fillText('×' + s.combo, 0, 6);
  ctx.fillStyle = color;
  ctx.font = 'bold 12px system-ui';
  ctx.fillText(reverse ? '◀ ◀' : '▶ ▶', 0, 27);
  const age = performance.now() - pulse;
  if (age < 400 && fx) {
    ctx.globalAlpha = 1 - age / 400;
    arc(63 + age * 0.25, 0, 1, color, 3);
    for (let j = 0; j < 24; j++) line(50 + age * 0.23, j / 24, 60 + age * 0.29, accent, 2);
    ctx.globalAlpha = 1;
  }
}
const node = (a, tag, text = '', cls = '') => {
  const b = document.createElement(tag);
  b.textContent = text;
  b.className = cls;
  a.append(b);
  return b;
};
function button(a, label, fn, cls = '') {
  const b = node(a, 'button', label, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
const copy = (a, s) => node(a, 'p', s);
const when = (t) => new Date(t * 1000).toLocaleDateString('ru-RU');
const choice = (a, label, options, fn, i = 0) => {
  const b = node(a, 'select');
  b.setAttribute('aria-label', label);
  for (const s of options) node(b, 'option', s);
  b.selectedIndex = i;
  b.onchange = () => fn(b.selectedIndex);
  return b;
};
let lastHistory = 'ranked',
  rival,
  mode = 0;
export function mountCore(host, opt) {
  const root = node(host, 'section', '', 'rx'),
    nav = node(root, 'div', '', 'rx-nav'),
    body = node(root, 'div', '', 'rx-body');
  const { call, signed, login, compact, settings } = opt;
  const reduce =
    matchMedia('(prefers-reduced-motion: reduce)').matches || settings.motion === false;
  let disposed = false,
    visit = 0,
    data,
    tab = opt.tab || 'game',
    raf = 0,
    busy = false,
    playing = false,
    ranked = false,
    g,
    s,
    start,
    events = [],
    pulse = -1000,
    view,
    context,
    interval,
    hidden = false;
  const stop = () => {
    cancelAnimationFrame(raf);
    clearInterval(interval);
    playing = false;
    context?.close().catch(() => {});
    context = null;
  };
  const visible = () => {
    cancelAnimationFrame(raf);
    if (!hidden && !document.hidden && playing && !busy && !view.fire.disabled)
      raf = requestAnimationFrame(loop);
  };
  const visibility = (e) => {
    root.classList.toggle('rx-paused', !e.detail);
    hidden = !e.detail;
    visible();
  };
  document.addEventListener('visibilitychange', visible);
  document.addEventListener('rxvisible', visibility);
  const tone = (ok) => {
    if (!settings.sound || !window.AudioContext) return;
    try {
      context ??= new AudioContext();
      const o = context.createOscillator(),
        a = context.createGain(),
        t = context.currentTime;
      o.frequency.value = ok ? 622 : 196;
      a.gain.setValueAtTime(Math.min(0.07, settings.volume * 0.22), t);
      a.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(a).connect(context.destination);
      o.start();
      o.stop(t + 0.17);
    } catch {}
  };
  const go = (k) => {
    if (playing || busy) return;
    if (opt.navigate && k !== tab) return opt.navigate(k);
    tab = k;
    load();
  };
  function navigation() {
    nav.replaceChildren();
    const items = compact
      ? { game: 'Игра', top: 'Топ', daily: 'Испытания', profile: 'Профиль' }
      : {
          game: 'Игра',
          top: 'Топ',
          daily: 'Аномалия дня',
          collective: 'Общее ядро',
          mastery: 'Мастерство',
          collection: 'Оболочки',
          history: 'История',
        };
    for (const [k, name] of Object.entries(items))
      button(nav, name, () => go(k), tab === k ? 'chosen' : '');
  }
  async function load() {
    stop();
    busy = false;
    const revision = ++visit;
    navigation();
    body.replaceChildren();
    copy(body, 'Соединяемся с реактором…');
    try {
      data = await call('state');
      if (disposed || visit !== revision) return;
      if (data.rules !== rules || (signed && !data.linked)) throw Error();
      body.replaceChildren();
      if (tab === 'top') return leaderboard();
      if (tab === 'history') return history();
      if (tab === 'collective') return community();
      if (['profile', 'mastery', 'collection'].includes(tab)) return profile();
      if (tab === 'daily') mode = 0;
      lobby();
    } catch {
      if (disposed || visit !== revision) return;
      data = null;
      body.replaceChildren();
      copy(
        body,
        signed
          ? 'Не удалось подтвердить профиль. Восстанови связь для записи игры.'
          : 'Связь недоступна. Тренировка работает без записи результата.',
      );
      button(body, 'Повторить подключение', load);
      if (!signed && tab !== 'daily') lobby();
    }
  }
  function lobby() {
    if (data?.active) {
      const { id, seq, state } = data.active,
        resumes = state.resumes;
      copy(
        body,
        (state.practice ? 'Тренировка' : 'Зачёт') +
          ' · ' +
          (data.active.mod >= 0 ? 'Аномалия дня' : modes[data.active.mode]) +
          ' · ' +
          state.score +
          ' очков · этап ' +
          (seq + 1),
      );
      if (resumes < 3 && (data.allowed || state.practice)) {
        copy(
          body,
          'Продолжи с последнего подтверждённого этапа. Другая вкладка потеряет управление.',
        );
        button(body, 'Продолжить', () => begin(!state.practice, { id, seq, resumes }), 'rx-fire');
      } else copy(body, 'Продолжить эту попытку уже нельзя.');
      button(body, 'Завершить без зачёта', async () => {
        try {
          await call('cancel', { id, seq, resumes });
          load();
        } catch {
          copy(body, 'Открой исходную вкладку или дождись окончания попытки.');
          button(body, 'Проверить', load);
        }
      });
      return;
    }
    const daily = tab === 'daily';
    const head = node(body, 'div', '', 'rx-hud');
    node(head, 'strong', daily ? 'Аномалия дня' : 'REACTOR · Kr-36');
    const sound = button(head, settings.sound ? 'Звук вкл' : 'Без звука', () => {
      settings.sound = !settings.sound;
      sound.textContent = settings.sound ? 'Звук вкл' : 'Без звука';
      opt.save?.();
      tone(true);
    });
    if (compact) {
      const snow = button(head, 'Снег', () => {
        settings.snow = !settings.snow;
        root.classList.toggle('rx-winter', settings.snow);
        snow.setAttribute('aria-pressed', String(settings.snow));
        opt.save?.();
      });
      root.classList.toggle('rx-winter', !!settings.snow);
      snow.setAttribute('aria-pressed', String(!!settings.snow));
      const volume = node(head, 'input');
      volume.type = 'range';
      volume.setAttribute('aria-label', 'Громкость');
      volume.min = '0';
      volume.max = '.4';
      volume.step = '.02';
      volume.value = settings.volume;
      volume.oninput = () => (settings.volume = Number(volume.value));
    }
    if (daily) copy(body, mods[data.mod] + ' · ' + data.day + ' · штатный режим');
    else {
      const row = node(body, 'div', '', 'rx-nav');
      modes.forEach((name, i) =>
        button(
          row,
          name,
          () => {
            mode = i;
            rival = null;
            body.replaceChildren();
            lobby();
          },
          i === mode ? 'chosen' : '',
        ),
      );
    }
    const preview = node(body, 'canvas', '', 'rx-core idle');
    preview.width = preview.height = 480;
    draw(
      preview.getContext('2d'),
      { mode, seed: 42, mod: -1, seq: 0 },
      initial(),
      160,
      data?.profile.skin || 0,
      1,
      -500,
    );
    copy(
      body,
      [
        'Спокойный ход · широкая цель',
        'Ускорение · двойные импульсы',
        'Инверсия · дальний промах остановит ядро',
      ][mode],
    );
    if (rival && rival.mode === mode && !daily)
      copy(body, 'Соперник · ' + rival.login + ' · ' + rival.score);
    const allowed =
      data?.allowed && signed && data.linked && data.rules === rules && data.modes & (1 << mode);
    if (allowed) button(body, 'Играть в зачёт', () => begin(true), 'rx-fire');
    if (!signed || (data.playable && data.modes & (1 << mode)))
      button(body, 'Тренировка', () => begin(false), allowed ? '' : 'rx-fire');
    if (!signed && login && (!compact || data))
      button(body, compact ? 'Связать Twitch ID' : 'Войти через Twitch', login);
    else if (!allowed) copy(body, 'Зачёт временно недоступен.');
    copy(
      body,
      (signed ? 'Тренировка в личной истории, без наград. ' : 'Гостевая тренировка без записи. ') +
        (allowed && data.rewards
          ? 'За 5 попаданий +1 XP, до 5 XP и 30 мастерства в день. Kr-36 не выдаются.'
          : 'Без списаний XP и Kr-36.'),
    );
    const help = node(body, 'details');
    node(help, 'summary', 'Как играть и получать награды');
    copy(
      help,
      'Нажми «Стабилизировать» или пробел на светлой дуге. Центр охлаждает ядро. Три идеальных попадания дают резонанс, при двойном импульсе попади дважды подряд. Пунктир отмечает вторую цель. Следи за стрелкой и предупреждением о развороте. После перегрева игра закончится. Один раз сработает аварийное охлаждение. Фазы меняются на 10, 20, 30, 50, 75 и 100 комбо.',
    );
    copy(
      help,
      'Попытка до четырёх минут. Зачёт от одной секунды и одного попадания. Один балл мастерства за три попадания, до шести за игру. В аномалии первые пять комбо за день дают ещё четыре балла. При обрыве связи вернись в течение двух минут. Доступно три восстановления. Смена дня в полночь по Москве.',
    );
    if (daily && compact) community();
  }
  async function begin(real, resume, daily = tab === 'daily') {
    if (busy || disposed) return;
    busy = true;
    ranked = real;
    try {
      g = resume
        ? await call('resume', resume)
        : signed
          ? await call('start', { mode, daily, rules, practice: !real, nonce: crypto.randomUUID() })
          : {
              mode,
              mod: daily ? data.mod : -1,
              seed: daily ? data.seed : Math.floor(Math.random() * 1e9),
              seq: 0,
              state: initial(),
            };
      if (disposed) return;
      mode = g.mode;
      playing = true;
      busy = false;
      body.replaceChildren();
      nav.replaceChildren();
      const hud = node(body, 'div', '', 'rx-hud');
      node(hud, 'strong', modes[mode]);
      const points = node(hud, 'strong'),
        heat = node(hud, 'span');
      const canvas = node(body, 'canvas', '', 'rx-core');
      canvas.width = canvas.height = 600;
      canvas.setAttribute('aria-label', 'Луч и зона стабилизации');
      const status = node(body, 'div', '', 'rx-hud'),
        phaseLabel = node(status, 'span'),
        warning = node(status, 'strong');
      const info = node(body, 'div', 'Нажми, когда луч внутри дуги', 'rx-info');
      info.setAttribute('aria-live', 'polite');
      const fire = button(
        body,
        'Стабилизировать',
        (e) => {
          if (!e.detail) strike();
        },
        'rx-fire',
      );
      canvas.onpointerdown = fire.onpointerdown = (e) => {
        if (e.isPrimary && e.button === 0) {
          e.preventDefault();
          strike();
        }
      };
      const end = button(body, 'Завершить попытку', () => send(true));
      view = { ctx: canvas.getContext('2d'), points, heat, info, phaseLabel, warning, end, fire };
      next();
    } catch {
      busy = false;
      if (!disposed) {
        copy(body, 'Не удалось начать. Проверь состояние попытки.');
        button(body, 'Обновить', load);
      }
    }
  }
  function next() {
    events = [];
    s = { ...g.state };
    start = performance.now();
    busy = false;
    view.fire.disabled = view.end.disabled = false;
    visible();
  }
  function strike() {
    if (!playing || busy || view.fire.disabled || hidden || document.hidden) return;
    const t = Math.floor(performance.now() - start);
    if (t >= span) return;
    const message = hit(s, g, t);
    if (!message) return;
    events.push(t);
    view.info.textContent = message;
    pulse = performance.now();
    tone(!!s.combo);
    if (s.over) send(true);
  }
  function keys(e) {
    if (playing && e.code === 'Space' && !e.repeat && e.target !== view.end) {
      e.preventDefault();
      strike();
    }
  }
  document.addEventListener('keydown', keys);
  function loop() {
    if (disposed || busy || !playing || document.hidden || hidden) return;
    const t = Math.floor(performance.now() - start);
    if (t >= span) return send(false);
    draw(view.ctx, g, s, t, data?.profile.skin || 0, reduce ? 0.18 : settings.fx, pulse);
    const update = (a, x) => {
      if (a.textContent !== x) a.textContent = x;
    };
    update(view.points, s.score + ' очк.');
    update(view.heat, 'Нагрев ' + s.heat + '%');
    update(view.phaseLabel, phases[phase(s.combo)]);
    update(view.warning, sector(s, g, t).warning || Math.ceil((span - t) / 1000) + ' с');
    raf = requestAnimationFrame(loop);
  }
  async function send(finish, retry) {
    if (busy || !playing) return;
    busy = true;
    cancelAnimationFrame(raf);
    view.fire.disabled = view.end.disabled = true;
    const payload = retry || {
      id: g.id,
      resumes: g.state.resumes,
      seq: g.seq,
      mode: g.mode,
      rules,
      seed: g.seed,
      elapsed: finish ? Math.min(span, Math.floor(performance.now() - start)) : span,
      finish,
      events,
    };
    if (g.id) view.info.textContent = 'Проверка этапа…';
    try {
      if (!g.id && !finish) checkpoint(s, g);
      const r = g.id
        ? await call('frame', payload)
        : finish || g.seq >= blocks - 1
          ? {
              ...s,
              status: 'practice',
              elapsed: g.seq * span + payload.elapsed,
              accuracy: accuracy(s),
            }
          : {
              ...g,
              seq: g.seq + 1,
              seed: mix(g.mod >= 0 ? data.seed : g.seed, g.seq + 1),
              state: s,
            };
      if (disposed) return;
      if (r.state) {
        g = r;
        view.info.textContent = 'Следующий этап';
        next();
        return;
      }
      if (g.id && !r.saved) throw Error();
      stop();
      busy = false;
      result(r);
    } catch {
      if (disposed) return;
      view.info.textContent = 'Нет подтверждения. Проверь попытку или открой историю.';
      busy = false;
      button(body, 'Повторить отправку', (e) => {
        e.currentTarget.remove();
        send(finish, payload);
      });
      button(body, 'Проверить состояние', load);
    }
  }
  function result(r) {
    navigation();
    body.replaceChildren();
    if (r.saved) lastHistory = r.status === 'practice' ? 'practice' : 'ranked';
    if (r.saved && r.status === 'valid') opt.updated?.();
    const improved =
      r.saved && ['valid', 'practice'].includes(r.status) && r.score > (r.previous || 0);
    const card = node(body, 'article', '', 'rx-card' + (improved && !reduce ? ' rx-pb' : ''));
    node(card, 'small', g.mod >= 0 ? 'Аномалия дня' : modes[g.mode]);
    node(
      card,
      'h3',
      improved
        ? 'Новый личный рекорд!'
        : r.status === 'valid'
          ? 'Зачёт'
          : r.status === 'review'
            ? 'На проверке'
            : r.status === 'practice'
              ? 'Тренировка'
              : 'Без зачёта',
    );
    node(card, 'strong', r.score + ' очков', 'rx-result');
    const stats = node(card, 'div', '', 'rx-stats');
    for (const [k, v] of [
      ['Личный рекорд', r.best ?? '—'],
      [
        'Место в топе',
        r.place
          ? (r.previousPlace && r.previousPlace !== r.place ? r.previousPlace + ' → ' : '') +
            r.place
          : '—',
      ],
      ['Макс. комбо', '×' + r.max],
      ['Точность', r.accuracy + '%'],
      ['Идеально', r.perfect],
      ['Ошибки', r.misses],
      ['Время', (r.elapsed / 1000).toFixed(1) + ' с'],
      ['Фаза', phases[phase(r.max)]],
    ]) {
      const cell = node(stats, 'div');
      node(cell, 'small', k);
      node(cell, 'strong', String(v));
    }
    copy(
      card,
      '+' +
        (r.xp || 0) +
        ' XP · +' +
        (r.points || 0) +
        ' мастерства · +' +
        (r.energy || 0) +
        ' энергии',
    );
    if (rival && !r.challenge && rival.mode === mode)
      copy(card, rival.login + ' · ' + rival.score + ' · разница ' + (r.score - rival.score));
    for (const item of r.bonuses || [])
      if (item.type === 'badge') copy(card, 'Достижение · ' + item.value);
    if (r.status === 'unrated') copy(card, 'Для зачёта нужно одно попадание и одна секунда игры.');
    node(
      card,
      'strong',
      r.saved
        ? 'Сохранено · ' +
            {
              valid: 'зачёт',
              review: 'ожидает проверки',
              practice: 'тренировка',
              unrated: 'вне зачёта',
              excluded: 'вне зачёта',
            }[r.status]
        : 'Гостевая игра · без записи',
      'rx-ack',
    );
    button(body, 'Играть снова', () => begin(ranked, null, g.mod >= 0), 'rx-fire');
    button(body, 'Выбрать режим', load);
    if (r.saved) button(body, 'История', () => go('history'));
  }
  function community() {
    const x = data.energy;
    if (!x) return copy(body, 'Общее ядро отдыхает.');
    node(body, 'h3', 'Общее ядро · неделя');
    const bar = node(body, 'progress');
    bar.max = x.goal;
    bar.value = x.total;
    copy(
      body,
      x.total +
        ' / ' +
        x.goal +
        ' · участников ' +
        x.people +
        ' · твой вклад ' +
        x.mine +
        ' · до 12 за игру и 60 в неделю',
    );
    if (x.total >= x.goal) copy(body, 'Ядро заряжено! Участникам открывается общая награда.');
    for (const item of x.leaders) copy(body, item.login + ' · ' + item.energy);
  }
  function profile() {
    if (!signed || !data.linked) {
      copy(body, 'Для сохранения мастерства нужен Twitch ID.');
      if (login && data.allowed) button(body, 'Связать профиль', login);
      return;
    }
    const p = data.profile,
      n = mastery(p.points);
    node(body, 'h3', title(n) + ' · ' + n);
    copy(
      body,
      (p.points || 0) + ' мастерства · ' + (p.games || 0) + ' игр · рекорд ' + (p.best || 0),
    );
    const bar = node(body, 'progress');
    bar.max = 30;
    bar.value = n === 20 ? 30 : (p.points || 0) % 30;
    for (const x of data.prizes) copy(body, x.period + ' · ' + x.name);
    if (data.cosmetic && data.allowed)
      skins.forEach((name, i) => {
        const locked =
          i === 8 ? !data.prizes.some((x) => x.name === 'Легенда сектора №36') : n < unlock[i];
        const b = button(
          body,
          name + (locked ? (i === 8 ? ' · победа сезона' : ' · ур. ' + unlock[i]) : ''),
          async () => {
            b.disabled = true;
            try {
              await call('skin', { skin: i, id: crypto.randomUUID() });
              load();
            } catch {
              b.disabled = false;
              copy(body, 'Не удалось применить оболочку.');
            }
          },
          (p.skin || 0) === i ? 'chosen' : '',
        );
        b.disabled = locked || (p.skin || 0) === i;
      });
    if (compact && data.badges.length) {
      const details = node(body, 'details');
      node(details, 'summary', 'Достижения · ' + data.badges.length);
      for (const badge of data.badges) copy(details, badge);
    }
    if (compact) button(body, 'История', () => go('history'));
  }
  async function history() {
    if (!signed) {
      button(body, 'Связать профиль', login);
      return;
    }
    const current = visit,
      nav = node(body, 'div', '', 'rx-nav'),
      list = node(body, 'div', '', 'rx-list');
    let request = 0;
    async function show(kind, page = 0) {
      const id = ++request;
      nav.replaceChildren();
      list.replaceChildren();
      for (const [key, label] of [
        ['ranked', 'Зачёт'],
        ['practice', 'Тренировки'],
      ])
        button(nav, label, () => show(key), key === kind ? 'chosen' : '');
      try {
        const { items, more } = await call('history?kind=' + kind + '&page=' + page);
        if (disposed || current !== visit || id !== request) return;
        if (!items.length) copy(list, 'Попыток пока нет.');
        for (const x of items) {
          const row = node(list, 'article');
          node(
            row,
            'strong',
            (x.challenge ? 'Аномалия дня' : modes[x.mode]) + ' · ' + x.score + ' очков',
          );
          copy(
            row,
            new Date(x.at * 1000).toLocaleString('ru-RU') +
              ' · ' +
              {
                valid: 'зачёт',
                excluded: 'вне зачёта',
                unrated: 'вне зачёта',
                review: 'проверка',
                practice: 'тренировка',
              }[x.status] +
              (x.rules !== rules ? ' · архив' : ''),
          );
          copy(
            row,
            '×' +
              x.combo +
              ' · ' +
              x.accuracy +
              '% · ' +
              (x.duration / 1000).toFixed(1) +
              ' с · ' +
              phases[x.phase ?? phase(x.combo)],
          );
          if (x.status === 'valid')
            copy(row, '+' + (x.xp || 0) + ' XP · +' + (x.points || 0) + ' мастерства');
          for (const item of x.bonuses) if (item.type === 'badge') copy(row, item.value);
        }
        if (page) button(list, 'Назад', () => show(kind, page - 1));
        if (more) button(list, 'Далее', () => show(kind, page + 1));
      } catch {
        if (id === request) {
          copy(list, 'История недоступна');
          button(list, 'Повторить', () => show(kind, page));
        }
      }
    }
    show(lastHistory);
  }
  function leaderboard() {
    const periods = ['day', 'week', 'season', 'all'];
    let page = 0,
      period = 'day',
      request = 0,
      category = mode,
      season = data.season;
    const controls = node(body, 'div', '', 'rx-nav');
    choice(
      controls,
      'Рейтинг',
      [...modes, 'Аномалия дня', 'Общий сезон', 'Архив · правила 2', 'Реактор 1.0'],
      (i) => {
        category = i;
        if (i < 3) mode = i;
        if (i === 4) {
          period = 'season';
          time.selectedIndex = 2;
        }
        if (i === 3) {
          period = 'day';
          time.selectedIndex = 0;
        }
        page = 0;
        show();
      },
      category,
    );
    const difficulty = choice(
      controls,
      'Архивный режим',
      modes,
      (i) => {
        mode = i;
        page = 0;
        show();
      },
      mode,
    );
    const time = choice(controls, 'Период', ['Сегодня', 'Неделя', 'Сезон', 'Всё время'], (i) => {
      period = periods[i];
      page = 0;
      show();
    });
    const months = [...new Set([data.season, ...data.seasons])];
    const month = choice(controls, 'Сезон', months, (i) => {
      season = months[i];
      page = 0;
      show();
    });
    const q = node(controls, 'input');
    q.placeholder = 'Ник Twitch';
    q.maxLength = 25;
    q.type = 'search';
    q.setAttribute('aria-label', 'Ник Twitch');
    const search = button(controls, 'Найти', () => {
      page = 0;
      show();
    });
    q.onkeydown = (e) => {
      if (e.key === 'Enter') search.click();
    };
    const clock = node(body, 'small');
    const start = performance.now();
    function tick() {
      if (document.hidden) return;
      const left = Math.max(0, data.end - data.now - (performance.now() - start) / 1000);
      clock.textContent =
        'До конца сезона · ' +
        Math.floor(left / 86400) +
        ' д ' +
        Math.floor((left / 3600) % 24) +
        ' ч ' +
        Math.floor((left / 60) % 60) +
        ' мин';
    }
    tick();
    interval = setInterval(tick, 30000);
    const list = node(body, 'div', '', 'rx-list');
    async function show() {
      const id = ++request;
      difficulty.hidden = category !== 5;
      time.hidden = category >= 5;
      month.hidden = time.hidden || period !== 'season';
      q.hidden = search.hidden = category === 6;
      const group = ['daily', 'overall', 'legacy', 'archive'][category - 3] || period;
      list.replaceChildren();
      const name = q.value.trim().replace(/^@/, '');
      if (!q.hidden && !/^[a-z0-9_]*$/i.test(name)) return copy(list, 'Используй ник Twitch.');
      copy(list, 'Загружаем результаты…');
      try {
        const r = await call(
          'top?' +
            new URLSearchParams({
              mode,
              period: group,
              window: period,
              page,
              q: q.hidden ? '' : name,
              season,
            }),
        );
        if (id !== request || !list.isConnected) return;
        list.replaceChildren();
        if (r.archive) {
          copy(list, 'Реактор 1.0 · прежние правила. Ники без подтверждения Twitch скрыты.');
          for (const x of r.archive)
            copy(
              list,
              'Уровень ' + String(x.difficulty).replace('lvl', '') + ' · комбо ×' + x.combo,
            );
          return;
        }
        if (group === 'overall')
          copy(
            list,
            'Лучший результат каждого режима даёт до 10 000 очков. Половина шкалы — 6000, 4500 и 3000 очков соответственно.',
          );
        if (r.best != null)
          copy(list, 'Мой рекорд · ' + r.best + (r.place ? ' · место ' + r.place : ' · скрыто'));
        if (!r.items.length) copy(list, 'Пока нет подходящих результатов.');
        for (const x of r.items) {
          const row = node(list, 'article');
          if (x.avatar) {
            const img = node(row, 'img');
            img.alt = '';
            img.width = 32;
            img.height = 32;
            img.loading = 'lazy';
            img.decoding = 'async';
            img.referrerPolicy = 'no-referrer';
            img.onerror = () => {
              const initial = document.createElement('span');
              initial.className = 'rx-avatar';
              initial.textContent = x.login[0].toUpperCase();
              img.replaceWith(initial);
            };
            img.src = x.avatar;
          } else node(row, 'span', x.login[0].toUpperCase(), 'rx-avatar');
          node(row, 'strong', x.place + '. ' + x.login + ' · ' + x.score);
          if (x.title) node(row, 'small', ' ' + x.title);
          if (x.at) copy(row, '×' + x.combo + ' · ' + x.accuracy + '% · ' + when(x.at));
          if (category < 3)
            button(row, 'Сравнить', () => {
              rival = { mode, login: x.login, score: x.score };
              go('game');
            });
        }
        if (page)
          button(list, 'Назад', () => {
            page--;
            show();
          });
        if ((page + 1) * 10 < r.total)
          button(list, 'Далее', () => {
            page++;
            show();
          });
      } catch {
        if (id === request && list.isConnected) {
          list.replaceChildren();
          copy(list, 'Нет связи с рейтингом.');
          button(list, 'Повторить', show);
        }
      }
    }
    show();
  }
  load();
  return () => {
    disposed = true;
    stop();
    document.removeEventListener('keydown', keys);
    document.removeEventListener('visibilitychange', visible);
    document.removeEventListener('rxvisible', visibility);
    root.remove();
  };
}
