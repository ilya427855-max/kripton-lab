-- V5: bounded active-chat earnings, one qualified day after two eligible messages.
CREATE TABLE IF NOT EXISTS kr36_v4_chat_state(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)));
INSERT INTO kr36_v4_chat_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS kr36_v5_chat_days(profile_id INTEGER NOT NULL REFERENCES kr36_v4_profiles(profile_id),day TEXT NOT NULL,messages INTEGER NOT NULL CHECK(messages BETWEEN 1 AND 12),qualified INTEGER NOT NULL CHECK(qualified IN (0,1)),PRIMARY KEY(profile_id,day));
CREATE TABLE IF NOT EXISTS kr36_v5_stream_lease(id INTEGER PRIMARY KEY CHECK(id=1),checked_at INTEGER NOT NULL,live_until INTEGER NOT NULL);
DROP VIEW IF EXISTS kr36_v5_chat_quote;
CREATE VIEW kr36_v5_chat_quote AS
 SELECT q.profile_id,q.twitch_id,q.twitch_login,q.xp,q.isotopes,q.revision,q.messages,q.qualified_now,
 MIN(2147483647-q.xp,5+10*q.qualified_now) gain,
 CASE WHEN q.qualified_now=1 AND q.qualified_days%3=2 THEN MIN(1,2147483647-q.isotopes) ELSE 0 END iso_gain
 FROM (
 SELECT p.profile_id,p.twitch_id,p.twitch_login,b.xp,b.isotopes,b.revision,COALESCE(d.messages,0) messages,
 CASE WHEN d.messages=1 AND d.qualified=0 AND NOT EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=p.profile_id AND action='chat_day' AND available_at>unixepoch()) THEN 1 ELSE 0 END qualified_now,
 (SELECT COUNT(*) FROM kr36_v5_chat_days x WHERE x.profile_id=p.profile_id AND x.qualified=1) qualified_days
 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id
 LEFT JOIN kr36_v5_chat_days d ON d.profile_id=p.profile_id AND d.day=date('now')
 WHERE p.identity_kind='twitch' AND p.twitch_login NOT IN ('kriptonilya36','wizebot','nightbot','streamelements','streamlabs','moobot','fossabot')
 AND COALESCE(d.messages,0)<12 AND NOT EXISTS(SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=p.profile_id AND action='chat_xp' AND available_at>unixepoch())
 ) q;
CREATE TRIGGER IF NOT EXISTS kr36_v5_chat_guard BEFORE INSERT ON kr36_v4_ledger WHEN NEW.kind='chat_activity'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_chat_state c ON c.id=s.id JOIN kr36_v5_stream_lease l ON l.id=s.id WHERE s.id=1 AND s.mode='live' AND c.enabled=1 AND l.live_until>unixepoch()) THEN RAISE(ABORT,'chat_disabled_or_offline') END;
 SELECT CASE WHEN NEW.event_id NOT GLOB 'twitch:*' OR length(NEW.event_id)<>43 OR date(NEW.created_at,'unixepoch')<>date('now') OR ABS(NEW.created_at-unixepoch())>30 THEN RAISE(ABORT,'invalid_chat_event') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v5_chat_quote q WHERE q.profile_id=NEW.profile_id AND NEW.reason=CASE q.qualified_now WHEN 1 THEN 'CHAT_DAY_V5' ELSE 'CHAT_V5' END AND NEW.xp_delta=q.gain AND NEW.isotopes_delta=q.iso_gain AND NEW.xp_after=q.xp+q.gain AND NEW.isotopes_after=q.isotopes+q.iso_gain) THEN RAISE(ABORT,'invalid_chat_balance_or_cooldown') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_chat_apply AFTER INSERT ON kr36_v4_ledger WHEN NEW.kind='chat_activity'
BEGIN
 UPDATE kr36_v4_balances SET xp=NEW.xp_after,isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 UPDATE kr36_v4_profiles SET active_days=CASE WHEN active_days IS NULL THEN NULL ELSE active_days+1 END WHERE profile_id=NEW.profile_id AND NEW.reason='CHAT_DAY_V5';
 INSERT INTO kr36_v5_chat_days(profile_id,day,messages,qualified) VALUES(NEW.profile_id,date(NEW.created_at,'unixepoch'),1,CASE NEW.reason WHEN 'CHAT_DAY_V5' THEN 1 ELSE 0 END) ON CONFLICT(profile_id,day) DO UPDATE SET messages=messages+1,qualified=MAX(qualified,excluded.qualified);
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) VALUES(NEW.profile_id,'chat_xp',NEW.created_at+600) ON CONFLICT(profile_id,action) DO UPDATE SET available_at=excluded.available_at;
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) SELECT NEW.profile_id,'chat_day',(NEW.created_at/86400+1)*86400 WHERE NEW.reason='CHAT_DAY_V5' ON CONFLICT(profile_id,action) DO UPDATE SET available_at=MAX(available_at,excluded.available_at);
END;
DROP TRIGGER IF EXISTS kr36_v4_chat_guard;
DROP TRIGGER IF EXISTS kr36_v4_chat_apply;
