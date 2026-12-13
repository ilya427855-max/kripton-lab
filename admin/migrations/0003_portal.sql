-- Portal metadata only. Prior wallet defaults were materialized during ordinary play.
CREATE TABLE IF NOT EXISTS kr36_portal(
 pid INTEGER PRIMARY KEY REFERENCES v7_wallet(pid),
 avatar TEXT, seen TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(seen)),
 inherited INTEGER NOT NULL DEFAULT 0 CHECK(inherited IN(0,1))
) STRICT;
INSERT OR IGNORE INTO kr36_portal(pid,inherited)
SELECT pid,1 FROM v7_wallet w WHERE json_extract(data,'$.settings.risk')=0
 AND NOT EXISTS(SELECT 1 FROM v7_ledger WHERE pid=w.pid AND kind='settings')
 AND NOT EXISTS(SELECT 1 FROM kr36_schema WHERE version=9);
CREATE INDEX IF NOT EXISTS kr36_activity ON v7_ledger(at,pid,kind);
INSERT OR IGNORE INTO kr36_schema VALUES(9,unixepoch());