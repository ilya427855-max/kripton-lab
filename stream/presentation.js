import { receive, empty } from './cards.js';
import { mount } from './cat.js';
const channel = location.pathname.slice(1);
function rendered(kind) {
  requestAnimationFrame(() =>
    fetch('/rendered', { method: 'POST', body: JSON.stringify({ kind, channel }) }).catch(() => {}),
  );
}
const by = (s) => document.querySelector(s);

let settings = {},
  alertTimer,
  previousCue,
  fade;
function sound(cue) {
  const s = settings;
  if (s.mute || !s.showCat || channel === 'hud' || channel === 'effects') return;
  previousCue?.pause();
  const audio = (previousCue = new Audio('/' + cue + '.wav'));
  audio.volume = cue === 'chime' ? s.alertVolume : s.catVolume;
  audio
    .play()
    .then(() => rendered('audio'))
    .catch(() => {});
}
const cat = ['all', 'cat'].includes(channel) ? mount(by('#mascot'), sound) : null;
if (cat) {
  const observer = new MutationObserver(() => {
    observer.disconnect();
    rendered('rig');
  });
  observer.observe(by('#mascot'), { attributes: true, attributeFilter: ['data-pose'] });
}
let audio,
  timer,
  hud,
  phase,
  active = '',
  stop = -1,
  last = 0,
  queue = [],
  catCleared = false;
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
function reset(forceCat = false) {
  clear();
  clearTimeout(fade);
  clearTimeout(hud);
  clearTimeout(alertTimer);
  by('#alert').hidden = true;
  empty();
  previousCue?.pause();
  hud = 0;
  queue = [];
  // A blocked relay sends clear on every poll. Do not continually cancel
  // the silent local idle animation; cancel server-driven work once per
  // disconnect/clear episode (or when the operator issues a new stop).
  if (forceCat === true || !catCleared) {
    cat?.stop();
    catCleared = true;
  }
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
  by('progress').hidden = card.progress == null;
  by('progress').value = card.progress || 0;
  by('section').classList.remove('hide');
  fade = setTimeout(
    () => by('section').classList.add('hide'),
    (settings.hudSeconds || 6) * 1000 - 190,
  );
  by('section').hidden = false;
  rendered('hud');
  hud = setTimeout(
    () => {
      by('section').hidden = true;
      hud = 0;
      show();
    },
    (settings.hudSeconds || 6) * 1000,
  );
}
async function message(x) {
  if (x.ownerLine) {
    cat?.send('chat', 1800, x.ownerLine);
    return;
  }
  if (x.chat) {
    receive(x.chat, settings);
    rendered('chat');
    return;
  }
  if (x.clear || x.stop !== stop) {
    reset(x.stop !== undefined && x.stop !== stop);
    if (x.stop !== undefined) stop = x.stop;
    if (x.clear) return;
  }
  catCleared = false;

  const s = (settings = {
    catScale: 1,
    catSide: 'left',
    catX: 48,
    catY: 28,
    hudX: 28,
    hudY: 28,
    showCat: true,
    catVolume: 0.14,
    alertVolume: 0.16,
    ...x.settings,
  });
  if (channel === 'chat') return;
  if (s.mute) previousCue?.pause();
  if (!s.hud && s.hud !== undefined) {
    clearTimeout(hud);
    clearTimeout(fade);
    hud = 0;
    queue = [];
    by('section').hidden = true;
  }
  const scale = innerWidth / 1920;
  by('section').style.top = s.hudY * scale + 'px';
  by('#mascot').hidden = !s.showCat;
  by('#mascot').style.left = by('#mascot').style.right = 'auto';
  by('#mascot').style[s.catSide] = s.catX * scale + 'px';
  by('#mascot').style.transformOrigin = s.catSide + ' bottom';
  by('#mascot').style.bottom = s.catY * scale + 'px';

  by('section').style.transform = 'scale(' + s.scale + ')';
  by('section').style.right = s.side === 'left' ? 'auto' : s.hudX * scale + 'px';
  by('section').style.left = s.side === 'left' ? s.hudX * scale + 'px' : 'auto';
  by('section').style.transformOrigin = 'top ' + s.side;

  by('#mascot').style.transform = 'scale(' + s.catScale + ')';
  if (!s.alerts) by('#alert').hidden = true;
  if (x.alerts && cat)
    for (const a of x.alerts.reverse()) {
      if (!['sub', 'gift', 'follow', 'raid', 'bits', 'redeem'].includes(a.kind)) continue;
      cat.send(a.kind, 3000, a.id);
      if (s.alerts && a.kind !== 'redeem') {
        clearTimeout(alertTimer);
        const img = by('#alert');
        img.src = '/' + a.kind + '.png';
        img.hidden = false;
        rendered('alert');
        alertTimer = setTimeout(() => (img.hidden = true), 3800);
      }
    }

  if (x.reaction && cat) {
    cat.send(x.reaction.detail, 1800, 'r' + x.reaction.at + x.reaction.detail);
    rendered('reaction');
  }
  if (x.hud) {
    queue = queue.concat(x.hud).slice(0, 6);
    show();
  }
  if (['cat', 'hud'].includes(channel)) {
    if (x.effect) cat?.send(x.effect.kind, x.effect.duration * 1000, x.effect.id, true);
    return;
  }
  by('#ice').classList.toggle('snow', s.snow);
  if (audio) audio.volume = s.mute ? 0 : s.volume;
  if (!x.effect) return;
  const { id, kind, duration } = x.effect;
  cat?.send(kind, duration * 1000, id, true);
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
      if (active !== id) return;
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
  message(JSON.parse(e.data)).catch(() => reset());
};
events.onerror = () => reset();
setInterval(() => {
  if (Date.now() - last > 20000) reset();
}, 5000);
window.onpagehide = () => {
  reset();
  events.close();
  cat?.destroy();
};
