CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_login TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS rewards (
 id TEXT PRIMARY KEY, target_login TEXT NOT NULL,
 xp INTEGER NOT NULL CHECK(xp BETWEEN 0 AND 100000),
 isotopes INTEGER NOT NULL CHECK(isotopes BETWEEN 0 AND 10000),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 3 AND 200),
 owner_id TEXT NOT NULL, created_at INTEGER NOT NULL, cancelled_at INTEGER,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','cancelled')),
 CHECK(xp > 0 OR isotopes > 0)
);
CREATE INDEX IF NOT EXISTS rewards_recent ON rewards(created_at DESC);
