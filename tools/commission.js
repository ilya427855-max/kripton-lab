import { readFileSync, readdirSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { resolve, join, dirname, basename } from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const parse = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const sha = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const same = (x, y) => sha(x) === sha(y);
const [mode, root] = process.argv.slice(2);
const folder = resolve(root);
const backups = resolve(process.env.LOCALAPPDATA, 'KriptonLab', 'Backups');
assert.equal(dirname(folder), backups);
const dataDir = dirname(
  process.env.KR36_BOT_PATH ||
    join(process.env.USERPROFILE, 'Desktop', 'Бот стример', 'Streamer.bot.exe'),
);
const sceneDir = join(process.env.APPDATA, 'obs-studio', 'basic', 'scenes');
const names = readdirSync(join(folder, 'obs-basic', 'scenes')).filter((n) => n.endsWith('.json'));
assert.equal(names.length, 1);
const sourceFile = join(sceneDir, names[0]),
  actionFile = join(dataDir, 'data', 'actions.json');
const oldScene = parse(join(folder, 'obs-basic', 'scenes', names[0])),
  oldBot = parse(join(folder, 'bot', 'actions.json'));
function source(scene, name) {
  const matches = scene.sources.filter((x) => x.name === name && x.id === 'browser_source');
  assert.equal(matches.length, 1, 'Expected one ' + name);
  return matches[0];
}
function position(item, x, y, scale) {
  assert.equal(item.align, 5);
  assert.equal(item.bounds_type, 0);
  item.pos = { x: (x * 4) / 3, y: (y * 4) / 3 };
  item.pos_rel = { x: (x - 960) / 540, y: (y - 540) / 540 };
  item.scale = { x: (scale * 4) / 3, y: (scale * 4) / 3 };
  item.scale_rel = { x: (scale * 1080) / item.scale_ref.y, y: (scale * 1080) / item.scale_ref.y };
}

const donationWidget = process.env.KR36_DONATION_WIDGET;
if (donationWidget) {
  let endpoint;
  try {
    endpoint = new URL(donationWidget);
  } catch {
    throw Error('Invalid widget');
  }
  assert(
    endpoint.origin === 'https://widgets.donatty.com' &&
      !endpoint.username &&
      !endpoint.password &&
      /^\/donations\/?$/.test(endpoint.pathname) &&
      endpoint.search.length > 12 &&
      !endpoint.hash,
    'Expected the direct donation widget',
  );
}
function prepare(scene, bot) {
  const host = 'http://127.0.0.1:17336/';
  const changes = [
    ['Хаб-кот', 'all'],
    ['Чат', 'chat'],
    ['Скоро начнём', 'starting.png'],
    ['Скоро приду', 'brb.png'],
    ['Браузер', 'ending.png'],
  ];
  for (const [name, route] of changes) {
    const s = source(scene, name);
    if (route.endsWith('.png'))
      assert(
        scene.sources.some(
          (x) =>
            x.name ===
              { 'starting.png': 'Скоро стрим 1', 'brb.png': 'Пауза', 'ending.png': 'Конец' }[
                route
              ] && x.settings.items.some((i) => i.name === name),
        ),
      );
    Object.assign(s.settings, {
      url: host + (route.endsWith('.png') ? 'scene/' : '') + route,
      css: '',
      is_local_file: false,
      local_file: '',
      width: route === 'chat' ? 450 : 1920,
      height: route === 'chat' ? 580 : 1080,
      fps_custom: true,
      fps: 30,
      shutdown: false,
      reroute_audio: true,
    });
    s.monitoring_type = 0;
  }
  const donate = source(scene, 'Уведы донаты');
  assert.equal(new URL(donate.settings.url).origin, 'https://widgets.donatty.com');
  if (donationWidget) donate.settings.url = donationWidget;
  assert(
    /^\/donations\/?$/.test(new URL(donate.settings.url).pathname),
    'Select the direct New Donation widget before installation',
  );
  donate.settings.css = readFileSync('stream/donatty.css', 'utf8');
  donate.settings.reroute_audio = true;
  donate.monitoring_type = 0;
  donate.volume = Math.min(0.22, donate.volume);
  for (const sc of scene.sources.filter((s) =>
    s.settings?.items?.some((i) => i.name === 'Хаб-кот'),
  )) {
    const items = sc.settings.items;
    for (const item of items) {
      if (item.name === 'Хаб-кот') position(item, 0, 0, 1);
      if (item.name === 'Чат') position(item, 24, 181, 0.88);
      if (item.name === 'Уведы донаты') position(item, 625, 145, 0.35);
    }
  }
  const active = bot.actions.filter(
    (x) => x.enabled && x.triggers.some((t) => t.type === 133 && t.enabled),
  );
  assert.equal(active.length, 1);
  const action = active[0];
  assert.equal(action.name, 'KR36 · V7');
  assert.equal(action.subActions.length, 1);
  const sub = action.subActions[0];
  assert.equal(sub.type, 99999);
  assert(Buffer.from(sub.byteCode, 'base64').toString().includes('kr36_bot_token'));
  sub.byteCode = readFileSync('stream/KR36.cs').toString('base64');
  sub.precompile = true;
  for (const type of [133, 101, 102, 103, 104, 105, 107, 112]) {
    if (!action.triggers.some((t) => t.type === type))
      action.triggers.push({
        ...action.triggers.find((t) => t.type === 133),
        type,
        id: crypto.randomUUID(),
      });
    assert.equal(action.triggers.filter((t) => t.type === type && t.enabled).length, 1);
  }
  return { scene, bot };
}
function save(file, obj) {
  const tmp = file + '.kr36-next';
  writeFileSync(tmp, JSON.stringify(obj, null, 2), { flag: 'wx' });
  assert(same(parse(tmp), obj));
  renameSync(tmp, file);
  assert(same(parse(file), obj));
}
const plan = join(folder, 'integration.json');
if (mode === 'stage') {
  assert(!existsSync(plan));
  const result = prepare(structuredClone(oldScene), structuredClone(oldBot));
  const twice = prepare(structuredClone(result.scene), structuredClone(result.bot));
  assert(same(twice, result), 'Non-idempotent preparation');
  assert.equal(result.bot.actions.length, oldBot.actions.length);
  assert.equal(result.scene.sources.length, oldScene.sources.length);
  for (const x of ['Уведы донаты', 'Сбор средств'])
    assert(
      source(result.scene, x).settings.url ===
        (x === 'Уведы донаты' && donationWidget
          ? donationWidget
          : source(oldScene, x).settings.url),
    );
  save(plan, result);
  console.log(
    'Staged twice, stable IDs, no duplicated action, fundraising and donation routes verified, scene count',
    result.scene.sources.filter((s) => s.id === 'scene').length,
  );
} else if (mode === 'install' || mode === 'restore') {
  const next = parse(plan),
    restore = mode === 'restore';
  const actual = [parse(sourceFile), parse(actionFile)],
    original = [oldScene, oldBot],
    candidate = [next.scene, next.bot];
  const from = restore ? candidate : original,
    to = restore ? original : candidate;
  if (!same(actual, from)) {
    assert(same(actual, to), 'Settings changed, take new snapshot. No overwrite.');
    console.log('Already installed');
    process.exit(0);
  }
  save(sourceFile, to[0]);
  try {
    save(actionFile, to[1]);
  } catch (err) {
    save(sourceFile, from[0]);
    throw err;
  }
  console.log(mode, 'verified from disk', basename(folder));
} else throw Error('Expected stage, install or restore');
