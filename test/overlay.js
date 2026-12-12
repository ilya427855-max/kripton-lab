import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
let stream, chat;
const server = http.createServer((req, res) => {
  if (['/events/all', '/events/chat'].includes(req.url)) {
    if (req.url === '/events/all') stream = res;
    else chat = res;
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(':ok\n\n');
    return;
  }
  const file = {
    '/cards.js': 'stream/cards.js',
    '/all': 'stream/presentation.html',
    '/chat': 'stream/presentation.html',
    '/follow.png': 'branding/winter/alerts/follow.png',
    '/raid.png': 'branding/winter/alerts/raid.png',
    '/gift.png': 'branding/winter/alerts/gift.png',
    '/sub.png': 'branding/winter/alerts/sub.png',
    '/cat.js': 'source/companion.js',
    '/overlay.js': 'stream/presentation.js',
    '/companion.png': 'source/companion.png',
    '/overlay.css': 'stream/presentation.css',
  }[req.url];
  if (!file) {
    res.writeHead(404);
    return res.end();
  }
  res.setHeader(
    'Content-Type',
    file.endsWith('.css')
      ? 'text/css'
      : file.endsWith('.js')
        ? 'text/javascript'
        : file.endsWith('.png')
          ? 'image/png'
          : 'text/html',
  );
  res.end(readFileSync(file));
});
server.listen(0, '127.0.0.1');
const b = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {});
try {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on('pageerror', (e) => console.log(e.message));
  await p.goto('http://127.0.0.1:' + server.address().port + '/all');
  await p.waitForTimeout(600);
  const msg = {
    settings: { scale: 1, side: 'right', mute: true },
    stop: 0,
    hud: [
      {
        at: Date.now() / 1000,
        detail: JSON.stringify({
          name: 'viewer1',
          title: 'профиль',
          text: 'Инженер реактора · ур. 5 · 720 XP · 2 Kr-36',
          progress: 0.35,
        }),
      },
    ],
    effect: { id: 'test', kind: 'alarm', duration: 180 },
  };
  stream.write('data: ' + JSON.stringify(msg) + '\n\n');
  await p.waitForSelector('section', { timeout: 4500 });
  await p.waitForTimeout(700);
  const bounds = await p.locator('section').boundingBox();
  assert(bounds.x >= 1500 && bounds.y === 28 && bounds.height <= 220 && bounds.width <= 380);
  await p.screenshot({ omitBackground: true, path: 'test-results/obs.png' });
  stream.write('data: {"clear":true}\n\n');
  await p.waitForSelector('section', { state: 'hidden' });

  const send = (x) =>
    stream.write(
      'data: ' +
        JSON.stringify({
          stop: 3,
          settings: { scale: 1, side: 'right', hud: true, showCat: true, alerts: true, mute: true },
          ...x,
        }) +
        '\n\n',
    );
  await p.waitForSelector('#mascot canvas');
  assert.equal((await p.locator('#mascot').boundingBox()).x, 48);
  await p.setViewportSize({ width: 1280, height: 720 });
  send({ hud: msg.hud });
  await p.waitForSelector('section');
  await p.waitForTimeout(230);
  const small = await p.locator('#mascot').boundingBox();
  assert(Math.abs(small.x - 32) < 1 && small.y + small.height < 720);
  await p.screenshot({ path: 'test-results/obs-720.png', omitBackground: true });
  await p.setViewportSize({ width: 1920, height: 1080 });
  for (const [i, kind] of ['follow', 'sub', 'gift', 'raid'].entries()) {
    send({ stop: 4 + i, alerts: [{ id: 't' + i, kind }] });
    await p.waitForSelector('#alert:not([hidden])');
    await p.waitForFunction((k) => document.querySelector('#mascot').dataset.pose === k, kind);
    assert.equal(await p.locator('#alert').count(), 1);
  }
  for (const [i, kind] of ['nano_mint', 'energy_pulse'].entries()) {
    send({ stop: 10 + i, effect: { id: 'scene' + i, kind, duration: 12 } });
    await p.waitForFunction((k) => document.querySelector('#mascot').dataset.pose === k, kind);
    await p.waitForTimeout(2760);
    await p
      .locator('#mascot')
      .screenshot({ omitBackground: true, path: 'test-results/' + kind + '.png' });
    assert.equal(await p.locator('#mascot').getAttribute('data-phase'), 'PLAY_EFFECT');
    send({ clear: true });
    await p.waitForFunction(() => document.querySelector('#mascot').dataset.phase === 'IDLE');
  }
  const q = await b.newPage({ viewport: { width: 450, height: 580 } });
  await q.goto('http://127.0.0.1:' + server.address().port + '/chat');
  await q.waitForTimeout(300);
  const line = (x) => chat.write('data: ' + JSON.stringify(x) + '\n\n');
  line({
    settings: { chatSeconds: 30, fontSize: 20, spacing: 8, opacity: 0.8, lines: 4 },
    stop: 1,
  });
  for (let i = 0; i < 12; i++)
    line({
      chat: {
        key: 'k' + i,
        uid: String(i),
        badge: '',
        name: 'Илья',
        at: Date.now(),
        parts: ['Привет! 😺 <svg onload=alert(1)> ' + 'ю'.repeat(i === 11 ? 185 : 0)],
      },
    });
  await q.waitForSelector('article');
  await q.waitForTimeout(250);
  assert((await q.locator('article').count()) <= 7);
  assert.equal(await q.locator('article svg').count(), 0);
  assert.equal(await q.evaluate(() => document.body.scrollWidth), 450);
  await q.screenshot({ path: 'test-results/chat.png', omitBackground: true });
  line({ chat: { remove: 'k11' } });
  await q.waitForSelector('article[data-uid="11"]', { state: 'detached' });
  line({ chat: { ban: '10' } });
  await q.waitForSelector('article[data-uid="10"]', { state: 'detached' });
  line({ chat: { remove: '*' } });
  await q.waitForSelector('article', { state: 'detached' });
  await q.close();
  stream.end();
  await p.waitForTimeout(3800);
  send({ hud: [] });
  await p.waitForTimeout(250);
  assert.equal(await p.locator('section').isVisible(), false);
  console.log('OBS local alarm, HUD, stop', bounds);
} finally {
  await b.close();
  server.close();
}
