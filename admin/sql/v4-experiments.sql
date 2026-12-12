-- V4.2: experiment engine. Installs only; never enables rewards or binds users.
CREATE TABLE IF NOT EXISTS kr36_v4_bot_state (
 id INTEGER PRIMARY KEY CHECK(id=1),
 experiments_enabled INTEGER NOT NULL DEFAULT 0 CHECK(experiments_enabled IN (0,1))
);
INSERT INTO kr36_v4_bot_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS kr36_v4_experiment_guard
BEFORE INSERT ON kr36_v4_ledger
WHEN NEW.kind IN ('experiment','catalyst')
BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_state s JOIN kr36_v4_bot_state t ON t.id=s.id WHERE s.id=1 AND s.mode='live' AND t.experiments_enabled=1) THEN RAISE(ABORT,'experiments_disabled') END;
 SELECT CASE WHEN NEW.event_id NOT GLOB 'twitch:*' OR length(NEW.event_id)<>43 OR NEW.reason NOT IN ('ACCIDENT','UNSTABLE','QUANTUM_36','NORMAL','GREAT','DISCOVERY','SUPER_SYNTHESIS') THEN RAISE(ABORT,'invalid_experiment') END;
 SELECT CASE WHEN NEW.kind='experiment' AND (NEW.xp_delta NOT BETWEEN -100 AND 150 OR NEW.isotopes_delta NOT BETWEEN 0 AND 1 OR NEW.reason='SUPER_SYNTHESIS') THEN RAISE(ABORT,'invalid_experiment_reward') END;
 SELECT CASE WHEN NEW.kind='catalyst' AND (NEW.xp_delta NOT BETWEEN -100 AND 150 OR NEW.isotopes_delta<>-2 OR NEW.reason NOT IN ('ACCIDENT','SUPER_SYNTHESIS')) THEN RAISE(ABORT,'invalid_catalyst_reward') END;
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id WHERE p.profile_id=NEW.profile_id AND p.identity_kind='twitch' AND NEW.xp_after=b.xp+NEW.xp_delta AND NEW.isotopes_after=b.isotopes+NEW.isotopes_delta AND NEW.xp_after>=CASE WHEN b.xp>=22500 THEN 22500 WHEN b.xp>=18800 THEN 18800 WHEN b.xp>=15800 THEN 15800 WHEN b.xp>=13200 THEN 13200 WHEN b.xp>=11000 THEN 11000 WHEN b.xp>=9200 THEN 9200 WHEN b.xp>=7600 THEN 7600 WHEN b.xp>=6200 THEN 6200 WHEN b.xp>=5000 THEN 5000 WHEN b.xp>=4000 THEN 4000 WHEN b.xp>=3200 THEN 3200 WHEN b.xp>=2500 THEN 2500 WHEN b.xp>=1900 THEN 1900 WHEN b.xp>=1400 THEN 1400 WHEN b.xp>=1000 THEN 1000 WHEN b.xp>=700 THEN 700 WHEN b.xp>=450 THEN 450 WHEN b.xp>=250 THEN 250 WHEN b.xp>=100 THEN 100 ELSE 0 END) THEN RAISE(ABORT,'invalid_experiment_balance') END;
 SELECT CASE WHEN EXISTS (SELECT 1 FROM kr36_v4_cooldowns WHERE profile_id=NEW.profile_id AND action IN (NEW.kind,'experiment_lock') AND available_at>NEW.created_at) THEN RAISE(ABORT,'experiment_cooldown') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v4_experiment_apply
AFTER INSERT ON kr36_v4_ledger
WHEN NEW.kind IN ('experiment','catalyst')
BEGIN
 UPDATE kr36_v4_balances SET xp=NEW.xp_after,isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 UPDATE kr36_v4_profiles SET experiments=CASE WHEN experiments IS NULL THEN NULL ELSE experiments+1 END,accidents=CASE WHEN accidents IS NULL THEN NULL ELSE accidents+CASE WHEN NEW.reason='ACCIDENT' THEN 1 ELSE 0 END END WHERE profile_id=NEW.profile_id;
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) VALUES(NEW.profile_id,NEW.kind,(NEW.created_at/86400+1)*86400) ON CONFLICT(profile_id,action) DO UPDATE SET available_at=excluded.available_at;
 INSERT INTO kr36_v4_cooldowns(profile_id,action,available_at) SELECT NEW.profile_id,'experiment_lock',NEW.created_at+900 WHERE NEW.reason='ACCIDENT' ON CONFLICT(profile_id,action) DO UPDATE SET available_at=MAX(available_at,excluded.available_at);
END;
