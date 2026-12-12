-- V4.5: install passive chat activity, disabled by default. No existing balances modified.
CREATE TABLE IF NOT EXISTS kr36_v4_chat_state(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)));
INSERT INTO kr36_v4_chat_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS kr36_v4_chat_guard
BEFORE INSERT ON kr36_v4_ledger WHEN NEW.kind='chat_activity'
BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_chat_state c ON c.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1) THEN RAISE(ABORT,'chat_disabled') END;
 SELECT CASE WHEN NEW.event_id NOT GLOB 'twitch:*' OR length(NEW.event_id)<>43 OR NEW.reason<>'CHAT' OR NEW.isotopes_delta<>0 THEN RAISE(ABORT,'invalid_chat_event') END;
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.profile_id=NEW.profile_id AND p.identity_kind='twitch' AND p.twitch_login NOT IN ('kriptonilya36','wizebot','nightbot','streamelements','streamlabs','moobot','fossabot') AND NEW.isotopes_after=b.isotopes AND NEW.xp_after=b.xp+NEW.xp_delta AND NEW.xp_delta=CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=p.profile_id AND action='chat_xp' AND available_at>NEW.created_at) THEN MIN(5,2147483647-b.xp) ELSE 0 END AND (NEW.xp_delta>0 OR NOT EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=p.profile_id AND action='chat_day' AND available_at>NEW.created_at))) THEN RAISE(ABORT,'invalid_chat_balance_or_cooldown') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v4_chat_apply
AFTER INSERT ON kr36_v4_ledger WHEN NEW.kind='chat_activity'
BEGIN
 UPDATE kr36_v4_balances SET xp=NEW.xp_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 UPDATE kr36_v4_profiles SET active_days=CASE WHEN active_days IS NULL THEN NULL ELSE active_days+1 END WHERE profile_id=NEW.profile_id AND NOT EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=NEW.profile_id AND action='chat_day' AND available_at>NEW.created_at);
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) VALUES(NEW.profile_id,'chat_day',(NEW.created_at/86400+1)*86400) ON CONFLICT(profile_id,action) DO UPDATE SET available_at=MAX(available_at,excluded.available_at);
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) SELECT NEW.profile_id,'chat_xp',NEW.created_at+600 WHERE NEW.xp_delta>0 ON CONFLICT(profile_id,action) DO UPDATE SET available_at=excluded.available_at;
END;
