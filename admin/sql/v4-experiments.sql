-- V4.2: experiment engine. Installs only; never enables rewards or binds users.
CREATE TABLE IF NOT EXISTS kr36_v4_bot_state (
 id INTEGER PRIMARY KEY CHECK(id=1),
 experiments_enabled INTEGER NOT NULL DEFAULT 0 CHECK(experiments_enabled IN (0,1))
);
INSERT INTO kr36_v4_bot_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS kr36_v4_experiment_guard_v2
BEFORE INSERT ON kr36_v4_ledger
WHEN NEW.kind IN ('experiment','catalyst')
BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_bot_state t ON t.id=s.id WHERE s.id=1 AND s.mode='live' AND t.experiments_enabled=1) THEN RAISE(ABORT,'experiments_disabled') END;
 SELECT CASE WHEN NEW.event_id NOT GLOB 'twitch:*' OR length(NEW.event_id)<>43 OR date(NEW.created_at,'unixepoch')<>date('now') THEN RAISE(ABORT,'invalid_experiment') END;
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.profile_id=NEW.profile_id AND p.identity_kind='twitch' AND p.twitch_login NOT IN ('wizebot','nightbot','streamelements','streamlabs','moobot','fossabot') AND (NEW.kind<>'catalyst' OR b.isotopes>=2) AND NEW.xp_after=b.xp+NEW.xp_delta AND NEW.isotopes_after=b.isotopes+NEW.isotopes_delta AND ((NEW.kind='experiment' AND NEW.reason='UNSTABLE' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-40))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(0))))
 OR (NEW.kind='experiment' AND NEW.reason='ACCIDENT' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-120))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(-1))))
 OR (NEW.kind='experiment' AND NEW.reason='NORMAL' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(80))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(0))))
 OR (NEW.kind='experiment' AND NEW.reason='GREAT' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(180))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(1))))
 OR (NEW.kind='experiment' AND NEW.reason='DISCOVERY' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(360))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(2))))
 OR (NEW.kind='experiment' AND NEW.reason='QUANTUM_36' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(800))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(3))))
 OR (NEW.kind='catalyst' AND NEW.reason='UNSTABLE' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-100))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(-2))))
 OR (NEW.kind='catalyst' AND NEW.reason='ACCIDENT' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-240))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(-3))))
 OR (NEW.kind='catalyst' AND NEW.reason='NORMAL' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(180))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(-2))))
 OR (NEW.kind='catalyst' AND NEW.reason='SUPER_SYNTHESIS' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(650))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(1))))
 OR (NEW.kind='catalyst' AND NEW.reason='QUANTUM_36' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(1500))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(4)))))) THEN RAISE(ABORT,'invalid_experiment_balance') END;
 SELECT CASE WHEN EXISTS (SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=NEW.profile_id AND action IN (NEW.kind,'experiment_lock') AND available_at>NEW.created_at) THEN RAISE(ABORT,'experiment_cooldown') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v4_experiment_apply_v2
AFTER INSERT ON kr36_v4_ledger
WHEN NEW.kind IN ('experiment','catalyst')
BEGIN
 UPDATE kr36_v4_balances SET xp=NEW.xp_after,isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 UPDATE kr36_v4_profiles SET experiments=CASE WHEN experiments IS NULL THEN NULL ELSE experiments+1 END,accidents=CASE WHEN accidents IS NULL THEN NULL ELSE accidents+CASE WHEN NEW.reason='ACCIDENT' THEN 1 ELSE 0 END END WHERE profile_id=NEW.profile_id;
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) VALUES(NEW.profile_id,NEW.kind,(NEW.created_at/86400+1)*86400) ON CONFLICT(profile_id,action) DO UPDATE SET available_at=excluded.available_at;
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) SELECT NEW.profile_id,'experiment_lock',NEW.created_at+CASE WHEN NEW.reason='ACCIDENT' AND NEW.kind='catalyst' THEN 3600 WHEN NEW.reason='ACCIDENT' THEN 1800 WHEN NEW.kind='catalyst' THEN 900 ELSE 600 END WHERE NEW.reason IN ('ACCIDENT','UNSTABLE') ON CONFLICT(profile_id,action) DO UPDATE SET available_at=MAX(available_at,excluded.available_at);
END;

DROP TRIGGER IF EXISTS kr36_v4_experiment_guard;
DROP TRIGGER IF EXISTS kr36_v4_experiment_apply;
