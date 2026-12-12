import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
let stream;
const server = http.createServer((req, res) => {
  if (req.url === '/events/all') {
    stream = res;
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(':ok\n\n');
    return;
  }
  const file = {
    '/all': 'stream/overlay.html',
    '/cat.js': 'source/cat.js',
    '/overlay.js': 'stream/overlay.js',
    '/kr36.png': 'source/kr36.png',
    '/overlay.css': 'stream/overlay.css',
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
  console.log('OBS local alarm, HUD, stop', bounds);
} finally {
  await b.close();
  server.close();
}
