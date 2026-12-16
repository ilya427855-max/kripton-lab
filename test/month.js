// A real persistent Chromium profile, but only local HTML, simulated Twitch and an in-memory Worker.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { chromium } from 'playwright';
import { fixture } from './db.js';
import { api, site } from '../admin/v7.js';
import { localGrant } from './grant-fixture.js';

const origin = 'https://kripton-lab-admin.ilya427855.workers.dev',
  base = site + '/kripton-lab/';
mkdirSync('test-results', { recursive: true });
const parent = realpathSync('test-results'),
  folder = mkdtempSync(resolve(parent, 'month-'));
const DB = fixture(3, { historic: true });
const t = 1797010000,
  day = 86400;
const grant = localGrant(DB, origin),
  originalFetch = globalThis.fetch;
globalThis.fetch = grant.fetch;
let ctx,
  now = t,
  popup = 0,
  uid = '2',
  blocked = false,
  clientErrors = [],
  errors = [];
async function open(offset) {
  now = t + offset;
  ctx = await chromium.launchPersistentContext(folder, {
    ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
    headless: true,
    serviceWorkers: 'block',
    viewport: { width: 1190, height: 820 },
    args: ['--disable-background-networking'],
  });
  ctx.setDefaultTimeout(9000);
  ctx.on('page', (p) => p.on('pageerror', (e) => clientErrors.push(e.message)));
  await ctx.route('**/*', async (route) => {
    try {
      const req = route.request(),
        u = new URL(req.url());
      if (u.origin === site) {
        if (!req.url().startsWith(base)) return route.abort();
        const path = u.pathname.slice('/kripton-lab/'.length) || 'index.html';
        return /^(index\.html|source\/[\w.-]+)$/.test(path)
          ? route.fulfill({ path })
          : route.abort();
      }
      if (u.origin !== origin || blocked) return route.abort();
      if (u.pathname === '/auth/login') {
        popup++;
        const token = await grant.issue(uid, now);
        return route.fulfill({
          contentType: 'text/html',
          body:
            "<script>opener.postMessage({kr36:'" + token + "'},'" + site + "');close()</script>",
        });
      }
      const r = await api(
        new Request(u, { method: req.method(), headers: req.headers(), body: req.postData() }),
        grant.env,
        u,
        now,
      );
      return route.fulfill({
        status: r.status,
        headers: Object.fromEntries(r.headers),
        body: await r.text(),
      });
    } catch (e) {
      errors.push(e.message);
      return route.abort();
    }
  });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date(now * 1000));
  await p.goto(base + '#settings');
  await p.locator('#oauth:enabled').waitFor();
  return p;
}
const close = async () => {
  await ctx.close();
  ctx = null;
};
const account = async (p, login) => {
  await p.locator('#oauth .face').waitFor();
  await p.locator('#oauth:enabled').waitFor();
  await p
    .getByText(/Вход на этом устройстве сохранён до/)
    .first()
    .waitFor();
  const credential = await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const db = indexedDB.open('kr36-viewer', 1);
        db.onerror = () => reject(db.error);
        db.onsuccess = () => {
          const read = db.result.transaction('session').objectStore('session').get('active');
          read.onsuccess = () =>
            resolve({
              extractable: read.result.privateKey.extractable,
              type: read.result.privateKey.type,
              names: Object.keys(read.result).sort(),
            });
          db.result.close();
        };
      }),
  );
  assert.deepEqual(credential, {
    extractable: false,
    type: 'private',
    names: ['privateKey', 'pub'],
  });
  assert.equal(
    DB.db
      .prepare("SELECT login FROM v7_sessions WHERE token LIKE 'device:month:%' AND expires>?")
      .get(now)?.login,
    login,
  );
};
async function guest(p) {
  await p.getByRole('button', { name: 'Войти через Twitch', exact: true }).last().waitFor();
  assert.equal(await p.locator('#oauth .face').count(), 0);
}
try {
  let p = await open(0);
  await p.locator('#oauth').click();
  await account(p, 'viewer2');
  const saved = DB.db.prepare('SELECT expires FROM v7_sessions').get().expires;
  assert.equal(saved, t + 30 * day);
  await p.reload();
  await account(p, 'viewer2');
  await p.close();
  p = await ctx.newPage();
  await p.clock.setFixedTime(new Date(t * 1000));
  await p.goto(base + '#settings');
  await account(p, 'viewer2');
  assert.equal(popup, 1);
  console.log('OK login ticket, F5 and a different tab, same non-exportable device key');
  await close();
  p = await open(29 * day);
  await account(p, 'viewer2');
  assert.equal(grant.requests, 1);
  assert.equal(popup, 1);
  blocked = true;
  await p.reload();
  await p.locator('#notice7 button').first().waitFor();
  blocked = false;
  await p.reload();
  await account(p, 'viewer2');
  assert.equal(popup, 1);
  assert.equal(DB.db.prepare('SELECT expires FROM v7_sessions').get().expires, saved);
  console.log('OK full process restart on day 29, offline F5 and recovery, no new login');
  await close();
  p = await open(30 * day);
  await guest(p);
  assert.equal(popup, 1);
  await p.locator('#oauth').click();
  await account(p, 'viewer2');
  await p.getByRole('button', { name: 'Выйти', exact: true }).click();
  await guest(p);
  await close();
  p = await open(30 * day + 3601);
  await guest(p);
  assert.equal(popup, 2);
  uid = '3';
  await p.locator('#oauth').click();
  await account(p, 'viewer3');
  grant.allowed = false;
  await close();
  p = await open(31 * day);
  await guest(p);
  assert.equal(popup, 3);
  assert.equal(DB.db.prepare('SELECT count(*) n FROM v7_sessions WHERE expires>?').get(now).n, 0);
  assert.equal(DB.db.prepare('SELECT * FROM v7_drift').get(), undefined);
  assert.deepEqual(clientErrors, []);
  assert.deepEqual(errors, []);
  console.log(
    'OK exact day-30 expiry, logout survives restart, new account and revoked authorization',
  );
} finally {
  globalThis.fetch = originalFetch;
  if (ctx) await close();
  DB.db.close();
  if (dirname(realpathSync(folder)) === parent && /^month-[A-Za-z0-9_-]{6}$/.test(basename(folder)))
    rmSync(folder, { recursive: true, maxRetries: 4, retryDelay: 250 });
}
