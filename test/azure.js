// An in-memory audience for responsive review. Every origin is intercepted, including Twitch avatars.
import { chromium } from 'playwright';
import { fixture } from './db.js';
import { api, site } from '../admin/v7.js';
import { hash } from '../admin/economy.js';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const root = site + '/kripton-lab/',
  origin = 'https://kripton-lab-admin.ilya427855.workers.dev';
const names = [
  'neon_fox',
  'northern_sky',
  'altair',
  'polar_explorer',
  'lunar_wind',
  'mira',
  'frostbite',
  'stratos',
  'kvant36',
  'cosmo_cat',
  'sirius',
  'sapphire',
];
const score = [3957, 3749, 1839, 1554, 1326, 1239, 1113, 1014, 828, 575, 455, 310];
const key = '4';
const cdn = 'https://static-cdn.jtvnw.net/';
const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {});
const logs = [],
  problems = [];
const requested = process.argv.slice(2).map(Number);
const widths = requested.length
  ? requested
  : [320, 360, 390, 768, 1366, 1920, 2560, 3200, 915, 1365];
const snapshot = async (p) => {
  await p.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images)
        .filter((im) => im.getBoundingClientRect().top < innerHeight)
        .map((im) => im.decode().catch(() => {})),
    );
  });
  await p.waitForTimeout(100);
};
function synthetic(id) {
  const colors = [
    '#e67845',
    '#5270ea',
    '#0ea59e',
    '#9873ee',
    '#e3629e',
    '#0a7eac',
    '#478aab',
    '#584cb8',
    '#cc823a',
    '#b5466a',
    '#2f995b',
    '#bb7d54',
  ];
  const color = colors[id - 1] || colors[0];
  const shape = [
    '<path d="M16 19 46 34 83 19 70 62 50 82 25 62Z" fill="#fbb77d"/><path d="M22 49 50 67 79 49 64 71 50 81 37 71" fill="white"/><path d="M33 49l8 5m26-5-8 5" stroke="#492944" stroke-width="5"/><path d="M41 64h18l-9 8" fill="#382d44"/>',
    '<path d="M0 92 38 23 66 74 81 45 100 80V100H0Z" fill="#bdd7ff"/><path d="M0 97 41 47 64 84 77 60 100 88V100H0Z" fill="#153774"/><circle cx="65" cy="26" r="9" fill="#feecaa"/>',
    '<path d="M48 7 57 37 88 48 57 59 48 90 37 59 7 48 37 37Z" fill="#c3fff8"/><circle cx="75" cy="24" r="5" fill="white"/>',
    '<circle cx="50" cy="50" r="27" fill="#d3c5ff"/><ellipse cx="50" cy="50" rx="46" ry="11" fill="none" stroke="#fff" stroke-width="5" transform="rotate(-25 50 50)"/><circle cx="23" cy="21" r="6" fill="#fff"/>',
    '<path d="M18 31 50 18 82 31 76 78 50 87 24 78Z" fill="#ffe3f0"/><path d="M28 44H72L68 62 54 68H41L27 60Z" fill="#8b315f"/><path d="M37 50v7m26-7v7" stroke="white" stroke-width="5"/>',
    '<circle cx="47" cy="49" r="30" fill="#b2dcff"/><circle cx="63" cy="37" r="27" fill="#0e5597"/><path d="M62 43l6-13 6 13 12 5-12 5-6 13-6-13-13-5Z" fill="#fff"/>',
  ];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient x2=".3" y2="1" id="g"><stop stop-color="` +
    color +
    `"/><stop offset="1" stop-color="#172743"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/>` +
    shape[(id - 1) % shape.length] +
    '</svg>'
  );
}
async function run(raw) {
  const phone = raw < 600 || raw === 915 || raw === 1365,
    zoom = raw === 3200;
  const height =
    raw === 915
      ? 412
      : raw >= 2560
        ? zoom
          ? 1620
          : 1320
        : raw >= 1600
          ? 1080
          : raw === 1366
            ? 890
            : raw === 768
              ? 1024
              : 855;
  const DB = fixture(12, { historic: true }),
    db = DB.db;
  const env = { DB, ADMIN_ORIGIN: origin, TWITCH_OWNER_ID: '88' };
  const assets = new Set();
  const ctx = await browser.newContext({
    viewport: { width: raw, height },
    deviceScaleFactor: zoom ? 0.8 : 1,
    isMobile: phone,
    hasTouch: phone,
    serviceWorkers: 'block',
  });
  ctx.setDefaultTimeout(7500);
  const record = (x) => problems.push({ raw, x });
  const now = () => Math.floor(Date.now() / 1000);
  for (const [i, n] of names.entries()) {
    db.prepare('UPDATE kr36_v4_profiles SET twitch_login=? WHERE profile_id=?').run(n, i + 1);
    const photo = cdn + 'sample-' + (i + 1) + '.png';
    if (i !== 8)
      db.prepare(
        'INSERT INTO kr36_portal(pid,avatar) VALUES(?,?) ON CONFLICT(pid) DO UPDATE SET avatar=excluded.avatar',
      ).run(i + 1, photo);
  }
  db.prepare("INSERT OR IGNORE INTO kr36_visits VALUES(?,?,'existing')").run(key, now());
  let hasLogin = false,
    pictureVersion = 1;
  await ctx.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    try {
      if (u.origin === site && u.pathname.startsWith('/kripton-lab/')) {
        const path = u.pathname.slice('/kripton-lab/'.length) || 'index.html';
        if (!/^(index\.html|privacy\.html|source\/[\w.-]+)$/.test(path)) return route.abort();
        assets.add(path);
        return route.fulfill({ path });
      }
      if (u.href.startsWith(cdn)) {
        const id = Number(u.pathname.match(/\d+/)?.[0]);
        if (id === 10) return route.abort();
        return route.fulfill({ body: synthetic(id), contentType: 'image/svg+xml' });
      }
      if (u.origin !== origin) {
        record('unexpected ' + u.hostname);
        return route.abort();
      }
      if (u.pathname === '/auth/login') {
        const proof = crypto.randomUUID();
        db.prepare('INSERT INTO v7_sessions VALUES(?,?,?,?,?)').run(
          await hash(proof),
          key,
          names[3],
          now() + 3600,
          cdn + 'sample-4.png',
        );
        hasLogin = true;
        return route.fulfill({
          contentType: 'text/html',
          body:
            "<script>opener.postMessage({kr36:'" + proof + "'},'" + site + "');close()</script>",
        });
      }
      const r = await api(
        new Request(u, { method: req.method(), headers: req.headers(), body: req.postData() }),
        env,
        u,
        now(),
      );
      const data = await r.json();
      if (!r.ok) record('API ' + u.pathname + ' ' + r.status);
      if (u.pathname === '/v7/me' && data.profile)
        Object.assign(data.profile, {
          xp: 1344,
          kr: 6,
          life: 1554,
          level: 7,
          rep: 2,
          trust: 24,
          days: 21,
          completed: 15,
          maxCombo: 33,
          badge: '[Стажёр]',
          title: 'Исследователь',
          records: [
            { mode: 0, score: 725 },
            { mode: 1, score: 11280 },
            { mode: 2, score: 850 },
          ],
          reactor: { ...data.profile.reactor, best: 11280, points: 64 },
        });
      if (u.pathname === '/v7/ranking') {
        data.total = names.length;
        const offset = (+(u.searchParams.get('page') || 1) - 1) * 10;
        data.items = names
          .map((login, i) => ({
            login,
            place: i + 1,
            score: score[i],
            avatar: i === 8 ? null : cdn + 'sample-' + (i + 1) + '-v' + pictureVersion + '.png',
          }))
          .filter((x) => x.login.includes(u.searchParams.get('q') || ''))
          .slice(offset, offset + 10);
        if (u.searchParams.get('q')) data.total = data.items.length;
        if (hasLogin)
          data.mine = { score: u.searchParams.has('period') ? 230 : 1554, place: 4, listed: true };
      }
      if (u.pathname === '/v7/reactor/top') {
        data.items = [{ login: 'cosmo_cat', place: 1, score: 855, avatar: cdn + 'sample-10.png' }];
        data.total = 1;
      }
      return route.fulfill({
        status: r.status,
        headers: Object.fromEntries(r.headers),
        body: JSON.stringify(data),
      });
    } catch (e) {
      record(e.message);
      return route.abort();
    }
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => record(e.message));
  const capture = async (page) => {
    // Trigger native lazy loading before taking a full page screenshot.
    if (['guest', 'top', 'home'].includes(page)) {
      const last = p.locator('.ranking .player').last();
      await last.scrollIntoViewIfNeeded();
      await p.waitForFunction(() =>
        Array.from(document.querySelectorAll('.ranking .player img')).every((im) => im.complete),
      );
      await p.evaluate(() => window.scrollTo(0, 0));
    }
    if (!phone) await p.mouse.move(0, 0);
    await snapshot(p);
    const ui = await p.evaluate(() => {
      const wide = Array.from(document.querySelectorAll('body *'))
        .filter((x) => {
          const b = x.getBoundingClientRect();
          return (
            b.width > 0 &&
            (b.right > innerWidth + 0.5 || b.left < -0.5) &&
            !x.closest('svg,.hero,.illustration,.emblem,.skip-link,#cat,#flakes,[hidden]')
          );
        })
        .map((x) => x.tagName + '.' + x.className)
        .slice(0, 4);
      const gap = document.documentElement.scrollWidth - innerWidth;
      return {
        gap,
        wide,
        panel: getComputedStyle(document.body, '::before').backgroundImage.includes('observatory'),
        fonts: [...document.fonts].map((x) => [x.family, x.status]),
        vw: innerWidth,
      };
    });
    logs.push({ page, raw, ...ui });
    if (ui.gap > 1) record('overflow ' + page + ' ' + ui.gap);
    if (page !== 'privacy') {
      const failures = await p.evaluate(() => {
        const issues = [];
        for (const item of document.querySelectorAll(
          '.mast nav a,.standings .player strong,.options a',
        )) {
          if (!item.getClientRects().length) continue;
          if (item.scrollWidth > item.clientWidth + 1) issues.push(item.textContent);
        }
        return issues;
      });
      if (failures.length) record('wide button ' + page + ' ' + failures.join(','));
    }
    if (page !== 'privacy' && ui.panel !== (!phone && raw >= 1320)) record('art ' + page);
    const jpg = raw >= 1300;
    if (raw === 390 && ['top', 'profile', 'lab', 'home', 'guest', 'experiment'].includes(page)) {
      await p.screenshot({
        path: 'test-results/phone-' + page + '.png',
        animations: 'disabled',
      });
    }
    await p.screenshot({
      path: 'test-results/blue-' + page + '-' + raw + (jpg ? '.jpg' : '.png'),
      ...(jpg ? { quality: 88 } : {}),
      fullPage: true,
      animations: 'disabled',
    });
  };
  try {
    await p.goto(root + '#top');
    await p.locator('.standings .player').last().waitFor();
    if (raw === 768) {
      // Guest, so no session clock is changed. Simulate a tab left open for six hours.
      pictureVersion = 2;
      await p.evaluate(() => {
        const real = Date.now;
        Date.now = () => real() + 21600001;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await p.locator('.podium img[src*="-v2.png"]').first().waitFor();
      await p.reload();
      await p.locator('.standings .player').last().waitFor();
    }
    if (raw === 1366 || raw === 390) {
      await p.evaluate(() => (location.hash = 'home'));
      await p.waitForSelector('#home:not([hidden])');
      await capture('guest');
      assert.equal(await p.locator('#dashboard .launch-core').count(), 0);
      assert.equal(await p.locator('.hero-note a').count(), 2);
      await p.evaluate(() => (location.hash = 'top'));
    }
    await p.locator('#oauth:enabled').click();
    await p.locator('#oauth .face').waitFor();
    await p.locator('.player.self').waitFor();
    await capture('top');
    assert.equal(await p.locator('.ranking .player').count(), 10);
    assert.equal(await p.locator('.player.self .face img').count(), 1);
    assert.equal(await p.locator('.standings a[data-place="9"] img').count(), 0);
    await p.locator('.standings a[data-place="10"] img').waitFor({ state: 'detached' });
    assert.equal(
      (await p.locator('.standings a[data-place="10"] .face').textContent()).trim().toUpperCase(),
      'CO',
    );
    assert.match(await p.locator('.myplace').innerText(), /№4.*1\s?554 XP/);
    assert(await p.locator('#balance').isVisible());
    if (raw === 1366 || raw === 390) {
      const repeated = async (query) => {
        const response = p.waitForResponse((r) => {
          const u = new URL(r.url());
          return u.pathname === '/v7/ranking' && u.searchParams.get(query[0]) === query[1];
        });
        await p.locator('#refresh7').click();
        await response;
      };
      await p.getByRole('button', { name: 'Дальше', exact: true }).click();
      await p.locator('a.player[data-place="11"]').waitFor();
      await repeated(['page', '2']);
      await p.locator('a.player[data-place="12"]').waitFor();
      const input = p.locator('.rank-filter input');
      await input.fill('cosmo');
      await input.press('Enter');
      await p.locator('a.player[data-place="10"]').waitFor();
      await repeated(['q', 'cosmo']);
      await p.locator('a.player[data-place="10"]').waitFor();
      assert.equal(await input.inputValue(), 'cosmo');
      assert.equal(await p.locator('.ranking .player').count(), 1);
      await p.evaluate(() => (location.hash = 'reactor/top'));
      const fallback = p.locator('.rx-list article .rx-avatar');
      await fallback.scrollIntoViewIfNeeded();
      assert.equal(await fallback.innerText(), 'C');
    }
    await p.locator('.mast nav a[href="#profile"]').click();
    await p.locator('.identity .face img').waitFor();
    await p.waitForFunction(() => document.querySelector('.standing b')?.textContent === '№4');
    await capture('profile');
    assert.equal(await p.locator('.scores .score').count(), 3);
    if (raw === 1366 || raw === 390) {
      for (const k of [
        'lab',
        'shop',
        'collection',
        'achievements',
        'quests',
        'settings',
        'help',
        'home',
        'experiment',
        'reactor',
      ]) {
        await p.evaluate((k) => (location.hash = k), k);
        await p.waitForFunction(
          (k) => document.querySelector('#page').getAttribute('data-screen') === k,
          k,
        );
        await p.waitForTimeout(240);
        await capture(k);
      }
      await p.goto(root + 'privacy.html');
      await capture('privacy');
    }
    assert(assets.has('source/orbit-36.woff2') && assets.has('source/station-text.woff2'));
    for (const name of ['observatory', 'chamber'])
      assert.equal(
        assets.has('source/' + name + '.webp'),
        !phone && raw >= 1320,
        name + ' at ' + raw,
      );
    console.log(
      'OK',
      raw,
      height,
      phone ? 'touch' : 'mouse',
      'desktop art',
      assets.has('source/observatory.webp'),
    );
  } finally {
    await ctx.close();
    db.close();
  }
}
try {
  mkdirSync('test-results', { recursive: true });
  for (const width of widths) await run(width);
  assert.deepEqual(problems, []);
} finally {
  writeFileSync(
    'test-results/azure-' + widths[0] + '.json',
    JSON.stringify({ logs, problems }, null, 2),
  );
  if (problems.length) console.log('problems', problems.slice(0, 4));
  await browser.close();
}
