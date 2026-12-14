export const ANIMATION_BUILD = 'living-2.2';
const priority = {
  alarm: 12,
  raid: 10,
  sub: 9,
  gift: 9,
  bits: 8,
  follow: 8,
  redeem: 7,
  experiment: 4,
  unhappy: 4,
  chat: 1,
};
const props = new Set(['nano_mint', 'experiment', 'energy_pulse']);
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export class Cat {
  constructor(now) {
    this.last = this.lastValidChatAt = now;
    this.restAt = now;
    this.generation = 0;
    this.next = 0;
    this.queue = [];
    this.ids = new Map();
    this.state = 'IDLE';
    this.current = null;
    this.ambientAt = now + 3000;
    this.ambientIndex = 0;
  }
  stop(paused = false) {
    this.generation++;
    this.queue = [];
    this.current = null;
    this.next = 0;
    this.ambientAt = null;
    this.state = paused ? 'PAUSED' : 'IDLE';
  }
  send(kind, now, duration = 1800, id = '', ordered = false) {
    if (this.state === 'PAUSED' || (id && this.ids.has(id))) return false;
    if (id) {
      this.ids.set(id, now);
      if (this.ids.size > 128) this.ids.delete(this.ids.keys().next().value);
    }
    const wake = now - Math.max(this.last, this.restAt) >= 90000;
    this.last = now;
    if (kind === 'chat') {
      this.lastValidChatAt = now;
      if (now < this.next || (this.current?.end > now && !this.current.ambient)) return false;
    }
    if (props.has(kind) && !ordered) duration = Math.max(10000, duration);
    const job = { kind, id, ordered, rank: priority[kind] || 6, duration, expires: now + 15000 };
    if (
      this.current?.end > now && !this.current.ambient &&
      (this.current.ordered || (!ordered && job.rank <= this.current.rank))
    ) {
      if (job.rank >= 4 && !this.queue.some((x) => x.kind === kind)) {
        this.queue.push(job);
        this.queue.sort((a, b) => b.rank - a.rank);
        this.queue.length = Math.min(8, this.queue.length);
      }
      return false;
    }
    this.start(job, now, wake);
    return true;
  }
  start(job, now, wake = false) {
    const waking = wake && job.kind !== 'alarm' ? (job.kind === 'chat' ? 1700 : 620) : 0;
    this.current = {
      ...job,
      generation: ++this.generation,
      start: now,
      waking,
      end: now + job.duration + (job.ordered ? 0 : waking),
    };
    this.next = now + 5000;
    this.ambientAt = this.current.end + 6500 + Math.random() * 4500;
  }
  pose(now, ambientEnabled = true) {
    if (this.state === 'PAUSED') return 'paused';
    if (this.current?.end <= now) this.current = null;
    this.queue = this.queue.filter((x) => x.expires > now);
    if (!this.current && this.queue.length && now >= this.next) this.start(this.queue.shift(), now);
    if (this.ambientAt === null) this.ambientAt = now + 3000;
    const idleFor = now - Math.max(this.last, this.restAt);
    // A resting companion wakes on its own after 25 seconds of sleep.
    // This local cycle does not update chat activity or generate any rewards.
    if (ambientEnabled && !this.current && !this.queue.length && idleFor >= 115000) {
      this.restAt = now;
      this.current = { kind: 'stretch', ambient: true, ordered: false, rank: 0,
        duration: 3400, start: now, waking: 1700, end: now + 3400, generation: ++this.generation };
      this.ambientAt = now + 7800;
    }
    // Local silent idle actions are deliberately independent of chat activity and
    // cannot keep the cat awake, delay an ordered effect, or generate rewards.
    if (ambientEnabled && !this.current && !this.queue.length &&
        now >= this.ambientAt && now >= this.next && now - Math.max(this.last, this.restAt) < 80000) {
      const kinds = ['curious', 'four_paw_step', 'groom', 'stretch', 'tail_twitch', 'paw_idle'];
      const kind = kinds[this.ambientIndex++ % kinds.length];
      const duration = kind === 'four_paw_step' ? 5200 : kind === 'stretch' ? 3200 : kind === 'groom' ? 3800 : 2700;
      this.current = { kind, ambient: true, ordered: false, rank: 0,
        duration, start: now, waking: 0, end: now + duration, generation: ++this.generation };
      this.ambientAt = now + duration + 6500 + Math.random() * 5000;
    }
    const c = this.current;
    if (c) {
      const dt = now - c.start;
      this.state =
        dt < c.waking
          ? 'WAKING'
          : c.kind === 'alarm'
            ? 'ALARM'
            : props.has(c.kind)
              ? dt < 1800
                ? 'PREPARE_EFFECT'
                : now > c.end - 2000
                  ? 'RETURN_HOME'
                  : 'PLAY_EFFECT'
              : c.kind === 'four_paw_step' ? 'WALK' : 'LOOK';
      return this.state === 'WAKING' ? 'waking' : c.kind;
    }
    const idle = now - Math.max(this.last, this.restAt);
    this.state = idle >= 90000 ? 'SLEEP' : idle >= 87500 ? 'SETTLE' : 'IDLE';
    return idle >= 90000 ? 'sleep' : idle >= 15000 ? 'idle' : 'active';
  }
}
export function scene(cat, now, ambientEnabled = true) {
  const kind = cat.pose(now, ambientEnabled),
    j = cat.current,
    dt = now - (j?.start || 0),
    left = j ? j.end - now : 0;
  const prop = j && props.has(j.kind);
  const wake = kind === 'waking' ? dt / j.waking : 1;
  const step = prop ? ease(dt / 850) * ease((left - 300) / 950) : 0;
  const cushion = prop ? ease((dt - 850) / 520) * ease((left - 1200) / 530) : 0;
  const opacity = prop ? ease((dt - 1370) / 420) * ease((left - 1750) / 550) : 0;
  const play = prop ? ease((dt - 1810) / 460) * ease((left - 2150) / 500) : 0;
  const sleep =
    kind === 'sleep'
      ? 1
      : kind === 'waking'
        ? 1 - ease(wake * 2.3)
        : !j
          ? ease((now - Math.max(cat.last, cat.restAt) - 87500) / 2500)
          : 0;
  const reach = (1 - Math.cos(Math.max(0, dt - 1880) / 285)) / 2;
  return { kind, j, dt, left, step, cushion, opacity, play, sleep, wake, reach };
}
// Two-bone IK in the cat's local coordinate system. Lengths are fixed;
// each foot has its own phase, so the rear and front joints do not move as one.
export function solveLeg(hx, hy, tx, ty, upper, lower, bend) {
  const dx = tx - hx, dy = ty - hy;
  const raw = Math.hypot(dx, dy);
  const d = Math.max(Math.abs(upper - lower) + 0.1, Math.min(upper + lower - 0.1, raw));
  const ux = raw > 0.001 ? dx / raw : 0, uy = raw > 0.001 ? dy / raw : 1;
  const a = (upper * upper - lower * lower + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, upper * upper - a * a)) * bend;
  return { hip: [hx, hy], knee: [hx + ux * a - uy * h, hy + uy * a + ux * h],
    foot: [hx + ux * d, hy + uy * d] };
}

export function fourPawPose(dt, duration) {
  const mix = ease(dt / 420) * ease((duration - dt) / 480);
  const cycle = Math.max(0, dt - 420) / 920;
  const travel = Math.sin(Math.PI * 2 * Math.max(0, dt - 420) / Math.max(1, duration - 900)) * 17 * mix;
  const bob = -3.5 * (1 - Math.cos(cycle * Math.PI * 4)) * mix;
  const legs = [];
  // A short, forward-facing weight-shift/step on the cushion, not screen roaming.
  for (const [side, rear, offset] of [[-1, true, 0], [1, true, .5], [-1, false, .25], [1, false, .75]]) {
    const p = (cycle + offset) % 1;
    const swing = p >= .60 ? ease((p - .60) / .40) : 0;
    const stride = (p < .60 ? 1 - 2 * p / .60 : -1 + 2 * swing) * (rear ? 9 : 13) * mix;
    const lift = p >= .60 ? Math.sin(Math.PI * swing) * (rear ? 12 : 20) * mix : 0;
    const hipX = side * (rear ? 61 : 30);
    const hipY = rear ? -71 : -102;
    const footX = side * (rear ? 81 : 43) + stride - travel * .5;
    const footY = (rear ? -12 : 4) - lift - bob;
    const leg = solveLeg(hipX, hipY, footX, footY, rear ? 40 : 58, rear ? 42 : 58, side);
    legs.push({ ...leg, rear, side });
  }
  return { mix, travel, bob, legs };
}

// Damped secondary motion. Substeps and clamped elapsed time prevent
// runaway movement after OBS hides the browser source or the tab stalls.
export function springStep(s, target, seconds, stiffness = 100, damping = 15) {
  let dt = Math.max(0, Math.min(.08, seconds));
  while (dt > 0.000001) {
    const h = Math.min(dt, 1 / 120);
    s.v += (stiffness * (target - s.x) - damping * s.v) * h;
    s.x += s.v * h;
    dt -= h;
  }
  return s.x;
}

// Source rectangles on the transparent 1254-unit illustrated master.
const parts = [
  [2, 1, 413, 380],
  [422, 1, 405, 380],
  [837, 1, 414, 380],
  [24, 436, 380, 379],
  [532, 417, 192, 390],
  [870, 417, 372, 407],
  [1, 945, 421, 245],
  [429, 891, 402, 303],
  [837, 827, 416, 376],
];
export function mount(node, sound = (_cue) => {}) {
  const cat = new Cat(performance.now()),
    canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d'),
    reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Windows reduced-motion preferences are for the local desktop UI.
  // A dedicated OBS broadcast source is animated unless explicitly calmed.
  const obsSource = location.hostname === '127.0.0.1' &&
    ['/all', '/cat'].includes(location.pathname);
  const calmRequested = () => document.documentElement.dataset.calm === 'true' ||
    (!obsSource && reduced.matches);
  canvas.width = canvas.height = 512;
  node.dataset.animationBuild = ANIMATION_BUILD;
  canvas.setAttribute('aria-label', 'Белый кот на бирюзовой подушке');
  node.replaceChildren(canvas);
  const img = new Image();
  img.src = new URL('./companion.png', import.meta.url).href;
  let raf,
    last = 0,
    noted = '',
    hidden = false;
  let furAt = 0;
  const chestSpring = { x: 0, v: 0 }, tailSpring = { x: 0, v: 0 };
  const part = (i, x, y, w, h, angle = 0, ax = 0.5, ay = 0.5, flip = false, warp = null, crop = 1) => {
    const [l, t, a, b] = parts[i],
      scale = img.naturalWidth / 1254;
    ctx.save();
    ctx.translate(x + w * ax, y + h * ay);
    ctx.rotate(angle);
    if (flip) ctx.scale(-1, 1);
    if (!warp || Math.abs(warp.amount) < .08) {
      ctx.drawImage(img, l * scale, t * scale, a * scale, b * scale * crop, -w * ax, -h * ay, w, h);
    } else {
      // Locally deform the raster fur, without scaling the face or the whole cat.
      // Contiguous horizontal strips keep the original painted texture.
      const n = 12;
      for (let j = 0; j < n; j++) {
        const q = (j + .5) / n;
        const f = warp.rootBottom ? (1 - q) ** 2 : Math.sin(Math.PI * q) ** 2;
        const shift = warp.amount * f;
        const swell = warp.rootBottom ? 0 : Math.abs(warp.amount) * f * .40;
        ctx.drawImage(img, l * scale, (t + b * crop * j / n) * scale, a * scale, b * crop * scale / n,
          -w * ax + shift - swell / 2, -h * ay + h * j / n, w + swell, h / n);
      }
    }
    ctx.restore();
  };
  // The atlas contains one separate painted paw. Its upper/lower texture
  // segments are reused for four independently posed limbs until bespoke
  // hind-leg and standing-body artwork is supplied.
  function segment(from, to, width, start, end, flip, overlap) {
    const [l, t, a, b] = parts[4], scale = img.naturalWidth / 1254;
    const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy);
    ctx.save();
    ctx.translate(from[0], from[1]);
    ctx.rotate(-Math.atan2(dx, dy));
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(img, l * scale, (t + b * start) * scale, a * scale, b * (end - start) * scale,
      -width / 2, -overlap, width, length + overlap * 2);
    ctx.restore();
  }
  function drawLeg(leg) {
    const width = leg.rear ? 42 : 48;
    segment(leg.hip, leg.knee, width, .02, .61, leg.side < 0, 7);
    segment(leg.knee, leg.foot, width * .94, .43, .99, leg.side < 0, 6);
  }
  function ellipse(x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
    ctx.fill();
  }
  function draw(now) {
    if (!img.naturalWidth || !img.complete) return;
    const minimal = calmRequested();
    if (minimal && cat.current?.ambient) cat.current = null;
    const { kind, j, dt, left, step, cushion, opacity, play, sleep, wake, reach } = scene(cat, now, !minimal);
    node.dataset.pose = kind;
    node.dataset.phase = cat.state;
    const calm = minimal || kind === 'paused';
    const phase = calm ? 0 : now,
      look = ['chat', 'radio', 'raid', 'bits', 'curious'].includes(kind),
      wave = ['follow', 'sub', 'gift', 'redeem', 'pet', 'paw_idle'].includes(kind);
    // 3.8 s awake, 4.8 s asleep; chest expands around a stable base.
    const breath = calm ? 0 : Math.sin(phase / (kind === 'sleep' ? 760 : 605)) * (kind === 'sleep' ? 10 : 12),
      wind = calm ? 0 : Math.sin(phase / 650);
    const accent = j ? ease(dt / (j.ambient ? 480 : 230)) * ease(left / (j.ambient ? 530 : 350)) : 0;
    const groom = kind === 'groom' ? accent : 0;
    const idleSway = calm || j ? 0 : Math.sin(phase / 1500) * 4;
    const gait = kind === 'four_paw_step' && !calm ? fourPawPose(dt, j.duration) : null;
    const mix = gait?.mix || 0;
    const elapsed = furAt ? (now - furAt) / 1000 : 0;
    furAt = now;
    if (calm) {
      chestSpring.x = chestSpring.v = tailSpring.x = tailSpring.v = 0;
    } else {
      springStep(chestSpring, breath * .32 + (gait?.bob || 0) * .65 + groom * 2, elapsed, 100, 15);
      springStep(tailSpring, wind * 6 + (gait?.travel || 0) * .28 + accent * Math.sin(dt / 190) * 4, elapsed, 75, 12);
    }
    const x = 216 - 44 * step + (gait?.travel || 0),
      y = 358 + 50 * step + (gait?.bob || 0);
    const bell = kind === 'nano_mint';
    ctx.setTransform(512 / 480, 0, 0, 512 / 480, 0, 0);
    ctx.clearRect(0, 0, 480, 480);
    ellipse(x, 434 - 20 * step, 135, 17, '#00162139');
    ctx.save();
    ctx.globalAlpha = 1 - cushion;
    part(6, 42 - 270 * cushion, 279, 347, 191);
    ctx.restore();
    const stretch =
      kind === 'stretch'
        ? accent
        : kind === 'waking'
          ? ease((wake - 0.25) * 5) * ease((1 - wake) * 4)
          : 0;
    const sitting = (1 - sleep) * (1 - stretch);
    if (sitting > 0.001) {
      ctx.save();
      ctx.globalAlpha = sitting;
      const dip = 36 * sleep + 18 * play + 13 * step + 5 * Math.sin(step * Math.PI * 3) + 10 * groom;
      ctx.translate(x, y);
      part(
        5,
        -183,
        -160,
        143,
        174,
        -0.12 + wind * 0.19 + accent * Math.sin(dt / 215) * (kind === 'tail_twitch' ? 0.32 : 0.15),
        0.8,
        0.89,
        true,
        { amount: tailSpring.x, rootBottom: true },
      );
      const arm = wave ? accent : Math.max(play, groom);
      ctx.save();
      if (arm > 0.01) {
        ctx.beginPath();
        ctx.moveTo(-115, -220);
        ctx.lineTo(108, -220);
        ctx.lineTo(108, -47);
        ctx.lineTo(73, -33);
        ctx.lineTo(39, -30);
        ctx.lineTo(36, 9);
        ctx.lineTo(-115, 9);
        ctx.closePath();
        ctx.clip();
      }
      ctx.globalAlpha *= 1 - mix;
      part(3, -100 - breath * 0.32, -184 + dip - breath, 190 + breath * 0.64, 190 - dip + breath,
        0, .5, .5, false, { amount: chestSpring.x, rootBottom: false });
      ctx.restore();
      if (gait && mix > .001) {
        ctx.save();
        ctx.globalAlpha *= mix;
        // Far/hind legs behind the cropped chest, near/front legs in front.
        for (const leg of gait.legs.filter(l => l.rear)) drawLeg(leg);
        part(3, -95 - breath * .32, -184 - breath, 180 + breath * .64, 152 + breath,
          0, .5, .5, false, { amount: chestSpring.x, rootBottom: false }, .76);
        for (const leg of gait.legs.filter(l => !l.rear)) drawLeg(leg);
        ctx.restore();
      }
      if (arm > 0.01)
        part(
          4,
          20,
          -103,
          54,
          111,
          -(groom ? 2.25 + Math.sin(dt / 210) * 0.20 : wave ? 1.72 + Math.sin(dt / 145) * 0.31 : 0.26 + 0.75 * reach) * arm,
          0.5,
          0.07,
        );
      const tilt = calm
        ? 0
        : (look ? Math.sin(dt / 280) * 0.1 : wave ? -0.14 : kind === 'unhappy' ? 0.13 : 0) *
            accent +
          play * (0.14 + 0.09 * reach) + groom * 0.14 + idleSway * 0.012;
      ctx.save();
      ctx.translate(
        10 + play * 26 + Math.sin(phase / 670) * accent * 5 + idleSway + groom * 10,
        -242 + dip - breath * 0.72 + play * 14 + groom * 8,
      );
      ctx.rotate(tilt);
      const head =
        kind === 'alarm'
          ? 2
          : (kind === 'unhappy' && dt < 850) || sleep > 0.45 || (!calm && (phase % 4650 < 180 || phase % 17300 > 17080))
            ? 1
            : 0;
      const ear = calm ? 0 : Math.sin(phase / 112) * 0.12 * (look || phase % 6040 < 620 ? 1 : 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-103, -49, 210, 155);
      ctx.clip();
      part(head, -102, -94, 204, 188);
      ctx.restore();
      for (let side of [-1, 1]) {
        ctx.save();
        ctx.translate(60 * side, -47);
        ctx.rotate(side * ear);
        ctx.translate(-60 * side, 47);
        ctx.beginPath();
        ctx.rect(side === -1 ? -106 : 0, -108, 106, 61);
        ctx.clip();
        part(head, -102, -94, 204, 188);
        ctx.restore();
      }
      ctx.restore();
      ctx.restore();
    }
    if (stretch > 0) {
      ctx.save();
      ctx.globalAlpha = stretch;
      part(8, 76, 96, 305, 278);
      ctx.restore();
    }
    if (sleep > 0.001) {
      ctx.save();
      ctx.globalAlpha = sleep;
      part(7, 71 - breath * 0.25, 165 - breath, 295 + breath * 0.5, 222 + breath,
        kind === 'waking' ? -0.08 * wake : 0, .5, .5, false,
        { amount: chestSpring.x * .45, rootBottom: false });
      ctx.restore();
    }
    if (opacity > 0) {
      const roll = (Math.max(0, dt - 1880) / 285) % (2 * Math.PI);
      const bounce = 1 - reach;
      const bx = bell ? x + 155 + 78 * bounce : 336,
        by = 383 - (bell ? 11 * bounce : 0);
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.translate(bx + 125 * (1 - opacity), by);
      ellipse(0, 31, 42, 8, '#13243166');
      ctx.shadowColor = '#42ffca';
      ctx.shadowBlur = 14;
      if (bell) {
        const g = ctx.createRadialGradient(-9, -11, 3, 0, 0, 32);
        g.addColorStop(0, 'white');
        g.addColorStop(0.43, '#80ffe3');
        g.addColorStop(1, '#047b79');
        ellipse(0, 0, 31, 31, g);
      } else {
        ctx.rotate(-reach * 0.11);
        ctx.fillStyle = '#83dcd74d';
        ctx.strokeStyle = '#c9fff8';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-11, -73);
        ctx.lineTo(-11, -32);
        ctx.lineTo(-40, 20);
        ctx.quadraticCurveTo(0, 36, 40, 20);
        ctx.lineTo(11, -32);
        ctx.lineTo(11, -73);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ellipse(0, 10, 31, 11, '#6cf4d4');
        ellipse(0, -73, 16, 5, '#e2fffa');
        for (let i = 0; i < 4; i++)
          ellipse(Math.sin(i + dt / 320) * 6, 5 - ((dt / 36 + i * 12) % 53), 3, 3, '#e1fff5');
      }
      ctx.restore();
    }
    if (kind === 'freeze' && !minimal)
      for (let i = 0; i < 13; i++)
        ellipse(48 + ((i * 139) % 380), 80 + ((i * 51 + phase / 17) % 307), 3, 3, '#c1faff');
    if (j && !j.ambient) {
      const cue =
        dt < 400
          ? {
              pet: 'purr',
              follow: 'chime',
              alarm: 'chime',
              sub: 'chime',
              gift: 'chime',
              raid: 'chime',
            }[kind]
          : step > 0.3 && dt < 1000
            ? 'rustle'
            : play > 0.8 && dt < 2600
              ? bell
                ? 'tap'
                : 'glass'
              : null;
      if (cue && noted !== cat.generation + cue) {
        noted = cat.generation + cue;
        sound(cue);
      }
    }
  }
  function loop(now) {
    if (document.hidden || hidden) return;
    // OBS uses 30 Hz browser sources; a 33.33 ms cutoff can skip alternate frames.
    if (now - last >= (calmRequested() ? 100 : 28)) {
      last = now;
      draw(now);
    }
    raf = requestAnimationFrame(loop);
  }
  function resume() {
    cancelAnimationFrame(raf);
    if (!document.hidden && !hidden) raf = requestAnimationFrame(loop);
  }
  const observer = new IntersectionObserver(([e]) => {
    hidden = !e.isIntersecting;
    resume();
  });
  observer.observe(node);
  document.addEventListener('visibilitychange', resume);
  resume();
  return {
    send: (kind, duration, id, ordered) => cat.send(kind, performance.now(), duration, id, ordered),
    stop: () => cat.stop(),
    destroy() {
      cat.stop();
      observer.disconnect();
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', resume);
      canvas.remove();
    },
  };
}
