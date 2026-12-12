-- V5 verified milestones, separate from immutable historical LAB-* records. No XP grants during migration.
CREATE TABLE IF NOT EXISTS kr36_v5_achievement_catalog(code TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL,available INTEGER NOT NULL CHECK(available IN(0,1)));
INSERT INTO kr36_v5_achievement_catalog VALUES
('KR-01','Первая смена','Привязать Twitch ID',1),
('KR-02','Чистый синтез','Провести первый эксперимент',1),
('KR-03','Контейнер дня','Открыть первую капсулу',1),
('KR-04','Первое мурчание','Погладить или покормить кота',1),
('KR-05','Младший научный','Достичь 5-го уровня',1),
('KR-06','Непрерывная вахта','3 активных дня',1),
('KR-07','Радиоизотоп','Иметь хотя бы один Kr-36',1),
('KR-08','Вклад в эфир','50 подтверждённых начислений за чат',1),
('KR-09','Старший состав','Достичь 10-го уровня',1),
('KR-10','Недельный дежурный','7 активных дней',1),
('KR-11','Клиент Синдиката','Подтверждённая покупка',1),
('KR-12','Доверенный лаборант','Накопить 5 Kr-36 одновременно',1),
('KR-13','Защитный протокол','Пережить первую аварию реактора',1),
('KR-14','Испытатель судьбы','Провести 5 экспериментов (катализатор упразднён)',1),
('KR-15','Ветеран инцидентов','5 аварий реактора',1),
('KR-16','Повелитель плазмы','25 подтверждённых успешных экспериментов',1),
('KR-17','Главный снабженец','10 кормлений кота',1),
('KR-18','Стальные нервы','Получить настоящий кусь',1),
('KR-19','Квантовое мурчание','Получить редкий бонус мурчания',1),
('KR-20','Тайный тайник','Получить Kr-36 от кота',1),
('KR-21','Архивариус Сектора','10 открытых капсул',1),
('KR-22','Боевой режим','Подтверждённое завершение боевой тревоги',1),
('KR-23','Завсегдатай бункера','14 активных дней',1),
('KR-24','Научный консультант','Достичь 15-го уровня',1),
('KR-25','Экипирован','Экипировать титул или значок',1),
('KR-26','Спонсор смены','Купить кофе',1),
('KR-27','Контрабандист','Владеть титулом Контрабандист Ядра',1),
('KR-28','Полный запас','Накопить 10 Kr-36 одновременно',1),
('KR-29','Резонанс 36','Абсолютный резонанс №36',1),
('KR-30','Абсолютный ноль','Коллапс реактора',1),
('KR-31','Золотой контейнер','Золотая капсула V5',1),
('KR-32','Месяц на вахте','30 активных дней',1),
('KR-33','Кошачья мята','Подтверждённое завершение нано-мяты',1),
('KR-34','Калибровщик Ядра','Подтверждённое комбо от 30 в архиве реактора',1),
('KR-35','Ветеран Сингулярности','100 успешных экспериментов',1),
('KR-36','Верховный Архитектор','Достичь 20-го уровня',1)
ON CONFLICT(code) DO NOTHING;
CREATE TABLE IF NOT EXISTS kr36_v5_achievements(profile_id INTEGER NOT NULL REFERENCES kr36_v4_profiles(profile_id),code TEXT NOT NULL REFERENCES kr36_v5_achievement_catalog(code),unlocked_at INTEGER NOT NULL DEFAULT(unixepoch()),PRIMARY KEY(profile_id,code));
INSERT INTO kr36_v5_catalog(sku,slot,name,price,available,description) VALUES
('starter_title','title','Стажёр',0,0,'Базовый допуск'),
('lab_title','title','Лаборант',0,0,'Базовый допуск'),
('scout','title','Следопыт бункера',0,0,'10 активных дней'),
('plasma','title','Укротитель Плазмы',0,0,'25 экспериментов'),
('universe','title','Создатель Вселенной',0,0,'Достичь 20-го уровня'),
('architect','title','Верховный Архитектор Сингулярности',0,0,'Достичь 20-го уровня'),
('starter_badge','badge','[Стажёр]',0,0,'Базовый знак'),
('cat_friend','badge','[🐾]',0,0,'15 подтверждённых действий с котом'),
('resonance','badge','[⚡]',0,0,'Достичь 10-го уровня'),
('siren_legacy','badge','Под Сирену',0,0,'Сохранённый исторический значок'),
('gold_container','badge','[★]',0,0,'Золотая капсула'),
('reactor_36','title','Хранитель резонанса №36',0,0,'Абсолютный резонанс №36')
ON CONFLICT(sku) DO NOTHING;
CREATE VIEW IF NOT EXISTS kr36_v5_achievement_metrics AS
 SELECT p.profile_id,p.identity_kind,
 MAX(COALESCE(u.active_days,0)+COALESCE(l.days,0),COALESCE(p.active_days,0)) days,
 MAX(COALESCE(u.experiments,0)+COALESCE(l.experiments,0),COALESCE(p.experiments,0)) experiments,
 MAX(COALESCE(u.accidents,0)+COALESCE(l.accidents,0),COALESCE(p.accidents,0)) accidents,
 MAX(b.xp,COALESCE(l.peak_xp,0)) peak_xp,MAX(b.isotopes,COALESCE(l.peak_kr,0)) peak_kr,
 COALESCE(l.capsules,0)+(SELECT COUNT(DISTINCT a.claim_date) FROM kr36_import_capsules a WHERE a.snapshot_id=s.snapshot_id AND a.source_key=p.source_key AND a.claimed=1 AND NOT EXISTS(SELECT 1 FROM kr36_v4_ledger x WHERE x.profile_id=p.profile_id AND x.kind='capsule' AND date(x.created_at,'unixepoch')=a.claim_date)) capsules,
 COALESCE(l.care,0) care,MAX(COALESCE(l.cat_actions,0),COALESCE(l.cat_actions,0)+CASE WHEN json_type(u.raw_json,'$.lab_cat_actions')='integer' THEN MAX(0,json_extract(u.raw_json,'$.lab_cat_actions')) WHEN json_type(u.raw_json,'$.catActions')='integer' THEN MAX(0,json_extract(u.raw_json,'$.catActions')) ELSE 0 END) cat_actions,
 COALESCE(l.chat_awards,0) chat_awards,COALESCE(l.successes,0) successes,COALESCE(l.feeds,0) feeds,COALESCE(l.bites,0) bites,COALESCE(l.pet_gift,0) pet_gift,COALESCE(l.feed_gift,0) feed_gift,
 COALESCE(l.purchases,0) purchases,COALESCE(l.coffee,0) coffee,COALESCE(l.quantum,0) quantum,COALESCE(l.collapse,0) collapse,COALESCE(l.gold,0) gold,
 (SELECT COUNT(*) FROM kr36_v5_inventory i WHERE i.profile_id=p.profile_id AND i.source='legacy' AND i.sku IN ('smuggler','syndicate')) legacy_purchase,
 (SELECT COUNT(*) FROM kr36_v5_inventory i WHERE i.profile_id=p.profile_id AND i.sku='smuggler')+COALESCE(l.smuggler,0) smuggler,
 CASE WHEN COALESCE(p.title,'')<>'' OR COALESCE(p.badge,'')<>'' OR EXISTS(SELECT 1 FROM kr36_v5_equipped e WHERE e.profile_id=p.profile_id AND e.slot IN ('title','badge')) THEN 1 ELSE 0 END equipped,
 CASE WHEN u.badge='Под Сирену' THEN 1 ELSE 0 END legacy_siren,
 COALESCE((SELECT MAX(a.combo) FROM kr36_import_reactor a WHERE a.snapshot_id=s.snapshot_id AND a.source_key=p.source_key),0) reactor_combo
 FROM kr36_v4_profiles p JOIN kr36_v4_balances b ON b.profile_id=p.profile_id JOIN kr36_v4_state s ON s.id=1
 LEFT JOIN kr36_import_users u ON u.snapshot_id=s.snapshot_id AND u.source_key=p.source_key
 LEFT JOIN (SELECT profile_id,MAX(xp_after) peak_xp,MAX(isotopes_after) peak_kr,
 SUM(kind='chat_activity' AND reason IN ('CHAT_DAY_V5','CHAT_DAY_COFFEE_V5')) days,
 SUM(kind IN ('experiment','catalyst')) experiments,
 SUM(kind IN ('experiment','catalyst') AND reason IN ('ACCIDENT','COLLAPSE')) accidents,
 SUM(kind='capsule') capsules,SUM(kind IN ('cat_pet','cat_feed')) care,SUM(kind IN ('cat_pet','cat_feed','cat_bite')) cat_actions,
 SUM(kind='chat_activity') chat_awards,
 SUM(kind IN ('experiment','catalyst') AND reason IN ('MINOR_SYNTHESIS','NORMAL','ISOTOPE','DISCOVERY','GREAT','QUANTUM_36','SUPER_SYNTHESIS')) successes,
 SUM(kind='cat_feed') feeds,SUM(kind='cat_bite' AND reason='BITE') bites,
 SUM(kind='cat_pet' AND reason='PET_GIFT' AND xp_delta>0) pet_gift,
 SUM(kind='cat_feed' AND reason='FEED_GIFT' AND isotopes_delta>0) feed_gift,
 SUM(kind='market_purchase') purchases,SUM(kind='market_purchase' AND reason='coffee') coffee,
 SUM(kind='market_purchase' AND reason='smuggler') smuggler,
 SUM(kind='experiment' AND reason='QUANTUM_36') quantum,SUM(kind='experiment' AND reason='COLLAPSE') collapse,SUM(kind='capsule' AND reason='CAPSULE_GOLD') gold
 FROM kr36_v4_ledger GROUP BY profile_id) l ON l.profile_id=p.profile_id
 WHERE p.identity_kind IN ('legacy_login','twitch') AND COALESCE(p.twitch_login,p.source_key) NOT IN ('wizebot','nightbot','streamelements','streamlabs','moobot','fossabot');
CREATE VIEW IF NOT EXISTS kr36_v5_achievement_candidates AS
 SELECT m.profile_id,a.code FROM kr36_v5_achievement_metrics m JOIN kr36_v5_achievement_catalog a ON a.available=1 AND CASE a.code
 WHEN 'KR-01' THEN (m.identity_kind='twitch')
 WHEN 'KR-02' THEN (m.experiments>=1)
 WHEN 'KR-03' THEN (m.capsules>=1)
 WHEN 'KR-04' THEN (m.care>=1)
 WHEN 'KR-05' THEN (m.peak_xp>=700)
 WHEN 'KR-06' THEN (m.days>=3)
 WHEN 'KR-07' THEN (m.peak_kr>=1)
 WHEN 'KR-08' THEN (m.chat_awards>=50)
 WHEN 'KR-09' THEN (m.peak_xp>=3200)
 WHEN 'KR-10' THEN (m.days>=7)
 WHEN 'KR-11' THEN (m.purchases>=1 OR m.legacy_purchase>=1)
 WHEN 'KR-12' THEN (m.peak_kr>=5)
 WHEN 'KR-13' THEN (m.accidents>=1)
 WHEN 'KR-14' THEN (m.experiments>=5)
 WHEN 'KR-15' THEN (m.accidents>=5)
 WHEN 'KR-16' THEN (m.successes>=25)
 WHEN 'KR-17' THEN (m.feeds>=10)
 WHEN 'KR-18' THEN (m.bites>=1)
 WHEN 'KR-19' THEN (m.pet_gift>=1)
 WHEN 'KR-20' THEN (m.feed_gift>=1)
 WHEN 'KR-21' THEN (m.capsules>=10)
 WHEN 'KR-22' THEN (0=1)
 WHEN 'KR-23' THEN (m.days>=14)
 WHEN 'KR-24' THEN (m.peak_xp>=9200)
 WHEN 'KR-25' THEN (m.equipped>=1)
 WHEN 'KR-26' THEN (m.coffee>=1)
 WHEN 'KR-27' THEN (m.smuggler>=1)
 WHEN 'KR-28' THEN (m.peak_kr>=10)
 WHEN 'KR-29' THEN (m.quantum>=1)
 WHEN 'KR-30' THEN (m.collapse>=1)
 WHEN 'KR-31' THEN (m.gold>=1)
 WHEN 'KR-32' THEN (m.days>=30)
 WHEN 'KR-33' THEN (0=1)
 WHEN 'KR-34' THEN (m.reactor_combo>=30)
 WHEN 'KR-35' THEN (m.successes>=100)
 WHEN 'KR-36' THEN (m.peak_xp>=22500)
 ELSE 0 END;
CREATE VIEW IF NOT EXISTS kr36_v5_wardrobe_candidates AS
 SELECT m.profile_id,c.sku FROM kr36_v5_achievement_metrics m JOIN kr36_v5_catalog c ON c.price=0 AND CASE c.sku
 WHEN 'starter_title' THEN (1=1)
 WHEN 'lab_title' THEN (1=1)
 WHEN 'scout' THEN (m.days>=10)
 WHEN 'plasma' THEN (m.experiments>=25)
 WHEN 'universe' THEN (m.peak_xp>=22500)
 WHEN 'architect' THEN (m.peak_xp>=22500)
 WHEN 'starter_badge' THEN (1=1)
 WHEN 'cat_friend' THEN (m.cat_actions>=15)
 WHEN 'resonance' THEN (m.peak_xp>=3200)
 WHEN 'siren_legacy' THEN (m.legacy_siren=1)
 WHEN 'gold_container' THEN (m.gold>=1)
 WHEN 'reactor_36' THEN (m.quantum>=1)
 ELSE 0 END;
 INSERT INTO kr36_v5_achievements(profile_id,code) SELECT profile_id,code FROM kr36_v5_achievement_candidates WHERE 1=1 ON CONFLICT(profile_id,code) DO NOTHING;
 INSERT INTO kr36_v5_inventory(profile_id,sku,source) SELECT profile_id,sku,'earned' FROM kr36_v5_wardrobe_candidates WHERE 1=1 ON CONFLICT(profile_id,sku) DO NOTHING;
CREATE TRIGGER IF NOT EXISTS kr36_v5_milestone_ledger AFTER INSERT ON kr36_v4_ledger
BEGIN
 INSERT INTO kr36_v5_achievements(profile_id,code) SELECT profile_id,code FROM kr36_v5_achievement_candidates WHERE profile_id=NEW.profile_id ON CONFLICT(profile_id,code) DO NOTHING;
 INSERT INTO kr36_v5_inventory(profile_id,sku,source) SELECT profile_id,sku,'earned' FROM kr36_v5_wardrobe_candidates WHERE profile_id=NEW.profile_id ON CONFLICT(profile_id,sku) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_milestone_link AFTER UPDATE OF identity_kind ON kr36_v4_profiles WHEN NEW.identity_kind='twitch'
BEGIN
 INSERT INTO kr36_v5_achievements(profile_id,code) SELECT profile_id,code FROM kr36_v5_achievement_candidates WHERE profile_id=NEW.profile_id ON CONFLICT(profile_id,code) DO NOTHING;
 INSERT INTO kr36_v5_inventory(profile_id,sku,source) SELECT profile_id,sku,'earned' FROM kr36_v5_wardrobe_candidates WHERE profile_id=NEW.profile_id ON CONFLICT(profile_id,sku) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_milestone_equip AFTER INSERT ON kr36_v5_equipped
BEGIN
 INSERT INTO kr36_v5_achievements(profile_id,code) SELECT profile_id,code FROM kr36_v5_achievement_candidates WHERE profile_id=NEW.profile_id ON CONFLICT(profile_id,code) DO NOTHING;
 INSERT INTO kr36_v5_inventory(profile_id,sku,source) SELECT profile_id,sku,'earned' FROM kr36_v5_wardrobe_candidates WHERE profile_id=NEW.profile_id ON CONFLICT(profile_id,sku) DO NOTHING;
END;
CREATE TRIGGER IF NOT EXISTS kr36_v5_milestone_equip_update AFTER UPDATE ON kr36_v5_equipped
BEGIN
 INSERT INTO kr36_v5_achievements(profile_id,code) SELECT profile_id,code FROM kr36_v5_achievement_candidates WHERE profile_id=NEW.profile_id ON CONFLICT(profile_id,code) DO NOTHING;
 INSERT INTO kr36_v5_inventory(profile_id,sku,source) SELECT profile_id,sku,'earned' FROM kr36_v5_wardrobe_candidates WHERE profile_id=NEW.profile_id ON CONFLICT(profile_id,sku) DO NOTHING;
END;
-- Restore known active legacy title/badge as equipped only once, without changing historical values.
INSERT INTO kr36_v5_equipped(profile_id,slot,sku)
SELECT i.profile_id,c.slot,i.sku FROM kr36_v5_inventory i JOIN kr36_v5_catalog c ON c.sku=i.sku JOIN kr36_v4_profiles p ON p.profile_id=i.profile_id
WHERE c.price=0 AND ((c.slot='title' AND p.title IN (c.name,'!титул '||c.name)) OR (c.slot='badge' AND p.badge=c.name))
ON CONFLICT(profile_id,slot) DO NOTHING;
