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
assert.equal(db.db.prepare('SELECT result FROM kr36_visits WHERE uid=1').get().result, 'existing');
// Simulate a post-migration signup only in the isolated in-memory fixture.
db.db.exec('DELETE FROM kr36_visits WHERE uid=1');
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
          body:
            "<script>opener.postMessage({kr36:'local-session'},'" + site + "');close()</script>",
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
  await p.context().route(origin + '/auth/login**', (r) =>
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

  p.on('dialog', (d) => d.accept());
  await p.waitForSelector('#tour[open]');
  await p.screenshot({ path: 'test-results/intro.png' });
  await p.getByText('Пропустить', { exact: true }).click();
  await p.waitForSelector('#tour', { state: 'hidden' });
  for (const width of [1440, 390, 320, 375, 768, 1024, 1920, 1366]) {
    await p.setViewportSize({ width, height: 900 });
    for (const route of [
      'home',
      'top',
      'viewer/viewer1',
      'inbox',
      'dress',
      'profile',
      'achievements',
      'collection',
      'quests',
      'history',
      'help',
      'settings7',
      'shop',
      'events',
      'lab',
      'cat',
      'capsule',
      'experiment',
      'craft',
    ]) {
      await p.evaluate((k) => (location.hash = k), route);
      await p.waitForFunction(
        (k) =>
          location.hash === '#' + k && document.querySelector('#page').hidden === (k === 'home'),
        route,
      );
      await p.waitForTimeout(75);
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
        route + ' ' + width,
      );
      assert(
        !/LAB V[1-7]|D1|Worker|legacy|migration|RTP|V4.8/i.test(
          await p.locator('body').innerText(),
        ),
        route,
      );
      if ([1366, 390].includes(width))
        await p.screenshot({
          path: 'test-results/' + route.replace('/', '-') + '-' + width + '.png',
        });
      if (route === 'capsule' || route === 'experiment') {
        assert.equal(await p.locator('table:visible').count(), 0);
        await p.getByRole('button', { name: 'Правила и вероятности', exact: true }).click();
        assert.equal(await p.locator('#detail tr').count(), 13);
        await p.keyboard.press('Escape');
      }
      if (route === 'achievements') {
        await p.fill('[type=search]', '730');
        assert.equal(await p.locator('#page .shelf article').count(), 1);
      }
      if (route === 'settings7' && width === 1366) {
        await p.locator('#page details summary').click();
        await p.waitForSelector('#page details h3');
      }
    }
  }
  await p.goBack();
  await p.waitForURL('**/#experiment');
  await p.goForward();
  await p.waitForURL('**/#craft');
  await p.goto(site + '/kripton-lab/#capsule');
  await p.locator('#page .primary').first().click();
  await p.waitForFunction(() => document.querySelector('#notice7').textContent.includes('Остаток'));
  await p.goto(site + '/kripton-lab/#cat');
  await p.locator('#companion button').first().click();
  await p.waitForFunction(() =>
    document.querySelector('#companion').textContent.includes('22 / 100'),
  );
  await p.goto(site + '/kripton-lab/#inbox');
  await p.getByText('Прочитать все', { exact: true }).click();
  await p.waitForSelector('#bell:not(.unread)');
  await p.goto(site + '/kripton-lab/#help');
  await p.getByText('Взять паузу', { exact: true }).click();
  await p.waitForSelector('button:has-text("Возобновить участие")');
  await p.goto(site + '/kripton-lab/#experiment');
  assert(await p.locator('#page .primary').first().isDisabled());
  await p.goto(site + '/kripton-lab/#lab');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.evaluate(() => (document.documentElement.style.zoom = '200%'));
  await p.waitForTimeout(350);
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.evaluate(() => (document.documentElement.style.zoom = '100%'));
  await p.goto(site + '/kripton-lab/#cat');
  await p.reload();
  await p.waitForSelector('#companion h3');
  await p.waitForSelector('#oauth .face');
  assert.equal(new URL(p.url()).hash, '#cat');
  await p.waitForFunction(() =>
    document.querySelector('#companion').textContent.includes('22 / 100'),
  );
  assert.equal(
    await p.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage]).includes('local-session'),
    ),
    false,
  );
  assert.equal(
    db.db.prepare("SELECT count(*) n FROM v7_sessions WHERE token LIKE 'device:%'").get().n,
    1,
  );
  assert.equal(
    db.db
      .prepare('SELECT count(*) n FROM v7_sessions WHERE token=?')
      .get(await hash('local-session')).n,
    0,
  );
  console.log('F5 keeps the same account and progress without a second OAuth click');
  assert.equal(await p.locator('#tour[open]').count(), 0);
  await p.goto(site + '/kripton-lab/#settings7');
  await p.locator('#page button:has-text("Как это работает")').click();
  for (let i = 0; i < 3; i++) await p.locator('#tour .primary').click();
  await p.locator('#tour .primary').click();
  await p.waitForSelector('#tour', { state: 'hidden' });
  await p.reload();
  await p.waitForSelector('#oauth .face');
  await p.getByRole('button', { name: 'Выйти', exact: true }).click();
  await p.waitForSelector('#page button:has-text("Войти через Twitch")');
  await p.reload();
  await p.waitForSelector('#page button:has-text("Войти через Twitch")');
  assert.equal(await p.locator('#oauth .face').count(), 0);
  assert.equal(db.db.prepare('SELECT count(*) n FROM v7_sessions').get().n, 0);
  console.log('logout invalidates the session after reload');
  await p.context().setOffline(true);
  await p.locator('#weather').click();
  assert.equal(await p.locator('#flakes').evaluate((x) => x.width), 0);
  assert.deepEqual(errors, []);
  console.log('local login, routes, intro, capsule, pet, owner, keyboard, offline, CSP OK');
} finally {
  await browser.close();
}
