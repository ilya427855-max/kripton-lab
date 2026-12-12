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
CREATE TRIGGER IF NOT EXISTS kr36_v4_capsule_guard_v2 BEFORE INSERT ON kr36_v4_ledger WHEN NEW.kind='capsule'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_capsule_state c ON c.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1) THEN RAISE(ABORT,'capsule_disabled') END;
 SELECT CASE WHEN NOT ((NEW.event_id GLOB 'twitch:*' AND length(NEW.event_id)=43) OR (NEW.event_id GLOB 'web:*' AND length(NEW.event_id)=40)) OR NOT ((NEW.reason='CAPSULE_NORMAL' AND NEW.xp_delta BETWEEN 35 AND 65 AND NEW.isotopes_delta IN (0,1)) OR (NEW.reason='CAPSULE_OVERDRIVE' AND NEW.xp_delta=100 AND NEW.isotopes_delta=1)) THEN RAISE(ABORT,'invalid_capsule_reward') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id JOIN kr36_v4_capsules c ON c.profile_id=p.profile_id AND c.day=date(NEW.created_at,'unixepoch') WHERE p.profile_id=NEW.profile_id AND p.identity_kind='twitch' AND p.twitch_login NOT IN ('wizebot','nightbot','streamelements','streamlabs','moobot','fossabot') AND c.claim_event IS NULL AND NEW.xp_after=b.xp+NEW.xp_delta AND NEW.isotopes_after=b.isotopes+NEW.isotopes_delta AND date(NEW.created_at,'unixepoch')=date('now')) THEN RAISE(ABORT,'invalid_capsule_claim') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v4_capsule_apply AFTER INSERT ON kr36_v4_ledger WHEN NEW.kind='capsule'
BEGIN
 UPDATE kr36_v4_balances SET xp=NEW.xp_after,isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 UPDATE kr36_v4_capsules SET claim_event=NEW.event_id WHERE profile_id=NEW.profile_id AND day=date(NEW.created_at,'unixepoch') AND claim_event IS NULL;
END;

DROP TRIGGER IF EXISTS kr36_v4_capsule_guard;
CREATE TABLE IF NOT EXISTS kr36_v4_player_sessions(token_hash TEXT PRIMARY KEY NOT NULL,twitch_id TEXT NOT NULL,login TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS kr36_v4_player_sessions_expiry ON kr36_v4_player_sessions(expires_at);
