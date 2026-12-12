import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { api, site } from '../admin/v7.js';
import { hash } from '../admin/economy.js';
const db = fixture(),
  origin = 'https://kripton-lab-admin.ilya427855.workers.dev';
const env = { DB: db, ADMIN_ORIGIN: origin, TWITCH_OWNER_ID: '1' };
const now = Math.floor(Date.now() / 1000);
db.db
  .prepare("INSERT INTO v7_sessions VALUES(?,'1','viewer1',?,'')")
  .run(await hash('local-session'), now + 600);
const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {});
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  p.setDefaultTimeout(6500);
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.on('console', (msg) => {
    if (/Content Security Policy/i.test(msg.text())) {
      errors.push(msg.text());
      console.log(msg.text().slice(0, 150));
    }
  });
  await p.route('**/*', async (r) => {
    const req = r.request(),
      u = new URL(req.url());
    if (u.origin === site) {
      const path = u.pathname.replace('/kripton-lab/', '') || 'index.html';
      if (!/^(index.html|source\/[\w.-]+)$/.test(path)) return r.abort();
      return r.fulfill({ path });
    }
    if (u.origin === origin) {
      if (u.pathname === '/auth/login')
        return r.fulfill({
          contentType: 'text/html',
          body: "<script>opener.postMessage({kr36:'local-session'},'" + site + "');close()</script>",
        });
      const result = await api(
        new Request(u, { method: req.method(), headers: req.headers(), body: req.postData() }),
        env,
        u,
        now,
      );
      return r.fulfill({
        status: result.status,
        headers: Object.fromEntries(result.headers),
        body: await result.text(),
      });
    }
    await r.abort();
  });
  await p
    .context()
    .route(origin + '/auth/login**', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: "<script>opener.postMessage({kr36:'local-session'},'" + site + "');close()</script>",
      }),
    );
  await p.goto(site + '/kripton-lab/');
  await p.waitForSelector('#companion h3');
  for (const width of [1920, 1366, 390, 360, 320]) {
    await p.setViewportSize({ width, height: 900 });
    const weather = p.locator('#weather');
    if ((await weather.getAttribute('aria-pressed')) === 'false') await weather.click();
    await p.screenshot({ path: 'test-results/site-' + width + '.png' });
    await weather.click();
    assert.equal(await p.locator('#flakes').evaluate((x) => x.width), 0);
    await p.reload();
    await p.waitForSelector('#companion h3');
    assert.equal(await weather.getAttribute('aria-pressed'), 'false');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
    console.log('layout, snow persistence', width);
  }
  await p.setViewportSize({ width: 1366, height: 900 });
  await p.locator('#weather').focus();
  await p.keyboard.press('Space');
  await p.locator('#oauth').click();
  await p.waitForSelector('#account h3:has-text("viewer1")');
  await p.locator('#capsule-btn').click();
  await p.locator('#odds button').first().click();
  await p.waitForFunction(() => document.querySelector('#notice7').textContent.includes('Остаток'));
  await p.locator('#games summary').click();
  await p.locator('#companion button').first().click();
  await p.waitForFunction(() => document.querySelector('#companion').textContent.includes('22 / 100'));
  await p.locator('#sector').scrollIntoViewIfNeeded();
  await p.screenshot({ path: 'test-results/profile.png' });
  await p.locator('#games summary').click();
  await p.locator('#games').scrollIntoViewIfNeeded();
  await p.screenshot({ path: 'test-results/capsule.png' });
  await p.locator('#games summary').click();
  await p.locator('#settings7 summary').first().click();
  await p.locator('#settings-body summary').click();
  await p.waitForSelector('#settings-body h3');
  assert.deepEqual(errors, []);
  console.log('local login, capsule, pet, admin, CSP OK');
} finally {
  await browser.close();
}
