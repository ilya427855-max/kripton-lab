import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { schema } from './schema.js';
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(process.argv[2], 'utf8'));
const row = (s) => db.prepare(s).get();
const totals = () =>
  row(
    'select count(*) profiles,sum(xp) xp,sum(isotopes) kr,(select count(*) from kr36_v4_achievements) achievements from kr36_v4_balances',
  );

if (row("SELECT count(*) n FROM sqlite_master WHERE name='v7_wallet'").n) {
  const snapshot = () =>
    [
      'v7_wallet',
      'v7_ledger',
      'v7_grant',
      'v7_config',
      'kr36_v4_profiles',
      'kr36_v4_achievements',
    ].map((t) => JSON.stringify(db.prepare('SELECT * FROM ' + t).all()));
  const initial = snapshot(),
    migration =
      readFileSync('admin/migrations/0002_visits.sql', 'utf8') +
      '\n' +
      readFileSync('admin/migrations/0003_portal.sql', 'utf8') +
      '\n' +
      readFileSync('admin/migrations/0004_reactor.sql', 'utf8');
  for (const mode of ['rollback', 'commit', 'commit']) {
    db.exec('begin;' + migration + '\n' + mode + ';');
    const current = snapshot();
    assert(current.every((s, i) => initial[i] === s));
    assert.equal(row('PRAGMA integrity_check').integrity_check, 'ok');
    assert.equal(row('PRAGMA foreign_key_check'), undefined);
    assert.equal(row('SELECT count(*) n FROM v7_drift').n, 0);
  }
  console.log(
    'Preserved existing ledger, wallets, profiles, grants and config. Rollback and double migration checked.',
  );
  process.exit(0);
}
const before = totals();
const stored = JSON.stringify(
  db
    .prepare('select profile_id,active_days,title,badge from kr36_v4_profiles order by profile_id')
    .all(),
);
db.exec('begin;' + schema + ';rollback;');
assert.deepEqual(totals(), before);
for (let i = 0; i < 2; i++) {
  db.exec('begin;' + schema + ';commit;');
  assert.deepEqual(totals(), before);
  assert.deepEqual(
    row(
      "select count(*) profiles,sum(xp) xp,sum(kr) kr,sum(json_array_length(data,'$.legacy')) achievements from v7_wallet",
    ),
    before,
  );
  assert.equal(row('select count(*) n from v7_drift').n, 0);
  assert.equal(
    JSON.stringify(
      db
        .prepare(
          'select profile_id,active_days,title,badge from kr36_v4_profiles order by profile_id',
        )
        .all(),
    ),
    stored,
  );
  assert.equal(
    row(
      'select count(*) n from v7_wallet w join kr36_v4_balances b on w.pid=b.profile_id where w.xp<>b.xp or w.kr<>b.isotopes or w.life<w.xp',
    ).n,
    0,
  );
  assert.equal(row('pragma integrity_check').integrity_check, 'ok');
  assert.equal(row('pragma foreign_key_check'), undefined);
  assert.equal(row('select count(*) n from v7_ledger').n, before.profiles);
  console.log({
    pass: i + 1,
    profiles: before.profiles,
    achievements: before.achievements,
    drift: 0,
    integrity: 'ok',
  });
}
