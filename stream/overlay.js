import { mount } from './cat.js';
const channel = location.pathname.slice(1);
function rendered(kind) {
  requestAnimationFrame(() =>
    fetch('/rendered', { method: 'POST', body: JSON.stringify({ kind, channel }) }).catch(() => {}),
  );
}
const by = (s) => document.querySelector(s);
const cat = ['all', 'cat'].includes(channel) ? mount(by('#mascot')) : null;
let audio,
  timer,
  hud,
  phase,
  active = '',
  stop = -1,
  last = 0,
  queue = [];
const sounds = [0, 1, 2].map((i) => {
  const sound = new Audio('/radio' + i + '.wav');
  sound.preload = 'auto';
  return sound;
});
function clear() {
  clearTimeout(timer);
  clearInterval(phase);
  audio?.pause();
  active = '';
  by('aside').textContent = '';
  by('#ice').classList.remove('freeze');
}
function reset() {
  clear();
  clearTimeout(hud);
  hud = 0;
  queue = [];
  cat?.stop();
  by('section').hidden = true;
  by('#ice').className = '';
}
function show() {
  if (hud || !queue.length) return;
  const x = queue.shift();
  if (Date.now() / 1000 - x.at > 30) return show();
  const card = JSON.parse(x.detail);
  const img = by('section img');
  img.hidden = !card.avatar?.startsWith('https://static-cdn.jtvnw.net/');
  if (!img.hidden) img.src = card.avatar;
  by('h2').textContent = '@' + card.name;
  by('small').textContent = 'KR-36 / ' + card.title;
  by('p').textContent = card.text;
  by('progress').value = card.progress;
  by('section').hidden = false;
  rendered('hud');
  hud = setTimeout(() => {
    by('section').hidden = true;
    hud = 0;
    show();
  }, 6000);
}
async function message(x) {
  if (x.clear || x.stop !== stop) {
    reset();
    stop = x.stop;
    if (x.clear) return;
  }
  const s = x.settings;
  by('section').style.transform = 'scale(' + s.scale + ')';
  by('section').style.right = s.side === 'left' ? 'auto' : '28px';
  by('section').style.left = s.side === 'left' ? '28px' : 'auto';
  by('section').style.transformOrigin = 'top ' + s.side;
  by('#mascot').style.transform = 'scale(' + s.scale + ')';
  if (x.reaction && cat) {
    cat.send(x.reaction.detail);
    rendered('reaction');
  }
  if (x.hud) {
    queue = queue.concat(x.hud).slice(0, 6);
    show();
  }
  if (['cat', 'hud'].includes(channel)) {
    if (x.effect) cat?.send(x.effect.kind, x.effect.duration * 1000);
    return;
  }
  by('#ice').classList.toggle('snow', s.snow);
  if (audio) audio.volume = s.mute ? 0 : s.volume;
  if (!x.effect) return;
  const { id, kind, duration } = x.effect;
  cat?.send(kind, duration * 1000);
  clear();
  active = id;
  const captions = {
    nano_mint: '✧ Нано-мята',
    energy_pulse: '◉ Импульс',
    radio: '◖ Радиоперехват ◗',
    freeze: '❄ Заморозка',
    anomaly: '✧ Аномалия',
    protocol36: 'Протокол №36',
    pet: 'Забота о KR-36',
  };
  const fx = (k) => {
    by('#ice').classList.toggle('freeze', k === 'freeze');
    by('aside').className = 'pulse';
    by('aside').textContent = captions[k] || '';
  };
  fx(kind);
  rendered('effect');
  if (kind === 'protocol36') {
    let i = 0;
    phase = setInterval(() => fx(['freeze', 'energy_pulse', 'anomaly'][i++ % 3]), 6000);
  }
  if (kind === 'radio' && !s.mute) {
    audio = sounds[Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0) % 3];
    audio.currentTime = 0;
    audio.volume = s.volume;
    try {
      await audio.play();
      rendered('audio');
    } catch {
      clear();
      return;
    }
  }
  timer = setTimeout(() => {
    if (active === id) {
      clear();
      fetch('/done', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      }).catch(() => {});
    }
  }, duration * 1000);
}
const events = new EventSource('/events/' + channel);
events.onmessage = (e) => {
  last = Date.now();
  message(JSON.parse(e.data));
};
events.onerror = reset;
setInterval(() => {
  if (Date.now() - last > 20000) reset();
}, 5000);
window.onpagehide = () => {
  reset();
  events.close();
  cat?.destroy();
};
