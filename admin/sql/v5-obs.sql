-- V5 OBS effects: reserve free in-game Kr-36, settle after playback, refund expired/failed delivery.
CREATE TABLE IF NOT EXISTS kr36_v5_obs_state(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),heartbeat_until INTEGER NOT NULL DEFAULT 0);
INSERT INTO kr36_v5_obs_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS kr36_v5_obs_jobs(
 event_id TEXT PRIMARY KEY REFERENCES kr36_v4_ledger(event_id),profile_id INTEGER NOT NULL REFERENCES kr36_v4_profiles(profile_id),
 sku TEXT NOT NULL CHECK(sku IN('mint','diversion','alarm')),price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 2),
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN('queued','running','delivered','refund_pending','refunded')),
 created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,started_at INTEGER,finished_at INTEGER,lease TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS kr36_v5_obs_one_active ON kr36_v5_obs_jobs((1)) WHERE status IN('queued','running');
CREATE INDEX IF NOT EXISTS kr36_v5_obs_by_profile ON kr36_v5_obs_jobs(profile_id,created_at);
CREATE INDEX IF NOT EXISTS kr36_v5_obs_status_expiry ON kr36_v5_obs_jobs(status,expires_at);
CREATE VIEW IF NOT EXISTS kr36_v5_obs_ready AS SELECT 1 ready FROM kr36_v4_state s JOIN kr36_v5_market_state m ON m.id=s.id JOIN kr36_v5_obs_state o ON o.id=s.id JOIN kr36_v5_stream_lease l ON l.id=s.id WHERE s.id=1 AND s.mode='live' AND m.enabled=1 AND o.enabled=1 AND o.heartbeat_until>unixepoch() AND l.live_until>unixepoch();
CREATE TRIGGER IF NOT EXISTS kr36_v5_obs_reserve_guard BEFORE INSERT ON kr36_v4_ledger WHEN NEW.kind='obs_reserve'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v5_obs_ready) THEN RAISE(ABORT,'obs_unavailable') END;
 SELECT CASE WHEN NEW.event_id NOT GLOB 'market:*' OR length(NEW.event_id)<>43 OR ABS(NEW.created_at-unixepoch())>10 THEN RAISE(ABORT,'invalid_obs_event') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id JOIN kr36_v5_catalog c ON c.sku=NEW.reason WHERE p.profile_id=NEW.profile_id AND p.identity_kind='twitch' AND p.twitch_login NOT IN ('wizebot','nightbot','streamelements','streamlabs','moobot','fossabot') AND c.slot='effect' AND c.sku IN('mint','diversion','alarm') AND c.price=CASE c.sku WHEN 'alarm' THEN 2 ELSE 1 END AND NEW.xp_delta=0 AND NEW.xp_after=b.xp AND NEW.isotopes_delta=-c.price AND b.isotopes>=c.price AND NEW.isotopes_after=b.isotopes-c.price) THEN RAISE(ABORT,'invalid_obs_reserve') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM kr36_v5_obs_jobs WHERE status IN('queued','running')) OR EXISTS(SELECT 1 FROM kr36_v5_obs_jobs WHERE profile_id=NEW.profile_id AND (status='refund_pending' OR created_at>unixepoch()-60)) OR (SELECT COUNT(*) FROM kr36_v5_obs_jobs WHERE profile_id=NEW.profile_id AND created_at>=unixepoch('now','start of day') AND status<>'refunded')>=3 THEN RAISE(ABORT,'obs_busy_or_limit') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_obs_reserve_apply AFTER INSERT ON kr36_v4_ledger WHEN NEW.kind='obs_reserve'
BEGIN
 UPDATE kr36_v4_balances SET isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 INSERT INTO kr36_v5_obs_jobs(event_id,profile_id,sku,price,created_at,expires_at) VALUES(NEW.event_id,NEW.profile_id,NEW.reason,-NEW.isotopes_delta,NEW.created_at,NEW.created_at+30);
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_obs_refund_guard BEFORE INSERT ON kr36_v4_ledger WHEN NEW.kind='obs_refund'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v5_obs_jobs j JOIN kr36_v4_balances b ON b.profile_id=j.profile_id WHERE j.status='refund_pending' AND NEW.event_id='refund:'||j.event_id AND NEW.profile_id=j.profile_id AND NEW.reason=j.sku AND NEW.xp_delta=0 AND NEW.xp_after=b.xp AND NEW.isotopes_delta=j.price AND NEW.isotopes_after=b.isotopes+j.price AND NEW.isotopes_after<=2147483647) THEN RAISE(ABORT,'invalid_obs_refund') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_obs_refund_apply AFTER INSERT ON kr36_v4_ledger WHEN NEW.kind='obs_refund'
BEGIN
 UPDATE kr36_v4_balances SET isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 UPDATE kr36_v5_obs_jobs SET status='refunded',finished_at=NEW.created_at WHERE 'refund:'||event_id=NEW.event_id AND status='refund_pending';
END;
-- New milestones are granted only on confirmed completed playback, not reservation.
CREATE TRIGGER IF NOT EXISTS kr36_v5_obs_delivered AFTER UPDATE OF status ON kr36_v5_obs_jobs WHEN NEW.status='delivered' AND OLD.status='running'
BEGIN
 INSERT INTO kr36_v5_achievements(profile_id,code) SELECT NEW.profile_id,CASE NEW.sku WHEN 'alarm' THEN 'KR-22' ELSE 'KR-33' END WHERE NEW.sku IN('alarm','mint') ON CONFLICT(profile_id,code) DO NOTHING;
 INSERT INTO kr36_v5_achievements(profile_id,code) VALUES(NEW.profile_id,'KR-11') ON CONFLICT(profile_id,code) DO NOTHING;
END;
-- Protect state transitions as well as economic ledger writes.
CREATE TRIGGER IF NOT EXISTS kr36_v5_obs_transition BEFORE UPDATE OF status ON kr36_v5_obs_jobs
BEGIN
 SELECT CASE WHEN NOT (
  (OLD.status='queued' AND NEW.status='running' AND NEW.lease IS NOT NULL AND length(NEW.lease)=36 AND NEW.started_at=unixepoch() AND OLD.expires_at>unixepoch() AND NEW.expires_at=NEW.started_at+30+CASE NEW.sku WHEN 'mint' THEN 12 WHEN 'diversion' THEN 6 ELSE 180 END AND EXISTS(SELECT 1 FROM kr36_v5_obs_ready))
  OR (OLD.status='running' AND NEW.status='delivered' AND NEW.lease=OLD.lease AND NEW.finished_at=unixepoch() AND OLD.expires_at>unixepoch() AND OLD.started_at+CASE OLD.sku WHEN 'mint' THEN 12 WHEN 'diversion' THEN 6 ELSE 180 END<=unixepoch() AND EXISTS(SELECT 1 FROM kr36_v5_obs_ready))
  OR (OLD.status IN('queued','running') AND NEW.status='refund_pending')
  OR (OLD.status='refund_pending' AND NEW.status='refunded' AND EXISTS(SELECT 1 FROM kr36_v4_ledger WHERE event_id='refund:'||OLD.event_id AND kind='obs_refund'))
 ) THEN RAISE(ABORT,'invalid_obs_transition') END;
END;
