-- V4.10 daily capsules and separate short-lived viewer sessions. Disabled on install.
CREATE TABLE IF NOT EXISTS kr36_v4_capsule_state(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)));
INSERT INTO kr36_v4_capsule_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS kr36_v4_capsules(
 profile_id INTEGER NOT NULL REFERENCES kr36_v4_profiles(profile_id),
 day TEXT NOT NULL CHECK(length(day)=10 AND date(day)=day),
 code TEXT NOT NULL CHECK(length(code)=8 AND code NOT GLOB '*[^0-9A-F]*'),
 issued_at INTEGER NOT NULL DEFAULT (unixepoch()),
 claim_event TEXT UNIQUE REFERENCES kr36_v4_ledger(event_id),
 PRIMARY KEY(profile_id,day)
);
CREATE TRIGGER IF NOT EXISTS kr36_v4_capsule_guard_v3 BEFORE INSERT ON kr36_v4_ledger WHEN NEW.kind='capsule'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_capsule_state c ON c.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1) THEN RAISE(ABORT,'capsule_disabled') END;
 SELECT CASE WHEN NOT ((NEW.event_id GLOB 'twitch:*' AND length(NEW.event_id)=43) OR (NEW.event_id GLOB 'web:*' AND length(NEW.event_id)=40)) THEN RAISE(ABORT,'invalid_capsule_event') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id JOIN kr36_v4_capsules c ON c.profile_id=p.profile_id AND c.day=date(NEW.created_at,'unixepoch') WHERE p.profile_id=NEW.profile_id AND p.identity_kind='twitch' AND p.twitch_login NOT IN ('wizebot','nightbot','streamelements','streamlabs','moobot','fossabot') AND c.claim_event IS NULL AND NOT EXISTS(SELECT 1 FROM kr36_import_capsules a JOIN kr36_v4_state st ON st.snapshot_id=a.snapshot_id WHERE a.source_key=p.source_key AND a.claim_date=c.day AND a.claimed=1) AND NEW.xp_after=b.xp+NEW.xp_delta AND NEW.isotopes_after=b.isotopes+NEW.isotopes_delta AND date(NEW.created_at,'unixepoch')=date('now') AND ((NEW.reason='CAPSULE_STABLE_LEAK' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-30))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(0))))
 OR (NEW.reason='CAPSULE_STABLE_FAILURE' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-70))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(0))))
 OR (NEW.reason='CAPSULE_STABLE_SYNTHESIS' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(60))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(0))))
 OR (NEW.reason='CAPSULE_STABLE_DISCOVERY' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(120))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(1))))
 OR (NEW.reason='CAPSULE_STABLE_BREAKTHROUGH' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(250))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(2))))
 OR (NEW.reason='CAPSULE_CLASSIC_LEAK' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-70))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(0))))
 OR (NEW.reason='CAPSULE_CLASSIC_FAILURE' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-150))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(-1))))
 OR (NEW.reason='CAPSULE_CLASSIC_SYNTHESIS' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(120))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(0))))
 OR (NEW.reason='CAPSULE_CLASSIC_DISCOVERY' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(350))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(2))))
 OR (NEW.reason='CAPSULE_CLASSIC_BREAKTHROUGH' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(750))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(3))))
 OR (NEW.reason='CAPSULE_ISOTOPE_LEAK' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-110))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(-1))))
 OR (NEW.reason='CAPSULE_ISOTOPE_FAILURE' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(-250))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(-2))))
 OR (NEW.reason='CAPSULE_ISOTOPE_SYNTHESIS' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(200))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(2))))
 OR (NEW.reason='CAPSULE_ISOTOPE_DISCOVERY' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(700))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(4))))
 OR (NEW.reason='CAPSULE_ISOTOPE_BREAKTHROUGH' AND NEW.xp_after=MAX(0,MIN(2147483647,b.xp+(1500))) AND NEW.isotopes_after=MAX(0,MIN(2147483647,b.isotopes+(6)))))) THEN RAISE(ABORT,'invalid_capsule_claim') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v4_capsule_apply_v2 AFTER INSERT ON kr36_v4_ledger WHEN NEW.kind='capsule'
BEGIN
 UPDATE kr36_v4_balances SET xp=NEW.xp_after,isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 UPDATE kr36_v4_capsules SET claim_event=NEW.event_id WHERE profile_id=NEW.profile_id AND day=date(NEW.created_at,'unixepoch') AND claim_event IS NULL;
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) SELECT NEW.profile_id,'experiment_lock',NEW.created_at+CASE NEW.reason WHEN 'CAPSULE_STABLE_FAILURE' THEN 900 WHEN 'CAPSULE_CLASSIC_FAILURE' THEN 1800 ELSE 3600 END WHERE NEW.reason IN ('CAPSULE_STABLE_FAILURE','CAPSULE_CLASSIC_FAILURE','CAPSULE_ISOTOPE_FAILURE') ON CONFLICT(profile_id,action) DO UPDATE SET available_at=MAX(available_at,excluded.available_at);
END;

DROP TRIGGER IF EXISTS kr36_v4_capsule_guard;
DROP TRIGGER IF EXISTS kr36_v4_capsule_guard_v2;
DROP TRIGGER IF EXISTS kr36_v4_capsule_apply;
CREATE TABLE IF NOT EXISTS kr36_v4_player_sessions(token_hash TEXT PRIMARY KEY NOT NULL,twitch_id TEXT NOT NULL,login TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS kr36_v4_player_sessions_expiry ON kr36_v4_player_sessions(expires_at);
