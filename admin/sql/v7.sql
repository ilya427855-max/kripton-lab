-- Expand only. Render with tools/schema.js. V4 remains the frozen migration source.
CREATE TABLE IF NOT EXISTS v7_config(v INTEGER PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body)), actor TEXT NOT NULL, at INTEGER NOT NULL);
INSERT OR IGNORE INTO v7_config VALUES(1,'__CONFIG__','release',unixepoch());
CREATE TABLE IF NOT EXISTS v7_control(id INTEGER PRIMARY KEY CHECK(id=1), v INTEGER REFERENCES v7_config, frozen INTEGER DEFAULT 0, stop INTEGER DEFAULT 0, draft TEXT);
INSERT OR IGNORE INTO v7_control(id,v) VALUES(1,1);
CREATE TABLE IF NOT EXISTS v7_wallet(
 pid INTEGER PRIMARY KEY REFERENCES kr36_v4_profiles(profile_id), rev INTEGER NOT NULL DEFAULT 0,
 xp INTEGER NOT NULL CHECK(xp BETWEEN 0 AND 2147483647), kr INTEGER NOT NULL CHECK(kr BETWEEN 0 AND 2147483647),
 life INTEGER NOT NULL CHECK(life BETWEEN 0 AND 2147483647), rep INTEGER NOT NULL DEFAULT 0 CHECK(rep BETWEEN 0 AND 2147483647),
 data TEXT NOT NULL CHECK(json_valid(data)), banned INTEGER NOT NULL DEFAULT 0, legacy_rev INTEGER NOT NULL) STRICT;
INSERT INTO v7_wallet(pid,xp,kr,life,data,legacy_rev)
 SELECT b.profile_id,b.xp,b.isotopes,max(b.xp,coalesce(json_extract('__LEVELS__','$['||max(0,min(99,cast(json_extract(i.raw_json,'$.level') as integer)-1))||']'),0)),
 json_object('days',coalesce(p.active_days,0),'legacyUnknown',p.active_days IS NULL,'trust',20,'title',p.title,'badge',p.badge,'experiments',coalesce(p.experiments,0),'accidents',coalesce(p.accidents,0),'legacy',json((SELECT json_group_array(achievement_id) FROM kr36_v4_achievements a WHERE a.profile_id=b.profile_id))),b.revision
 FROM kr36_v4_balances b JOIN kr36_v4_profiles p USING(profile_id)
 LEFT JOIN kr36_import_users i ON i.snapshot_id=(SELECT snapshot_id FROM kr36_v4_state WHERE id=1) AND i.source_key=p.source_key WHERE true ON CONFLICT(pid) DO NOTHING;
CREATE TABLE IF NOT EXISTS v7_ledger(
 id TEXT PRIMARY KEY, pid INTEGER NOT NULL REFERENCES v7_wallet, rev INTEGER NOT NULL,
 kind TEXT NOT NULL, fingerprint TEXT NOT NULL, dx INTEGER NOT NULL, dk INTEGER NOT NULL, dl INTEGER NOT NULL, dr INTEGER NOT NULL,
 receipt TEXT NOT NULL CHECK(json_valid(receipt)), v INTEGER NOT NULL REFERENCES v7_config, at INTEGER NOT NULL, UNIQUE(pid,rev)) STRICT;
INSERT INTO v7_ledger SELECT 'opening:'||pid,pid,0,'opening','',xp,kr,life,rep,json_object('xp',xp,'kr',kr,'life',life,'rep',rep),1,unixepoch() FROM v7_wallet WHERE rev=0 ON CONFLICT(id) DO NOTHING;
CREATE INDEX IF NOT EXISTS v7_history ON v7_ledger(pid,at);
CREATE INDEX IF NOT EXISTS v7_activity ON v7_ledger(at,kind);
CREATE TABLE IF NOT EXISTS v7_guard(ok INTEGER NOT NULL CHECK(ok=1));
CREATE TRIGGER IF NOT EXISTS v7_check AFTER INSERT ON v7_guard BEGIN DELETE FROM v7_guard; END;
CREATE TABLE IF NOT EXISTS v7_grant(pid INTEGER REFERENCES v7_wallet, name TEXT, at INTEGER NOT NULL, PRIMARY KEY(pid,name));
CREATE TABLE IF NOT EXISTS v7_events(id TEXT PRIMARY KEY, kind INTEGER NOT NULL, state TEXT NOT NULL, start INTEGER, until INTEGER, goal INTEGER, score INTEGER DEFAULT 0, v INTEGER REFERENCES v7_config, rev INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS v7_contribution(event TEXT REFERENCES v7_events,pid INTEGER REFERENCES v7_wallet,slot INTEGER,choice TEXT,PRIMARY KEY(event,pid,slot));
CREATE TABLE IF NOT EXISTS v7_outbox(seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, pid INTEGER REFERENCES v7_wallet,kind TEXT NOT NULL, cost INTEGER, status TEXT NOT NULL, at INTEGER, expires INTEGER, lease TEXT, duration INTEGER);
CREATE INDEX IF NOT EXISTS v7_delivery ON v7_outbox(status,seq);
CREATE TABLE IF NOT EXISTS v7_seen(id TEXT PRIMARY KEY,expires INTEGER);
CREATE INDEX IF NOT EXISTS v7_expire ON v7_seen(expires);
CREATE TABLE IF NOT EXISTS v7_sessions(token TEXT PRIMARY KEY,uid TEXT,login TEXT,expires INTEGER,avatar TEXT);
CREATE INDEX IF NOT EXISTS v7_session_user ON v7_sessions(uid,expires);
CREATE TABLE IF NOT EXISTS v7_heartbeat(name TEXT PRIMARY KEY,at INTEGER,detail TEXT);
CREATE TABLE IF NOT EXISTS v7_rate(k TEXT PRIMARY KEY,at INTEGER,n INTEGER);
CREATE TABLE IF NOT EXISTS v7_audit(id INTEGER PRIMARY KEY,actor TEXT,action TEXT,detail TEXT,at INTEGER);
CREATE TABLE IF NOT EXISTS v7_archive(pid INTEGER REFERENCES v7_wallet,day TEXT,season TEXT,body TEXT,PRIMARY KEY(pid,day));
CREATE VIEW IF NOT EXISTS v7_drift AS
 SELECT w.pid FROM v7_wallet w JOIN kr36_v4_balances b ON b.profile_id=w.pid LEFT JOIN
 (SELECT pid,sum(dx) x,sum(dk) k,sum(dl) l,sum(dr) r,max(rev) rev,count(*) n FROM v7_ledger GROUP BY pid) a USING(pid)
 WHERE b.revision<>w.legacy_rev OR a.rev IS NULL OR w.rev<>a.rev OR a.n<>w.rev+1 OR w.xp<>a.x OR w.kr<>a.k OR w.life<>a.l OR w.rep<>a.r
 UNION SELECT profile_id FROM kr36_v4_balances WHERE profile_id NOT IN(SELECT pid FROM v7_wallet);
CREATE TRIGGER IF NOT EXISTS v7_immutable BEFORE UPDATE ON v7_ledger BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER IF NOT EXISTS v7_keep BEFORE DELETE ON v7_ledger BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER IF NOT EXISTS v7_versions BEFORE UPDATE ON v7_config BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TABLE IF NOT EXISTS kr36_schema(version INTEGER PRIMARY KEY, installed INTEGER NOT NULL);
INSERT OR IGNORE INTO kr36_schema VALUES(7,unixepoch());
