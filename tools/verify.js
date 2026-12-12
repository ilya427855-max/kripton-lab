import { readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync, execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { validate, defaults } from '../admin/catalog.js';
validate(defaults);
const read = (f) => readFileSync(f, 'utf8').replaceAll('\r\n', '\n');
const index = read('index.html');
assert.equal(
  index,
  read('source/index.html').replace(/((?:src|href)=")([\w-]+\.(?:js|css|svg))/g, '$1source/$2'),
);
assert(!/ on\w+="|unsafe-inline|unsafe-eval/.test(index));
for (const [, f] of index.matchAll(/(?:src|href)="(source\/[\w.-]+)/g))
  assert(statSync(f).isFile());
for (const key of ['companion.png', 'chime.wav', 'purr.wav', 'rustle.wav', 'tap.wav', 'glass.wav'])
  assert(statSync('source/' + key).size > 600);
for (const url of ['admin', 'stream', 'docs', 'test', 'tools', 'branding'])
  assert(read('_config.yml').includes('  - ' + url + '\n'));
for (const dir of ['admin', 'test', 'source', 'tools', 'stream']) {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const r = spawnSync(process.execPath, ['--check', dir + '/' + file], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  }
}
for (const f of execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  {
    encoding: 'utf8',
  },
)
  .split('\0')
  .filter(Boolean)) {
  assert(!/\.sqlite|\.db$|\.dev\.vars|actions\.json|\.env$|d1\.sql$/.test(f), f);
  if (/\.(png|wav)$/.test(f)) continue;
  assert(
    !/(?:gh[pousr]_[\w]{34,}|github_pat_\w{60,}|BEGIN (?:RSA )?PRIVATE KEY|Bearer [a-z0-9_-]{32,}|(?:token|secret|password)\s*[:=]\s*['"][\w-]{24,})/i.test(
      read(f),
    ),
    'Secret pattern in ' + f,
  );
}
console.log('Syntax, Pages paths, balance and secret patterns OK');
