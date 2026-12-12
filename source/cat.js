const frames = {
  sleep: 4,
  waking: 5,
  stretch: 6,
  walk: 7,
  chat: 8,
  follow: 9,
  raid: 10,
  experiment: 11,
  unhappy: 12,
  nano_mint: 13,
  radio: 14,
  alarm: 15,
  pet: 2,
  sub: 10,
  gift: 9,
  freeze: 9,
  protocol36: 11,
  anomaly: 3,
  energy_pulse: 10,
  redeem: 8,
};
const priority = { alarm: 9, raid: 8, sub: 7, gift: 7, follow: 6, experiment: 3, chat: 1 };
export class Cat {
  constructor(now) {
    this.last = now;
    this.next = 0;
    this.queue = [];
  }
  stop() {
    this.queue = [];
    this.current = null;
    this.next = 0;
  }
  send(kind, now, duration = 1800) {
    const wake = now - this.last >= 90000;
    this.last = now;
    const rank = priority[kind] || 5,
      job = { kind, rank, duration, expires: now + 15000 };
    if (kind === 'chat' && now < this.next) return;
    if (kind === 'chat' && wake) job.kind = 'waking';
    if (!this.current || this.current.end <= now || rank > this.current.rank) {
      this.current = { ...job, end: now + duration };
      this.next = now + 5000;
    } else if (rank >= 5 && !this.queue.some((x) => x.kind === kind)) {
      this.queue.push(job);
      this.queue.sort((a, b) => b.rank - a.rank);
      this.queue.length = Math.min(8, this.queue.length);
    }
  }
  pose(now) {
    if (this.current?.end > now) return this.current.kind;
    this.current = null;
    this.queue = this.queue.filter((x) => x.expires > now);
    if (this.queue.length && now >= this.next) {
      const j = this.queue.shift();
      this.send(j.kind, now, j.duration);
      return j.kind;
    }
    return now - this.last >= 90000 ? 'sleep' : now - this.last >= 15000 ? 'idle' : 'active';
  }
}
export function mount(node) {
  const cat = new Cat(performance.now()),
    reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d');
  canvas.width = canvas.height = 320;
  canvas.style.width = '100%';
  canvas.style.display = 'block';
  node.append(canvas);
  const img = new Image();
  img.src = new URL('./kr36.png', import.meta.url);
  let raf,
    last = 0;
  function render(now) {
    if (document.hidden) return;
    raf = requestAnimationFrame(render);
    if (now - last < (reduced.matches ? 250 : 55) || !img.naturalWidth) return;
    last = now;
    const pose = cat.pose(now),
      phase = now % 7100;
    const frame =
      frames[pose] ??
      (reduced.matches ? 0 : phase < 90 ? 1 : phase < 220 ? 2 : phase < 285 ? 1 : phase > 6750 ? 3 : 0);
    const w = img.naturalWidth / 4,
      h = img.naturalHeight / 4;
    const breath = reduced.matches ? 0 : Math.sin(now / (pose === 'sleep' ? 850 : 520)) * 2.6;
    const jump = frame === 10 && !reduced.matches ? Math.max(0, Math.sin(now / 165)) * 19 : 0;
    ctx.clearRect(0, 0, 320, 320);
    ctx.drawImage(
      img,
      (frame % 4) * w + 2,
      Math.floor(frame / 4) * h + 2,
      w - 4,
      h - 4,
      14,
      20 + breath - jump,
      292,
      292 - breath,
    );
  }
  const resume = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) raf = requestAnimationFrame(render);
  };
  resume();
  document.addEventListener('visibilitychange', resume);
  return {
    send: (k, ms) => cat.send(k, performance.now(), ms),
    stop: () => cat.stop(),
    destroy() {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', resume);
      canvas.remove();
    },
  };
}
