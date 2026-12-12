-- V5 market: fixed-price cosmetics, immutable ownership, disabled until release.
CREATE TABLE IF NOT EXISTS kr36_v5_market_state(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)));
INSERT INTO kr36_v5_market_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS kr36_v5_catalog(sku TEXT PRIMARY KEY,slot TEXT NOT NULL CHECK(slot IN('title','badge','color','frame','pass','artifact','coffee','effect')),name TEXT NOT NULL,price INTEGER NOT NULL CHECK(price BETWEEN 0 AND 1000),available INTEGER NOT NULL CHECK(available IN(0,1)),description TEXT NOT NULL);
INSERT INTO kr36_v5_catalog VALUES
('syndicate','badge','Значок Синдиката',4,1,'Постоянный значок ☣'),
('smuggler','title','Контрабандист Ядра',5,1,'Постоянное звание'),
('neon','color','Спектр Kr-36',6,1,'Бирюзовый цвет ника в досье'),
('frame','frame','Контур реактора',10,1,'Неоновая рамка досье'),
('pulse','badge','Пульс ядра',15,1,'Анимированный значок в досье'),
('pass','pass','Пропуск Сектора 36',20,1,'Особое оформление пропуска'),
('artifact','artifact','Артефакт KR36',30,1,'Коллекционный предмет в досье'),
('coffee','coffee','Кофе лаборантам',2,1,'Следующие 10 подходящих начислений +2 XP, без накопления зарядов'),
('mint','effect','Нано-мята',1,0,'12 секунд анимации кота и музыкального сигнала; требуется OBS'),
('diversion','effect','Звуковая диверсия',1,0,'Перехват сигнала KR36: сканирование, радиопомехи и восстановление связи (6 секунд); требуется OBS'),
('alarm','effect','Боевая тревога',2,0,'Красные глаза кота на 3 минуты, короткий тихий сигнал; без изменения игрового экрана; требуется OBS')
ON CONFLICT(sku) DO NOTHING;
CREATE TABLE IF NOT EXISTS kr36_v5_inventory(profile_id INTEGER NOT NULL REFERENCES kr36_v4_profiles(profile_id),sku TEXT NOT NULL REFERENCES kr36_v5_catalog(sku),source TEXT NOT NULL CHECK(source IN('purchase','legacy','owner','earned')),acquired_at INTEGER NOT NULL DEFAULT(unixepoch()),PRIMARY KEY(profile_id,sku));
CREATE TABLE IF NOT EXISTS kr36_v5_equipped(profile_id INTEGER NOT NULL REFERENCES kr36_v4_profiles(profile_id),slot TEXT NOT NULL,sku TEXT NOT NULL,PRIMARY KEY(profile_id,slot),FOREIGN KEY(profile_id,sku) REFERENCES kr36_v5_inventory(profile_id,sku));
CREATE TABLE IF NOT EXISTS kr36_v5_coffee(profile_id INTEGER PRIMARY KEY REFERENCES kr36_v4_profiles(profile_id),charges INTEGER NOT NULL CHECK(charges BETWEEN 0 AND 10),last_purchase_day TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS kr36_v5_market_guard BEFORE INSERT ON kr36_v4_ledger WHEN NEW.kind='market_purchase'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_state s JOIN kr36_v5_market_state m ON m.id=s.id WHERE s.id=1 AND s.mode='live' AND m.enabled=1) THEN RAISE(ABORT,'market_disabled') END;
 SELECT CASE WHEN NOT ((NEW.event_id GLOB 'market:*' AND length(NEW.event_id)=43)) OR ABS(NEW.created_at-unixepoch())>30 OR date(NEW.created_at,'unixepoch')<>date('now') THEN RAISE(ABORT,'invalid_market_event') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id JOIN kr36_v5_catalog c ON c.sku=NEW.reason WHERE p.profile_id=NEW.profile_id AND p.identity_kind='twitch' AND p.twitch_login NOT IN ('wizebot','nightbot','streamelements','streamlabs','moobot','fossabot') AND c.available=1 AND c.price>0 AND c.slot<>'effect' AND NEW.xp_delta=0 AND NEW.xp_after=b.xp AND NEW.isotopes_delta=-c.price AND b.isotopes>=c.price AND NEW.isotopes_after=b.isotopes-c.price AND ((c.slot='coffee' AND NOT EXISTS(SELECT 1 FROM kr36_v5_coffee f WHERE f.profile_id=p.profile_id AND (f.charges>0 OR f.last_purchase_day=date('now')))) OR (c.slot<>'coffee' AND NOT EXISTS(SELECT 1 FROM kr36_v5_inventory i WHERE i.profile_id=p.profile_id AND i.sku=c.sku)))) THEN RAISE(ABORT,'invalid_market_purchase') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_market_apply AFTER INSERT ON kr36_v4_ledger WHEN NEW.kind='market_purchase'
BEGIN
 UPDATE kr36_v4_balances SET isotopes=NEW.isotopes_after,revision=revision+1,updated_at=NEW.created_at WHERE profile_id=NEW.profile_id;
 INSERT INTO kr36_v5_inventory(profile_id,sku,source) SELECT NEW.profile_id,c.sku,'purchase' FROM kr36_v5_catalog c WHERE c.sku=NEW.reason AND c.slot NOT IN ('coffee','effect');
 INSERT INTO kr36_v5_coffee(profile_id,charges,last_purchase_day) SELECT NEW.profile_id,10,date(NEW.created_at,'unixepoch') WHERE NEW.reason='coffee' ON CONFLICT(profile_id) DO UPDATE SET charges=10,last_purchase_day=excluded.last_purchase_day;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_equip_guard BEFORE INSERT ON kr36_v5_equipped
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v5_inventory i JOIN kr36_v5_catalog c ON c.sku=i.sku WHERE i.profile_id=NEW.profile_id AND i.sku=NEW.sku AND c.slot=NEW.slot AND c.slot NOT IN ('coffee','effect')) THEN RAISE(ABORT,'invalid_equip') END;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_equip_update_guard BEFORE UPDATE ON kr36_v5_equipped
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kr36_v5_inventory i JOIN kr36_v5_catalog c ON c.sku=i.sku WHERE i.profile_id=NEW.profile_id AND i.sku=NEW.sku AND c.slot=NEW.slot AND c.slot NOT IN ('coffee','effect')) THEN RAISE(ABORT,'invalid_equip') END;
END;
-- Restore only evidence explicitly present in the frozen export. Never infer ownership from XP or balances.
INSERT INTO kr36_v5_inventory(profile_id,sku,source)
SELECT p.profile_id,'smuggler','legacy' FROM kr36_v4_profiles p JOIN kr36_v4_state s ON s.id=1 JOIN kr36_import_users u ON u.snapshot_id=s.snapshot_id AND u.source_key=p.source_key
WHERE u.title IN ('Контрабандист Ядра','!титул Контрабандист Ядра') OR json_extract(u.raw_json,'$.lab_unlocked_title_контрабандист')=1
ON CONFLICT(profile_id,sku) DO NOTHING;
INSERT INTO kr36_v5_inventory(profile_id,sku,source)
SELECT p.profile_id,'syndicate','legacy' FROM kr36_v4_profiles p JOIN kr36_v4_state s ON s.id=1 JOIN kr36_import_users u ON u.snapshot_id=s.snapshot_id AND u.source_key=p.source_key
WHERE u.badge IN ('[☣️]','[☣]') OR json_extract(u.raw_json,'$.lab_unlocked_badge_синдикат')=1
ON CONFLICT(profile_id,sku) DO NOTHING;
INSERT INTO kr36_v5_equipped(profile_id,slot,sku)
SELECT i.profile_id,c.slot,i.sku FROM kr36_v5_inventory i JOIN kr36_v5_catalog c ON c.sku=i.sku JOIN kr36_v4_profiles p ON p.profile_id=i.profile_id
WHERE i.source='legacy' AND ((i.sku='smuggler' AND p.title='Контрабандист Ядра') OR (i.sku='syndicate' AND p.badge IN ('[☣️]','[☣]'))) 
ON CONFLICT(profile_id,slot) DO NOTHING;

-- Keep the existing public title/badge fields in sync with purchased cosmetics.
CREATE TRIGGER IF NOT EXISTS kr36_v5_equip_apply AFTER INSERT ON kr36_v5_equipped
BEGIN
 UPDATE kr36_v4_profiles SET title=(SELECT name FROM kr36_v5_catalog WHERE sku=NEW.sku) WHERE profile_id=NEW.profile_id AND NEW.slot='title';
 UPDATE kr36_v4_profiles SET badge=CASE NEW.sku WHEN 'syndicate' THEN '[☣️]' WHEN 'pulse' THEN '[✦]' ELSE (SELECT name FROM kr36_v5_catalog WHERE sku=NEW.sku) END WHERE profile_id=NEW.profile_id AND NEW.slot='badge';
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_equip_update_apply AFTER UPDATE ON kr36_v5_equipped
BEGIN
 UPDATE kr36_v4_profiles SET title=(SELECT name FROM kr36_v5_catalog WHERE sku=NEW.sku) WHERE profile_id=NEW.profile_id AND NEW.slot='title';
 UPDATE kr36_v4_profiles SET badge=CASE NEW.sku WHEN 'syndicate' THEN '[☣️]' WHEN 'pulse' THEN '[✦]' ELSE (SELECT name FROM kr36_v5_catalog WHERE sku=NEW.sku) END WHERE profile_id=NEW.profile_id AND NEW.slot='badge';
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_equip_clear AFTER DELETE ON kr36_v5_equipped
BEGIN
 UPDATE kr36_v4_profiles SET title='' WHERE profile_id=OLD.profile_id AND OLD.slot='title' AND title=(SELECT name FROM kr36_v5_catalog WHERE sku=OLD.sku);
 UPDATE kr36_v4_profiles SET badge='' WHERE profile_id=OLD.profile_id AND OLD.slot='badge' AND badge=CASE OLD.sku WHEN 'syndicate' THEN '[☣️]' WHEN 'pulse' THEN '[✦]' ELSE (SELECT name FROM kr36_v5_catalog WHERE sku=OLD.sku) END;
END;
