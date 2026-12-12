import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const [dest, obs, bot] = process.argv.slice(2);
function read(p) {
  return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
}
function save(name, x) {
  const file = join(dest, name);
  writeFileSync(file, JSON.stringify(x, null, 2), { flag: 'wx' });
  assert.deepEqual(read(file), x);
}
if (obs === 'True') {
  const dir = join(dest, 'obs-basic', 'scenes');
  const collections = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => read(join(dir, f)))
    .filter((x) => x.sources?.some((s) => s.name === 'Хаб-кот'));
  assert.equal(collections.length, 1, 'Expected a single cat collection');
  const x = collections[0],
    cat = x.sources.find((s) => s.name === 'Хаб-кот');
  assert.equal(cat.id, 'browser_source');
  x.name = 'KRIPTON LAB V7 · проверка';
  Object.assign(cat.settings, {
    is_local_file: false,
    local_file: '',
    url: 'http://127.0.0.1:17336/all',
    width: 1920,
    height: 1080,
    reroute_audio: true,
    shutdown: false,
  });
  save('KR36-OBS.json', x);
  console.log(
    'OBS references',
    x.sources.filter((s) => s.settings?.items?.some((i) => i.name === cat.name)).length,
  );
}
if (bot === 'True') {
  const data = read(join(dest, 'bot', 'actions.json'));
  const active = data.actions.filter(
    (a) => a.enabled && a.triggers.some((t) => t.type === 133 && t.enabled),
  );
  assert.equal(active.length, 1);
  const old = active[0];
  assert.equal(old.subActions.length, 1);
  assert.equal(old.subActions[0].type, 99999);
  assert(Buffer.from(old.subActions[0].byteCode, 'base64').toString().includes('kr36_bot_token'));
  const action = structuredClone(old);
  action.id = crypto.randomUUID();
  action.name = 'KR36 · V7';
  action.enabled = false;
  action.triggers = action.triggers.filter((t) => t.type === 133);
  for (const t of action.triggers) t.id = crypto.randomUUID();
  const sub = action.subActions[0];
  sub.id = crypto.randomUUID();
  sub.name = 'KR36 V7';
  const system = sub.references.find((x) => x.endsWith('\\System.dll'));
  for (const dll of ['System.Core.dll', 'System.Security.dll'])
    if (!sub.references.some((x) => x.endsWith('\\' + dll)))
      sub.references.push(system.replace('System.dll', dll));
  for (const type of [101, 103, 104, 105, 107, 112])
    action.triggers.push({ ...action.triggers[0], id: crypto.randomUUID(), type });
  sub.byteCode = readFileSync('stream/KR36.cs').toString('base64');
  sub.precompile = true;
  data.actions.push(action);
  save('actions.candidate.json', data);
  console.log('Disabled V7 action staged beside unchanged legacy actions');
}
