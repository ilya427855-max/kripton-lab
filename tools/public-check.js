import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const site = 'https://ilya427855-max.github.io/kripton-lab/';
const urls = [
  'index.html','privacy.html','source/privacy.css',
  'source/station.js',
  'source/reactor.js',
  'source/core.js',
  'source/reactor.css',
  'source/art-manifest.txt',
  'source/modules.png',
  'source/glyphs.svg',
  'source/climate.js',
  'source/companion.js',
  'source/companion.png',
  'source/station.css',
  'source/winter.css',
  'source/style.css',
  'source/reactor.svg',
  'source/panel.js',
  'source/chime.wav',
  'source/purr.wav',
  'source/tap.wav',
  'source/glass.wav',
  'source/rustle.wav',
];
function sha(path, b) {
  return createHash('sha256')
    .update(/\.(wav|png)$/.test(path) ? b : b.toString('utf8').replaceAll('\r\n', '\n'))
    .digest('hex');
}
async function compare(path, privateFile = false) {
  const request = path === 'index.html' ? '' : path;
  const r = await fetch(site + request + '?check=' + crypto.randomUUID(), {
    redirect: 'error',
    signal: AbortSignal.timeout(18000),
  });
  if (privateFile) {
    if (r.status !== 404) throw Error('Exclusion failed ' + path + ' ' + r.status);
    console.log('Excluded', path);
    return;
  }
  if (r.status !== 200) throw Error(path + ' HTTP ' + r.status);
  const actual = sha(path, Buffer.from(await r.arrayBuffer()));
  if (actual !== sha(path, readFileSync(path))) throw Error('Unexpected content ' + path);
  console.log('Matched', path, actual.slice(0, 12));
}
const checks = urls.map((path) => [path, false]);
for (const file of [
  'admin/worker.js',
  'extension/panel.html',
  'KRIPTON_LAB_FINAL_REPORT.md',
  'KRIPTON_LAB_COMPLETE_REACTOR_SITE.md',
  'docs/RELEASE_STATUS.md',
  'PROGRESS.md',
  'KRIPTON_LAB_GAME_PORTAL.md',
  'tools/verify.js',
  'stream/relay.js',
  'test/db.js',
  'source/art.json',
  'package.json',
  'eslint.config.js',
  'FINAL_REPORT.md',
  'MANUAL_STEPS.md',
])
  checks.push([file, true]);
for (let i = 0; i < checks.length; i += 5) {
  const batch = await Promise.allSettled(checks.slice(i, i + 5).map((pair) => compare(...pair)));
  for (const x of batch)
    if (x.status === 'rejected') {
      console.log(x.reason.message);
      process.exitCode = 1;
    }
}
