import fs from 'node:fs';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const bot =
  process.env.KR36_BOT_PATH ||
  join(process.env.USERPROFILE, 'Desktop', 'Бот стример', 'Streamer.bot.exe');
const actions = read(join(dirname(bot), 'data', 'actions.json')).actions;
const active = actions.filter(
  (x) => x.enabled && x.triggers.some((t) => t.type === 133 && t.enabled),
);
assert.equal(active.length, 1);
const x = active[0];
assert.equal(x.name, 'KR36 · V7');
assert(
  Buffer.from(x.subActions[0].byteCode, 'base64').toString().replaceAll('\r\n', '\n') ===
    fs.readFileSync('stream/KR36.cs', 'utf8').replaceAll('\r\n', '\n'),
);
for (const id of [101, 102, 103, 104, 105, 107, 112, 133])
  assert.equal(x.triggers.filter((t) => t.enabled && t.type === id).length, 1);
const dir = join(process.env.APPDATA, 'obs-studio', 'basic', 'scenes');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
assert.equal(files.length, 1);
const scene = read(join(dir, files[0]));
let expected = ['all', 'chat', 'scene/starting.png', 'scene/brb.png', 'scene/ending.png'];
for (const route of expected)
  assert.equal(
    scene.sources.filter(
      (x) => x.settings.url === 'http://127.0.0.1:17336/' + route && !x.settings.is_local_file,
    ).length,
    1,
  );
assert.equal(
  scene.sources.filter(
    (s) =>
      s.name === 'Уведы донаты' &&
      new URL(s.settings.url).host === 'widgets.donatty.com' &&
      /^\/donations\/?$/.test(new URL(s.settings.url).pathname) &&
      s.settings.reroute_audio &&
      !s.muted &&
      s.settings.css.replaceAll('\r\n', '\n') ===
        fs.readFileSync('stream/donatty.css', 'utf8').replaceAll('\r\n', '\n'),
  ).length,
  1,
);
console.log('One current handler, eight triggers, OBS local sources and Donatty configured');
