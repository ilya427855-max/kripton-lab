-- KR36 V4: atomic administrative credits; no activation, no viewer data.
CREATE TRIGGER IF NOT EXISTS kr36_v4_admin_credit_guard
BEFORE INSERT ON kr36_v4_ledger
WHEN NEW.kind='admin_reward'
BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_state WHERE id=1 AND mode='live') THEN RAISE(ABORT,'economy_not_live') END;
 SELECT CASE WHEN NEW.event_id NOT GLOB 'admin:*' OR NEW.xp_delta NOT BETWEEN 0 AND 100000 OR NEW.isotopes_delta NOT BETWEEN 0 AND 10000 OR (NEW.xp_delta=0 AND NEW.isotopes_delta=0) OR length(NEW.reason) NOT BETWEEN 3 AND 200 THEN RAISE(ABORT,'invalid_reward') END;
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.profile_id=NEW.profile_id AND p.identity_kind IN ('legacy_login','twitch') AND NEW.xp_after=b.xp+NEW.xp_delta AND NEW.isotopes_after=b.isotopes+NEW.isotopes_delta) THEN RAISE(ABORT,'invalid_balance') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v4_admin_credit_apply
AFTER INSERT ON kr36_v4_ledger
WHEN NEW.kind='admin_reward'
BEGIN
 UPDATE kr36_v4_balances SET xp=NEW.xp_after,isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
END;
