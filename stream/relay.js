import { subscribe } from './chat.js';
import http from 'node:http';
import { readFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
const url = 'https://kripton-lab-admin.ilya427855.workers.dev';
const key = process.env.KR36_OVERLAY_TOKEN;
if (!key || key.length < 48) throw Error('KR36_OVERLAY_TOKEN missing');
const local = join(process.env.LOCALAPPDATA || process.cwd(), 'KriptonLab', 'stream');
mkdirSync(local, { recursive: true });
const journal = join(local, 'seen.txt');
const seen = new Set(existsSync(journal) ? readFileSync(journal, 'utf8').trim().split('\n') : []);
const clients = new Map(),
  host = '127.0.0.1:17336',
  channels = ['all', 'cat', 'hud', 'effects'];
const rendered = {};
let running,
  last = 0,
  stop = -1;
const now = () => Math.floor(Date.now() / 1000);
const online = () => clients.has('all') || channels.slice(1).every((k) => clients.has(k));
const audio = () => [0, 1, 2].every((i) => existsSync(join(local, 'radio' + i + '.wav')));
async function call(data) {
  const res = await fetch(url + '/v7/relay', {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, time: now(), nonce: crypto.randomUUID() }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw Error('relay ' + res.status);
  return res.json();
}
const ack = (ack, e) => call({ ack, id: e.id, lease: e.lease });
const files = {
  '/scene.css': ['scene.css', 'text/css'],
  '/cards.js': ['cards.js', 'text/javascript'],
  '/overlay.js': ['presentation.js', 'text/javascript'],
  '/overlay.css': ['presentation.css', 'text/css'],
  '/companion.png': ['../source/companion.png', 'image/png'],
  '/cat.js': ['../source/companion.js', 'text/javascript'],
  '/kr36.png': ['../source/kr36.png', 'image/png'],
};
function handler(req, res) {
  const path = req.url;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' https://static-cdn.jtvnw.net; frame-ancestors 'none'; object-src 'none'",
  );
  const reject = () => {
    res.writeHead(403);
    res.end();
  };
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== 'http://' + host) ||
    ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])
  )
    return reject();
  if (
    (path === '/done' || path === '/rendered') &&
    req.method === 'POST' &&
    req.headers.origin === 'http://' + host &&
    Number(req.headers['content-length']) <= 200
  ) {
    let body = '';
    req.on('data', (b) => (body += b));
    req.on('end', async () => {
      try {
        if (path === '/rendered') {
          const { kind, channel } = JSON.parse(body);
          if (
            !clients.has(channel) ||
            !['hud', 'reaction', 'audio', 'rig', 'chat', 'alert', 'effect'].includes(kind)
          )
            return reject();
          rendered[kind] = now();
          return res.end('ok');
        }
        const e = running;
        if (!e || e.id !== JSON.parse(body).id) return reject();
        await ack('delivered', e);
        running = null;
        res.end('ok');
      } catch {
        reject();
      }
    });
    return;
  }
  if (req.method !== 'GET') return reject();
  if (path === '/status') {
    res.setHeader('Content-Type', 'application/json');
    return res.end(
      JSON.stringify({
        online: online(),
        release: '7.1.0',
        chat: chat.ready,
        chatEnabled: enabled && settings.chatEnabled === true,
        echoFilter: enabled && settings.bots === false,
        alertsEnabled: enabled && settings.alerts === true,
        soundEnabled: enabled && !settings.mute && settings.volume > 0 && settings.catVolume > 0,
        busy: !!running,
        audio: audio(),
        connected: now() - last < 20,
        channels: [...clients.keys()],
        rendered,
      }),
    );
  }
  if (path.startsWith('/events/')) {
    const k = path.slice(8);
    if (
      (!channels.includes(k) && k !== 'chat') ||
      clients.has(k) ||
      (k !== 'chat' && (k === 'all' ? channels.some((v) => clients.has(v)) : clients.has('all')))
    )
      return reject();
    res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    clients.set(k, res);
    res.on('close', () => {
      if (clients.get(k) === res) {
        clients.delete(k);
        if (k !== 'chat') since = now();
      }
    });
    return;
  }

  // Use our own document instead of Chromium's inline image viewer under strict CSP.
  if (/^\/scene\/(starting|ending|brb)\.png$/.test(path)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(
      '<!doctype html><html lang="ru"><link rel="stylesheet" href="/scene.css"><img alt="" src="' +
        path.slice(6) +
        '"></html>',
    );
  }
  let entry =
    path === '/chat' || channels.includes(path.slice(1))
      ? ['presentation.html', 'text/html']
      : files[path];
  if (/^\/radio[012]\.wav$/.test(path)) entry = [join(local, path.slice(1)), 'audio/wav'];

  if (/^\/(tap|glass|purr|rustle|chime)\.wav$/.test(path))
    entry = [new URL('../source' + path, import.meta.url), 'audio/wav'];
  if (/^\/(follow|raid|sub|gift|bits)\.png$/.test(path))
    entry = ['../branding/winter/alerts' + path, 'image/png'];
  if (/^\/(ending|starting|brb)\.png$/.test(path))
    entry = ['../branding/winter/obs' + path, 'image/png'];
  if (!Array.isArray(entry)) return reject();
  try {
    const bytes = readFileSync(
      entry[1] === 'audio/wav' ? entry[0] : new URL(entry[0], import.meta.url),
    );
    res.setHeader('Content-Type', entry[1]);
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
}

let settings = {},
  enabled = false;
const chat = subscribe(
  (p) => {
    if (p.owner && enabled) {
      const dst = clients.get('all') || clients.get('cat');
      if (dst && dst.writableLength < 65536)
        dst.write('data: ' + JSON.stringify({ ownerLine: p.key }) + '\n\n');
    }
    const c = clients.get('chat');
    if (c && enabled && settings.chatEnabled && c.writableLength < 65536)
      c.write('data: ' + JSON.stringify({ chat: p }) + '\n\n');
  },
  () => settings,
);
const send = (x) => {
  enabled = !x.clear;
  settings = x.settings || {};

  for (const [k, r] of clients) {
    const packet =
      k === 'chat' ? { settings, clear: x.clear || !settings.chatEnabled, stop: x.stop } : { ...x };
    if (k !== 'all' && k !== 'cat') delete packet.alerts;
    if (k !== 'all') {
      if (k !== 'hud') delete packet.hud;
      if (k !== 'cat') delete packet.reaction;
      if (k === 'hud' || k === 'chat') delete packet.effect;
    }
    r.write('data: ' + JSON.stringify(packet) + '\n\n');
  }
};
http
  .createServer(handler)
  .listen(17336, '127.0.0.1', () => console.log('KR36 overlay on http://' + host));
let wait = 5000;
const recent = new Map();
let since = now();
for (;;) {
  try {
    if (clients.size) {
      const x = await call({ online: online() && audio() });
      last = now();
      if (stop !== x.stop || x.clear) {
        running = null;
        if (stop !== -1 || x.clear) since = last;
        stop = x.stop;
      }
      for (const [k, at] of recent) if (at < last - 120) recent.delete(k);
      const fresh = (y) => {
        const k = JSON.stringify(y);
        if (y.at <= since || recent.has(k)) return false;
        recent.set(k, last);
        return true;
      };
      if (x.alerts) x.alerts = x.alerts.filter(fresh);
      if (x.hud) x.hud = x.hud.filter(fresh);
      if (x.reaction && !fresh(x.reaction)) delete x.reaction;
      if (x.effect) {
        const e = x.effect;
        if (!online() || seen.has(e.id)) {
          await ack('failed', e);
          delete x.effect;
        } else {
          appendFileSync(journal, e.id + '\n', { flush: true });
          seen.add(e.id);
          await ack('started', e);
          running = e;
          x.effect = { id: e.id, kind: e.kind, duration: e.duration };
        }
      }
      send(x);
    }
    wait = 5000;
  } catch {
    since = now();
    send({ clear: true });
    wait = Math.min(30000, wait * 2);
  }
  await delay(wait);
}
