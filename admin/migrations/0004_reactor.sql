-- Additional read projection only. Never touch stored settings or balances.
CREATE VIEW IF NOT EXISTS kr36_players AS
 SELECT w.pid,w.xp,w.life,w.kr,w.rep,w.rev,w.legacy_rev,w.banned,
 CASE WHEN json_type(w.data,'$.settings') IS NULL AND NOT EXISTS
 (SELECT 1 FROM v7_ledger l WHERE l.pid=w.pid AND l.kind IN ('settings','privacy','pause'))
 THEN json_set(w.data,'$.settings',json('{"public":true,"level":true,"hud":true,"stats":true,"balance":true,"achievements":true,"collection":true}'))
 ELSE w.data END data FROM v7_wallet w;
CREATE TABLE IF NOT EXISTS rx_policy(
 id INTEGER PRIMARY KEY CHECK(id=1),rev INTEGER NOT NULL,enabled INTEGER NOT NULL DEFAULT 0,
 modes INTEGER NOT NULL DEFAULT 7, rewards INTEGER NOT NULL DEFAULT 0,
 cosmetic INTEGER NOT NULL DEFAULT 1, collective INTEGER NOT NULL DEFAULT 1, alerts INTEGER NOT NULL DEFAULT 1
) STRICT;
INSERT OR IGNORE INTO rx_policy(id,rev) VALUES(1,1);
CREATE TABLE IF NOT EXISTS rx_sessions(
 id TEXT PRIMARY KEY,pid INTEGER NOT NULL REFERENCES v7_wallet(pid),mode INTEGER NOT NULL CHECK(mode BETWEEN 0 AND 2),
 rules INTEGER NOT NULL,challenge TEXT NOT NULL,seed INTEGER NOT NULL,seq INTEGER NOT NULL,
 started INTEGER NOT NULL,issued INTEGER NOT NULL,expires INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(json_valid(state)),status TEXT NOT NULL DEFAULT 'active',source TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS rx_single ON rx_sessions(pid) WHERE status='active';
CREATE INDEX IF NOT EXISTS rx_exp ON rx_sessions(expires);
CREATE TABLE IF NOT EXISTS rx_runs(
 id TEXT PRIMARY KEY,pid INTEGER NOT NULL REFERENCES v7_wallet(pid),mode INTEGER NOT NULL,
 rules INTEGER NOT NULL,challenge TEXT NOT NULL,season TEXT NOT NULL,week TEXT NOT NULL,day TEXT NOT NULL,
 score INTEGER NOT NULL,combo INTEGER NOT NULL,perfect INTEGER NOT NULL,duration INTEGER NOT NULL,
 energy INTEGER NOT NULL,status TEXT NOT NULL,at INTEGER NOT NULL,summary TEXT NOT NULL CHECK(json_valid(summary))
) STRICT;
CREATE INDEX IF NOT EXISTS rx_pb ON rx_runs(pid,mode,status,score);
CREATE INDEX IF NOT EXISTS rx_top ON rx_runs(rules,mode,challenge,status,score DESC);
CREATE INDEX IF NOT EXISTS rx_season ON rx_runs(season,status,pid);
CREATE INDEX IF NOT EXISTS rx_energy ON rx_runs(week,status,pid);
CREATE INDEX IF NOT EXISTS rx_daily ON rx_runs(pid,day);
CREATE TABLE IF NOT EXISTS rx_prizes(
 period TEXT NOT NULL,pid INTEGER NOT NULL REFERENCES v7_wallet(pid),name TEXT NOT NULL,at INTEGER NOT NULL,
 PRIMARY KEY(period,pid,name)
) STRICT;
CREATE TABLE IF NOT EXISTS rx_closed(period TEXT PRIMARY KEY,at INTEGER NOT NULL) STRICT;
INSERT OR IGNORE INTO kr36_schema VALUES(10,unixepoch());