-- V4.9: signed owner corrections. Preserve existing gate value and balances.
CREATE TABLE IF NOT EXISTS kr36_v4_admin_state (
 id INTEGER PRIMARY KEY CHECK(id=1),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1))
);
INSERT INTO kr36_v4_admin_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS kr36_v4_admin_credit_guard_v3
BEFORE INSERT ON kr36_v4_ledger
WHEN NEW.kind='admin_reward'
BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_admin_state a ON a.id=s.id WHERE s.id=1 AND a.enabled=1) THEN RAISE(ABORT,'admin_credits_disabled') END;
 SELECT CASE WHEN NEW.event_id NOT GLOB 'admin:*' OR NEW.xp_delta NOT BETWEEN -100000 AND 100000 OR NEW.isotopes_delta NOT BETWEEN -10000 AND 10000 OR (NEW.xp_delta=0 AND NEW.isotopes_delta=0) OR NEW.xp_after NOT BETWEEN 0 AND 2147483647 OR NEW.isotopes_after NOT BETWEEN 0 AND 2147483647 OR length(NEW.reason) NOT BETWEEN 3 AND 200 THEN RAISE(ABORT,'invalid_reward') END;
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.profile_id=NEW.profile_id AND p.identity_kind IN ('legacy_login','twitch') AND NEW.xp_after=b.xp+NEW.xp_delta AND NEW.isotopes_after=b.isotopes+NEW.isotopes_delta) THEN RAISE(ABORT,'invalid_balance') END;
END;
DROP TRIGGER IF EXISTS kr36_v4_admin_credit_guard;

DROP TRIGGER IF EXISTS kr36_v4_admin_credit_guard_v2;
