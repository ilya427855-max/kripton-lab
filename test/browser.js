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
        Math.floor(Date.now() / 1000),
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
        const hidden = /Правила и (вероятности|результаты)|шанс|выплата, XP|исход|вес исхода|weight_bps|%|RTP|NaN|undefined/iu;
        assert.equal(await p.locator('#page table, #page [data-odds]').count(), 0);
        assert.doesNotMatch(await p.locator('#page').textContent(), hidden);
        if ([320, 1366].includes(width))
          await p.screenshot({ path: 'test-results/clean-' + route + '-' + width + '.png' });
        await p.locator('#page .setup .primary').click();
        await p.locator('#detail[open]').waitFor();
        assert.equal(await p.locator('#detail table, #detail tr').count(), 0);
        const text = await p.locator('#detail').textContent();
        assert.doesNotMatch(text, hidden);
        assert.match(text, /Цена \d+ XP/);
        assert.match(text, /Можно потерять до \d+ XP/);
        assert.equal(await p.locator('#detail').getByText('Подтвердить', { exact: true }).count(), 1);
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
  // Observe actual drawing coordinates through successive frames and background suspension.
  await p.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.arc;
    window.samples = [];
    CanvasRenderingContext2D.prototype.arc = function (...args) {
      if (this.canvas.id === 'flakes' && window.samples.length < 3000)
        window.samples.push([args[0], args[1], args[2]]);
      return original.apply(this, args);
    };
  });
  await p.waitForFunction(() => window.samples.length > 450);
  const down = await p.evaluate(() => {
    const samples = window.samples;
    for (const point of samples.slice(0, 40)) {
      const path = samples.filter((x) => x[2] === point[2]).map((x) => x[1]);
      if (path.length >= 4 && path.slice(1, 4).every((v, i) => v > path[i]))
        return path.slice(0, 4);
    }
  });
  assert(down);
  console.log('snow Y', down);
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await p.locator('#flakes').evaluate((x) => x.width), 0);
  await p.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForSelector('#flakes:visible');
  db.db.exec('UPDATE rx_policy SET enabled=1');
  const playModes = async (frame) => {
    for (const mode of ['Штатный', 'Форсаж', 'Критический']) {
      await frame.getByRole('button', { name: mode, exact: true }).click();
      await frame.getByRole('button', { name: 'Тренировка', exact: true }).click();
      await frame.getByText('Стабилизировать', { exact: true }).click();
      const end = frame.getByText('Завершить попытку', { exact: true });
      if (await end.evaluateAll((nodes) => nodes.some((n) => !n.disabled))) await end.click();
      await frame.getByText('Играть снова', { exact: true }).click();
      await frame.getByText('Завершить попытку', { exact: true }).click();
      await frame.getByText('Выбрать режим', { exact: true }).click();
    }
  };
  await p.goto(site + '/kripton-lab/#reactor');
  await p.waitForSelector('.rx-core');
  await p.screenshot({ path: 'test-results/playing.png' });
  await playModes(p);
  await p.goto(site + '/kripton-lab/#reactor/history');
  await p.reload();
  await p.getByRole('button', { name: 'Тренировки', exact: true }).click();
  await p.waitForSelector('.rx-list article:nth-child(6)');
  assert.equal(await p.locator('.rx-list article').count(), 6);

  await p.goto(site + '/kripton-lab/#reactor/daily');
  await p.waitForSelector('.rx-core');
  await p.goto(site + '/kripton-lab/#reactor/top');
  await p.waitForSelector('.rx-list');
  const extOrigin = 'https://rgt67y6vcibk4g2ggg1qx5nlk3hdu6.ext-twitch.tv';
  const demo = await browser.newPage({ viewport: { width: 360, height: 650 }, hasTouch: true });
  demo.on('pageerror', (e) => errors.push(e.message));
  demo.setDefaultTimeout(5000);
  await demo.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (u.origin === 'https://test.invalid')
      return route.fulfill({
        contentType: 'text/html',
        body: '<iframe width="320" height="515" src="' + extOrigin + '/panel.html"></iframe>',
      });
    if (u.origin === extOrigin) {
      const name = u.pathname.slice(1);
      if (!['panel.html', 'panel.js', 'reactor.css', 'core.js', 'reactor.js'].includes(name))
        return route.abort();
      return route.fulfill({ path: (name.startsWith('panel') ? 'extension/' : 'source/') + name });
    }
    if (u.hostname === 'extension-files.twitch.tv')
      return route.fulfill({
        contentType: 'application/javascript',
        body: 'window.Twitch={ext:{onAuthorized(cb){cb({})},onVisibilityChanged(){},viewer:{}}}',
      });
    if (u.origin === origin) {
      const response = await api(new Request(u, { headers: req.headers() }), env, u, now);
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    }
    return route.abort();
  });
  await demo.goto('https://test.invalid');
  const frame = demo.frameLocator('iframe');
  await playModes(frame);
  await frame.getByText('Тренировка', { exact: true }).tap();
  await frame.locator('.rx-fire').tap();
  await demo.screenshot({ path: 'test-results/test-frame.png' });
  await demo.close();
  assert.equal(db.db.prepare("SELECT count(*) n FROM rx_runs WHERE status='practice'").get().n, 6);
  assert.equal(db.db.prepare("SELECT count(*) n FROM v7_ledger WHERE kind='reactor'").get().n, 0);
  console.log(
    'Three site and isolated iframe practice modes, replay, touch, daily, persistent signed history, no guest writes',
  );
  await p.goto(site + '/kripton-lab/#capsule');
  await p.locator('#page .primary').first().click();
  await p.locator('#detail .primary').click();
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
  assert.equal(await p.getByText('Взять паузу', { exact: true }).count(), 0);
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
