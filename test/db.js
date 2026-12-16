import { DatabaseSync } from 'node:sqlite';
import { schema } from '../tools/schema.js';
import { defaults } from '../admin/catalog.js';
export function fixture(n = 1, { historic = false } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE kr36_v4_profiles(profile_id INTEGER PRIMARY KEY,twitch_id TEXT UNIQUE,twitch_login TEXT,source_key TEXT,active_days INTEGER,identity_kind TEXT,experiments INTEGER,accidents INTEGER,title TEXT,badge TEXT);
CREATE TABLE kr36_v4_balances(profile_id INTEGER PRIMARY KEY,xp INTEGER,isotopes INTEGER,revision INTEGER DEFAULT 0);
CREATE TABLE kr36_v4_achievements(profile_id INTEGER,achievement_id TEXT);
CREATE TABLE kr36_v4_state(id INTEGER,snapshot_id TEXT);
CREATE TABLE kr36_import_users(snapshot_id TEXT,source_key TEXT,raw_json TEXT);`);
  for (let i = 1; i <= n; i++)
    db.exec(`INSERT INTO kr36_v4_profiles VALUES(${i},'${i}','viewer${i}','viewer${i}',0,'twitch',0,0,'','');
INSERT INTO kr36_v4_balances VALUES(${i},500,10,0);`);
  db.exec(schema);
  db.exec(schema);
  const c = structuredClone(defaults);
  if (historic) delete c.attemptEdition;
  c.safe = false;
  c.mode = 'normal';
  c.flags.capsule = true;
  c.flags.experiment = true;
  db.prepare("INSERT INTO v7_config VALUES(2,?,'test',1)").run(JSON.stringify(c));
  db.exec(
    "UPDATE v7_control SET v=2;UPDATE v7_wallet SET data=json_set(data,'$.settings',json_object('risk',1,'public',1,'hud',1,'level',1,'specialty','Инженер'))",
  );
  return {
    db,
    prepare(q) {
      return {
        bind(...args) {
          const stmt = db.prepare(q);
          return {
            first: () => stmt.get(...args) ?? null,
            all: () => ({ results: stmt.all(...args) }),
            run: () => ({ meta: stmt.run(...args) }),
          };
        },
      };
    },
    batch(statements) {
      db.exec('begin');
      try {
        const results = statements.map((s, i) => {
          if (i === this.fault) throw Error('injected');
          return s.run();
        });
        db.exec('commit');
        return results;
      } catch (e) {
        db.exec('rollback');
        throw e;
      }
    },
  };
}
