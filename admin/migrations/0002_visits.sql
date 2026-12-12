-- First-run state belongs to the verified identity, independently of the ledger.
CREATE TABLE IF NOT EXISTS kr36_visits(uid TEXT PRIMARY KEY, completed INTEGER NOT NULL, result TEXT NOT NULL CHECK(result IN ('existing','skipped','completed'))) STRICT;
INSERT OR IGNORE INTO kr36_visits SELECT twitch_id,unixepoch(),'existing' FROM kr36_v4_profiles WHERE twitch_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM kr36_schema WHERE version=8);
INSERT OR IGNORE INTO kr36_schema VALUES(8,unixepoch());
