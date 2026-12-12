-- V4.8: atomic cat rewards; disabled on installation.
CREATE TABLE IF NOT EXISTS kr36_v4_cat_state(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)));
INSERT INTO kr36_v4_cat_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS kr36_v4_cat_guard BEFORE INSERT ON kr36_v4_ledger WHEN NEW.kind IN ('cat_pet','cat_feed','cat_bite')
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_cat_state c ON c.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1) THEN RAISE(ABORT,'cat_disabled') END;
 SELECT CASE WHEN NEW.event_id NOT GLOB 'twitch:*' OR length(NEW.event_id)<>43 OR NEW.xp_delta<0 OR NEW.isotopes_delta NOT BETWEEN 0 AND 1 OR NOT ((NEW.kind='cat_pet' AND NEW.reason IN ('PET','PET_GIFT') AND NEW.isotopes_delta=0 AND NEW.xp_delta<=CASE WHEN NEW.reason='PET_GIFT' THEN 15 ELSE 8 END) OR (NEW.kind='cat_feed' AND NEW.reason IN ('FEED','FEED_GIFT') AND NEW.xp_delta<=10 AND (NEW.isotopes_delta=0 OR NEW.reason='FEED_GIFT')) OR (NEW.kind='cat_bite' AND NEW.reason IN ('BITE','BITE_DODGE') AND NEW.xp_delta=0 AND NEW.isotopes_delta=0)) THEN RAISE(ABORT,'invalid_cat_reward') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.profile_id=NEW.profile_id AND p.identity_kind='twitch' AND NEW.xp_after=b.xp+NEW.xp_delta AND NEW.isotopes_after=b.isotopes+NEW.isotopes_delta) THEN RAISE(ABORT,'invalid_cat_balance') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=NEW.profile_id AND action=NEW.kind AND available_at>NEW.created_at) THEN RAISE(ABORT,'cat_cooldown') END;
 SELECT CASE WHEN NEW.xp_delta+(SELECT COALESCE(SUM(xp_delta),0) FROM kr36_v4_ledger WHERE profile_id=NEW.profile_id AND kind IN ('cat_pet','cat_feed','cat_bite') AND created_at>=NEW.created_at/86400*86400)>200 OR NEW.isotopes_delta+(SELECT COALESCE(SUM(isotopes_delta),0) FROM kr36_v4_ledger WHERE profile_id=NEW.profile_id AND kind='cat_feed' AND created_at>=NEW.created_at/86400*86400)>1 THEN RAISE(ABORT,'cat_daily_limit') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v4_cat_apply AFTER INSERT ON kr36_v4_ledger WHEN NEW.kind IN ('cat_pet','cat_feed','cat_bite')
BEGIN
 UPDATE kr36_v4_balances SET xp=NEW.xp_after,isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) VALUES(NEW.profile_id,NEW.kind,NEW.created_at+CASE NEW.kind WHEN 'cat_feed' THEN 90 WHEN 'cat_bite' THEN 30 ELSE 45 END) ON CONFLICT(profile_id,action) DO UPDATE SET available_at=excluded.available_at;
END;
