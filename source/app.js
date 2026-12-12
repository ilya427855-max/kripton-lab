'use strict';
    const PUBLIC_API = "https://kripton-lab-admin.ilya427855.workers.dev/public/v4/";

    const XP_THRESHOLDS = [
        0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200, 
        4000, 5000, 6200, 7600, 9200, 11000, 13200, 15800, 18800, 22500
    ];

    const RANK_TITLES = [
        "Стажёр", "Лаборант", "Младший техник", "Техник ядра",
        "Инженер реактора", "Старший инженер", "Научный сотрудник", "Специалист спектра",
        "Оператор распада", "Ведущий физик", "Начальник смены", "Куратор сектора",
        "Главный технолог", "Комиссар безопасности", "Архитектор барьера", "Магистр излучения",
        "Хранитель изотопа", "Заместитель директора", "Директор комплекса", "Верховный Архитектор Сингулярности"
    ];

    // 36 Каноничных Вех Сектора №36
    const ACHIEVEMENTS_36 = [
  {
    "id": 1,
    "code": "KR-01",
    "name": "Первая смена",
    "desc": "Привязать Twitch ID",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 2,
    "code": "KR-02",
    "name": "Чистый синтез",
    "desc": "Провести первый эксперимент",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 3,
    "code": "KR-03",
    "name": "Контейнер дня",
    "desc": "Открыть первую капсулу",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 4,
    "code": "KR-04",
    "name": "Первое мурчание",
    "desc": "Погладить или покормить кота",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 5,
    "code": "KR-05",
    "name": "Младший научный",
    "desc": "Достичь 5-го уровня",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 6,
    "code": "KR-06",
    "name": "Непрерывная вахта",
    "desc": "3 активных дня",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 7,
    "code": "KR-07",
    "name": "Радиоизотоп",
    "desc": "Иметь хотя бы один Kr-36",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 8,
    "code": "KR-08",
    "name": "Вклад в эфир",
    "desc": "50 подтверждённых начислений за чат",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 9,
    "code": "KR-09",
    "name": "Старший состав",
    "desc": "Достичь 10-го уровня",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 10,
    "code": "KR-10",
    "name": "Недельный дежурный",
    "desc": "7 активных дней",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 11,
    "code": "KR-11",
    "name": "Клиент Синдиката",
    "desc": "Подтверждённая покупка",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 12,
    "code": "KR-12",
    "name": "Доверенный лаборант",
    "desc": "Накопить 5 Kr-36 одновременно",
    "available": true,
    "group": "COMMON",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 13,
    "code": "KR-13",
    "name": "Защитный протокол",
    "desc": "Пережить первую аварию реактора",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 14,
    "code": "KR-14",
    "name": "Испытатель судьбы",
    "desc": "Провести 5 экспериментов (катализатор упразднён)",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 15,
    "code": "KR-15",
    "name": "Ветеран инцидентов",
    "desc": "5 аварий реактора",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 16,
    "code": "KR-16",
    "name": "Повелитель плазмы",
    "desc": "25 подтверждённых успешных экспериментов",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 17,
    "code": "KR-17",
    "name": "Главный снабженец",
    "desc": "10 кормлений кота",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 18,
    "code": "KR-18",
    "name": "Стальные нервы",
    "desc": "Получить настоящий кусь",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 19,
    "code": "KR-19",
    "name": "Квантовое мурчание",
    "desc": "Получить редкий бонус мурчания",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 20,
    "code": "KR-20",
    "name": "Тайный тайник",
    "desc": "Получить Kr-36 от кота",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 21,
    "code": "KR-21",
    "name": "Архивариус Сектора",
    "desc": "10 открытых капсул",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 22,
    "code": "KR-22",
    "name": "Боевой режим",
    "desc": "Подтверждённое завершение боевой тревоги",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 23,
    "code": "KR-23",
    "name": "Завсегдатай бункера",
    "desc": "14 активных дней",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 24,
    "code": "KR-24",
    "name": "Научный консультант",
    "desc": "Достичь 15-го уровня",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 25,
    "code": "KR-25",
    "name": "Экипирован",
    "desc": "Экипировать титул или значок",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 26,
    "code": "KR-26",
    "name": "Спонсор смены",
    "desc": "Купить кофе",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 27,
    "code": "KR-27",
    "name": "Контрабандист",
    "desc": "Владеть титулом Контрабандист Ядра",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 28,
    "code": "KR-28",
    "name": "Полный запас",
    "desc": "Накопить 10 Kr-36 одновременно",
    "available": true,
    "group": "SECRET",
    "isSecret": false,
    "reward": "Постоянная веха"
  },
  {
    "id": 29,
    "code": "KR-29",
    "name": "Резонанс 36",
    "desc": "Абсолютный резонанс №36",
    "available": true,
    "group": "SPECIAL",
    "isSecret": true,
    "reward": "Титул «Хранитель резонанса №36»"
  },
  {
    "id": 30,
    "code": "KR-30",
    "name": "Абсолютный ноль",
    "desc": "Коллапс реактора",
    "available": true,
    "group": "SPECIAL",
    "isSecret": true,
    "reward": "Постоянная веха"
  },
  {
    "id": 31,
    "code": "KR-31",
    "name": "Золотой контейнер",
    "desc": "Золотая капсула V5",
    "available": true,
    "group": "SPECIAL",
    "isSecret": true,
    "reward": "Значок [★]"
  },
  {
    "id": 32,
    "code": "KR-32",
    "name": "Месяц на вахте",
    "desc": "30 активных дней",
    "available": true,
    "group": "SPECIAL",
    "isSecret": true,
    "reward": "Постоянная веха"
  },
  {
    "id": 33,
    "code": "KR-33",
    "name": "Кошачья мята",
    "desc": "Подтверждённое завершение нано-мяты",
    "available": true,
    "group": "SPECIAL",
    "isSecret": true,
    "reward": "Постоянная веха"
  },
  {
    "id": 34,
    "code": "KR-34",
    "name": "Калибровщик Ядра",
    "desc": "Подтверждённое комбо от 30 в архиве реактора",
    "available": true,
    "group": "SPECIAL",
    "isSecret": true,
    "reward": "Постоянная веха"
  },
  {
    "id": 35,
    "code": "KR-35",
    "name": "Ветеран Сингулярности",
    "desc": "100 успешных экспериментов",
    "available": true,
    "group": "SPECIAL",
    "isSecret": true,
    "reward": "Постоянная веха"
  },
  {
    "id": 36,
    "code": "KR-36",
    "name": "Верховный Архитектор",
    "desc": "Достичь 20-го уровня",
    "available": true,
    "group": "SPECIAL",
    "isSecret": true,
    "reward": "Постоянная веха"
  }
];
const TITLES_CONFIG = [
  {
    "sku": "starter_title",
    "slot": "title",
    "name": "Стажёр",
    "desc": "Базовый допуск"
  },
  {
    "sku": "lab_title",
    "slot": "title",
    "name": "Лаборант",
    "desc": "Базовый допуск"
  },
  {
    "sku": "scout",
    "slot": "title",
    "name": "Следопыт бункера",
    "desc": "10 активных дней"
  },
  {
    "sku": "plasma",
    "slot": "title",
    "name": "Укротитель Плазмы",
    "desc": "25 экспериментов"
  },
  {
    "sku": "universe",
    "slot": "title",
    "name": "Создатель Вселенной",
    "desc": "Достичь 20-го уровня"
  },
  {
    "sku": "architect",
    "slot": "title",
    "name": "Верховный Архитектор Сингулярности",
    "desc": "Достичь 20-го уровня"
  },
  {
    "sku": "reactor_36",
    "slot": "title",
    "name": "Хранитель резонанса №36",
    "desc": "Абсолютный резонанс №36"
  },
  {
    "sku": "smuggler",
    "slot": "title",
    "name": "Контрабандист Ядра",
    "desc": "Покупка · 5 Kr-36"
  }
];
const BADGES_CONFIG = [
  {
    "sku": "starter_badge",
    "slot": "badge",
    "name": "[Стажёр]",
    "desc": "Базовый знак"
  },
  {
    "sku": "cat_friend",
    "slot": "badge",
    "name": "[🐾]",
    "desc": "15 подтверждённых действий с котом"
  },
  {
    "sku": "resonance",
    "slot": "badge",
    "name": "[⚡]",
    "desc": "Достичь 10-го уровня"
  },
  {
    "sku": "siren_legacy",
    "slot": "badge",
    "name": "Под Сирену",
    "desc": "Сохранённый исторический значок"
  },
  {
    "sku": "gold_container",
    "slot": "badge",
    "name": "[★]",
    "desc": "Золотая капсула"
  },
  {
    "sku": "syndicate",
    "slot": "badge",
    "name": "[☣️]",
    "desc": "Покупка · 4 Kr-36"
  },
  {
    "sku": "pulse",
    "slot": "badge",
    "name": "[✦]",
    "desc": "Покупка · 15 Kr-36"
  }
];

const guestProfile = () => ({
    username: 'Гость Лаборатории', level: 1, xp: 0, days: 0, chat: 0,
    exp: 0, accidents: 0, catActions: null, isotopes: 0, title: '', badge: ''
});
let userData = guestProfile();
let hasProfile = false;
let activeCatFilter = 'ALL';
let activeStatusFilter = 'ALL';
let profileRequest = 0;
let lastProfileRefresh = 0;
let toastTimer;
const el = id => document.getElementById(id);
const normalizeUser = name => String(name || '').trim().toLowerCase().replace(/^@/, '');
const safeNumber = value => Math.max(0, Number.parseInt(value, 10) || 0);
const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const textAt = (id, value) => { if (el(id)) el(id).textContent = value; };

function calcLevel(xp) {
    let level = 1;
    for (let i = 0; i < XP_THRESHOLDS.length; i++) {
        if (xp >= XP_THRESHOLDS[i]) level = i + 1;
    }
    return Math.min(level, 20);
}

function setSyncStatus(message, state = 'idle') {
    const status = el('sync-status');
    if (status) {
        status.textContent = message;
        status.dataset.state = state;
    }
}

async function loadUserData(targetUser, updateUrl = false, background = false) {
    const cleanUser = normalizeUser(targetUser);
    if (!/^[a-z0-9_]{3,25}$/.test(cleanUser)) {
        setSyncStatus('Введите Twitch-ник: 3–25 латинских букв, цифр или знак _.', 'error');
        return;
    }
    const request = ++profileRequest;
    if (!background) {
        hasProfile = false;
        userData = guestProfile();
        updateProfileUI(); renderAchievements(); renderWardrobe(); checkCapsuleAvailability();
        if (el('username-input')) el('username-input').value = cleanUser;
        setSyncStatus('Синхронизация досье…', 'loading');
    }
    const applyButton = el('profile-load-btn');
    if (applyButton) applyButton.setAttribute('aria-busy', 'true');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(`${PUBLIC_API}profile?login=${encodeURIComponent(cleanUser)}`, {
            cache: 'no-cache', credentials: 'omit', signal: controller.signal
        });
        if (!response.ok) throw new Error(`d1-${response.status}`);
        const cloudData = await response.json();
        if (request !== profileRequest) return;
        if (!cloudData || typeof cloudData !== 'object' || Array.isArray(cloudData)) {
            setSyncStatus(background ? 'Нет свежего досье. Показаны последние загруженные данные.' : 'Досье пока нет в D1. Регистрация новых профилей откроется после подключения бота V4.', background ? 'stale' : 'empty');
            return;
        }
        if (cloudData.source !== 'd1' || cloudData.user !== cleanUser) throw new Error('dossier-source');
        userData = {
            username: typeof cloudData.user === 'string' && cloudData.user.trim() ? cloudData.user : cleanUser,
            xp: safeNumber(cloudData.lab_xp ?? cloudData.xp),
            days: safeNumber(cloudData.lab_active_days ?? cloudData.days),
            chat: (cloudData.lab_commands_count ?? cloudData.chat) == null ? null : safeNumber(cloudData.lab_commands_count ?? cloudData.chat),
            exp: safeNumber(cloudData.lab_experiments ?? cloudData.experiments),
            accidents: safeNumber(cloudData.lab_exp_accident ?? cloudData.accidents),
            isotopes: safeNumber(cloudData.lab_isotopes ?? cloudData.isotopes),
            title: String(cloudData.lab_active_title ?? cloudData.title ?? ''),
            badge: String(cloudData.lab_active_badge ?? cloudData.badge ?? ''),
            cosmetics: cloudData.cosmetics&&typeof cloudData.cosmetics==='object'?cloudData.cosmetics:{},
            achievementReady:cloudData.achievement_ready===true,
            achievementCodes:Array.isArray(cloudData.achievement_codes)?cloudData.achievement_codes:[],
            legacyAchievements:Array.isArray(cloudData.legacy_achievements)?cloudData.legacy_achievements:[],
            wardrobeOwned:Array.isArray(cloudData.wardrobe_owned)?cloudData.wardrobe_owned:[],
            catActions: (cloudData.lab_cat_actions ?? cloudData.catActions) == null ? null : safeNumber(cloudData.lab_cat_actions ?? cloudData.catActions),
            lastUpdated: safeNumber(cloudData.last_updated),
            capsulesEnabled: cloudData.capsules_enabled===true,
            capsuleEligible: cloudData.capsule_eligible===true,
            level: 1
        };
        userData.level = calcLevel(userData.xp);
        hasProfile = true;
        lastProfileRefresh = Date.now();
        if (updateUrl) {
            try {
                const url = new URL(window.location.href);
                url.searchParams.set('u', cleanUser);
                url.searchParams.delete('user');
                window.history.replaceState(null, '', url.pathname + url.search + url.hash);
            } catch {}
        }
        try { localStorage.setItem('kripton_lab_last_user', cleanUser); } catch {}
        updateProfileUI();
        renderAchievements();
        renderWardrobe();
        checkCapsuleAvailability();
        const updated = userData.lastUpdated > 0 ? new Date(userData.lastUpdated < 1e12 ? userData.lastUpdated * 1000 : userData.lastUpdated) : null;
        const updatedLabel = updated && Number.isFinite(updated.getTime()) ? updated.toLocaleString('ru-RU', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '';
        setSyncStatus('D1 · ' + (cloudData.mode === 'maintenance' ? 'обслуживание · ' : '') + (updatedLabel ? 'Баланс обновлён: ' + updatedLabel : 'Досье загружено'), 'success');
        document.dispatchEvent(new CustomEvent('kripton:profile', {detail:{username:userData.username, level:userData.level}}));
    } catch (error) {
        if (request !== profileRequest) return;
        setSyncStatus(background && hasProfile ? 'Нет связи. Показаны последние загруженные данные.' : error.name === 'AbortError' ? 'База не ответила вовремя. Повторите запрос.' : 'Нет связи с базой. Попробуйте загрузить профиль ещё раз.', background && hasProfile ? 'stale' : 'error');
    } finally {
        clearTimeout(timeout);
        if (request === profileRequest && applyButton) applyButton.removeAttribute('aria-busy');
    }
}

function updateProfileUI() {
    textAt('p-username', userData.username);
    const cosmetics=userData.cosmetics||{},profile=el('profile');
    if(profile){for(const [key,value] of Object.entries({color:'neon',frame:'frame',pass:'pass',badge:'pulse'})){profile.dataset['kr'+key[0].toUpperCase()+key.slice(1)]=cosmetics[key]===value?value:'';}}
    if(el('kr-artifact'))el('kr-artifact').hidden=cosmetics.artifact!=='artifact';
    if (el('username-input') && hasProfile && document.activeElement !== el('username-input')) el('username-input').value = normalizeUser(userData.username);
    const level = userData.level;
    const rankName = RANK_TITLES[level - 1] || 'Стажёр';
    textAt('p-level-tag', 'Уровень ' + level);
    textAt('p-rank-name', 'Ранг: ' + rankName);
    const threshold = XP_THRESHOLDS[level - 1];
    const next = level < 20 ? XP_THRESHOLDS[level] : XP_THRESHOLDS[19];
    const percent = level === 20 ? 100 : Math.max(0, Math.min(100, (userData.xp - threshold) / (next - threshold) * 100));
    textAt('p-xp-text', level === 20 ? userData.xp + ' XP · максимум' : userData.xp + ' / ' + next + ' XP');
    if (el('p-xp-bar')) {
        el('p-xp-bar').style.width = percent + '%';
        el('p-xp-bar').parentElement?.setAttribute('aria-valuenow', String(Math.round(percent)));
    }
    textAt('p-active-title', userData.title ? '«' + userData.title + '»' : 'Не выбрано');
    textAt('p-active-badge', userData.badge || 'Не выбран');
    textAt('stat-days', userData.days);
    textAt('stat-exp', userData.exp);
    textAt('stat-accidents', userData.accidents);
    textAt('stat-iso', userData.isotopes);
    textAt('flask-dna-tag', `Kr-36:LV${level}`);
    const systemStatus = document.querySelector('.system-status');
    if (systemStatus) {
        systemStatus.innerHTML = '<i class="signal-dot"></i>' + (hasProfile ? 'ДОСЬЕ ЗАГРУЖЕНО' : 'ГОСТЕВОЙ РЕЖИМ');
    }
}

function setCategoryFilter(category, button) {
    activeCatFilter = category;
    document.querySelectorAll('.cat-btn').forEach(item => {
        const active = item === button;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
    });
    renderAchievements();
}

function setStatusFilter(status, button) {
    activeStatusFilter = status;
    document.querySelectorAll('.filter-status-btn').forEach(item => {
        const active = item === button;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
    });
    renderAchievements();
}

const achievementPaths = [
    '<path d="M8 3h8m-7 0v7l-5 8a2 2 0 0 0 1.7 3h12.6a2 2 0 0 0 1.7-3l-5-8V3M7 15h10"/><path d="m10 17 1 1m3-6 .01 0"/>',
    '<path d="m13 2-8 12h6l-1 8 9-13h-7l1-7Z"/>',
    '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M6 12h12m-6-5v2m0 6v2"/>',
    '<path d="M7 3 3 7v6a9 9 0 0 0 18 0V7l-4-4-5 4-5-4Z"/><path d="M8 12h.01M16 12h.01m-6 4 2 1 2-1"/>',
    '<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z"/>',
    '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    '<ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/><circle cx="12" cy="12" r="1"/>',
    '<path d="M4 4h16v12H9l-5 4V4Z"/><path d="M8 8h8m-8 4h5"/>',
    '<path d="m4 6 4 4 4-7 4 7 4-4-2 13H6L4 6Z"/>',
    '<path d="M7 2v4m10-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z"/><path d="m9 16 2 2 4-4"/>',
    '<path d="m3 7 9-5 9 5v10l-9 5-9-5V7Z"/><path d="m3 7 9 5 9-5m-9 5v10m-5-15 9 5"/>',
    '<path d="m12 2 8 5v10l-8 5-8-5V7l8-5Z"/><path d="M8 12h8m-4-4v8"/>'
];
function achievementIcon(achievement) {
    const path = achievement.isSecret && !hasProfile ? '<path d="M9 8a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 4h.01"/><circle cx="12" cy="12" r="10"/>' : achievementPaths[(achievement.id - 1) % achievementPaths.length];
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function getAchievementStatus(achievement) {
    return {unlocked:hasProfile&&userData.achievementReady===true&&(userData.achievementCodes||[]).includes(achievement.code),unknown:hasProfile&&userData.achievementReady!==true};
}
function renderAchievements() {
    const container = el('achievements-container');
    if (!container) return;
    const query = (el('search-box')?.value || '').trim().toLowerCase();
    let unlockedCount = 0;
    const fragment = document.createDocumentFragment();
    let visibleCount = 0;
    ACHIEVEMENTS_36.forEach(achievement => {
        const {unlocked, unknown} = getAchievementStatus(achievement);
        if (unlocked) unlockedCount++;
        if (activeCatFilter !== 'ALL' && achievement.group !== activeCatFilter) return;
        if (activeStatusFilter === 'UNLOCKED' && !unlocked) return;
        if (activeStatusFilter === 'LOCKED' && unlocked) return;
        const hidden = achievement.isSecret && !unlocked;
        const name = hidden ? 'Засекреченный протокол' : achievement.name;
        const description = hidden ? 'Особая папка Сектора №36. Условия станут известны после открытия.' : achievement.desc;
        if (query && !`${achievement.code} ${name}`.toLowerCase().includes(query)) return;
        const rarity = achievement.group === 'COMMON' ? 'Общий доступ' : achievement.group === 'SECRET' ? 'Спецпротокол' : 'Особая папка';
        const rarityClass = achievement.group === 'COMMON' ? 'r-общий' : achievement.group === 'SECRET' ? 'r-секретно' : 'r-папка';
        const card = document.createElement('article');
        card.className = `ach-card ${unlocked ? 'unlocked' : 'locked'}${hidden ? ' secret-locked' : ''}${unknown ? ' unknown' : ''}`;
        card.innerHTML = `<div class="ach-top"><span class="ach-code">${achievement.code}</span><span class="rarity-pill ${rarityClass}">${rarity}</span></div><div class="ach-symbol">${achievementIcon(achievement)}</div><h3 class="ach-title">${name}</h3><p class="ach-desc">${description}</p><div class="ach-footer"><span class="ach-reward">${hidden ? '???' : escapeHTML(achievement.reward)}</span><span class="ach-state">${unlocked ? 'Открыто' : unknown ? 'Нет данных' : !achievement.available ? 'На обслуживании' : hidden ? 'Секретно' : 'Заблокировано'}</span></div>`;
        fragment.append(card);
        visibleCount++;
    });
    container.replaceChildren(fragment);
    if (!visibleCount) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.innerHTML = '<span class="eyebrow">АРХИВ / НЕТ СОВПАДЕНИЙ</span><h3>Здесь пока тихо</h3><p>Попробуйте другой запрос или переключите фильтры. Открытые вехи появятся после загрузки профиля.</p>';
        container.append(empty);
    }
    textAt('stat-ach',hasProfile&&userData.achievementReady!==true?'— / 36':`${unlockedCount} / 36`);
    const archive=el('legacy-achievement-list');
    if(archive){
      archive.replaceChildren();
      const old=hasProfile?userData.legacyAchievements||[]:[];
      textAt('legacy-achievement-count',String(old.length));
      for(const id of old){const tag=document.createElement('span');tag.className='legacy-achievement';tag.textContent=id;archive.append(tag);}
      if(!old.length){const p=document.createElement('p');p.textContent=hasProfile?'Архивных записей нет.':'Загрузите досье.';archive.append(p);}
    }
    textAt('achievements-count', String(visibleCount).padStart(2, '0'));
}

function renderWardrobe() {
    const groups = [
        {id:'titles-container', config:TITLES_CONFIG, command:'!титул ', action:'Надеть', label:'Звание'},
        {id:'badges-container', config:BADGES_CONFIG, command:'!значок ', action:'Закрепить', label:'Значок'}
    ];
    groups.forEach(group => {
        const container = el(group.id);
        if (!container) return;
        const fragment = document.createDocumentFragment();
        group.config.forEach(item => {
            const unlocked = hasProfile && (userData.wardrobeOwned||[]).some(x=>x.sku===item.sku);
            const verify = hasProfile && !unlocked && userData.achievementReady!==true;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `cosmetic-card ${unlocked ? 'unlocked' : verify ? 'verify' : 'locked'}`;
            button.disabled = !unlocked && !verify;
            button.innerHTML = `<span class="cosmetic-info"><span class="c-name">${escapeHTML(item.name)}</span><span class="c-source">${escapeHTML(item.desc)}${verify ? ' · Проверь инвентарь' : ''}</span></span><span class="cosmetic-action">${unlocked ? group.action + ' ↗' : verify ? 'Проверить' : 'Закрыто'}</span>`;
            button.setAttribute('aria-label', `${group.label} ${item.name}. ${unlocked || verify ? 'Открыть инвентарь' : 'Заблокировано'}`);
            button.addEventListener('click', () => location.assign('https://kripton-lab-admin.ilya427855.workers.dev/capsule#inventory'));
            fragment.append(button);
        });
        container.replaceChildren(fragment);
    });
}

async function loadLeaderboard() {
    const body = el('hof-tbody');
    if (!body) return;
    body.innerHTML = '<tr><td colspan="5" class="table-message">Получаем данные исследователей…</td></tr>';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(`${PUBLIC_API}leaderboard`, {cache:'no-cache', credentials:'omit', signal:controller.signal});
        if (!response.ok) throw new Error('ranking-unavailable');
        const data = await response.json();
        if (data?.source !== 'd1' || !Array.isArray(data.items)) throw new Error('ranking-source');
        const list = data.items.map(value => ({
            user: String(value?.user || ''),
            xp: safeNumber(value?.lab_xp ?? value?.xp),
            isotopes: safeNumber(value?.lab_isotopes ?? value?.isotopes)
        })).filter(item => /^[a-z0-9_]{3,25}$/.test(item.user) && item.user !== 'kriptonilya36' && item.xp > 0).sort((a,b) => b.xp - a.xp).slice(0,10);
        const fragment = document.createDocumentFragment();
        list.forEach((item, index) => {
            const row = document.createElement('tr');
            const level = calcLevel(item.xp);
            const values = [String(index + 1).padStart(2,'0'), '@' + item.user, `Ур. ${level} · ${RANK_TITLES[level - 1]}`, `${item.xp.toLocaleString('ru-RU')} XP`, `${item.isotopes} Kr`];
            values.forEach((value, column) => {
                const cell = document.createElement('td');
                cell.textContent = value;
                if (column === 0 && index < 3) cell.className = 'hof-rank-' + (index + 1);
                if (column === 3) cell.className = 'xp-cell';
                if (column === 4) cell.className = 'isotope-cell';
                row.append(cell);
            });
            fragment.append(row);
        });
        body.replaceChildren(fragment);
        if (!list.length) body.innerHTML = '<tr><td colspan="5" class="table-message">Рейтинг D1 пока пуст.</td></tr>';
    } catch {
        body.innerHTML = '<tr><td colspan="5" class="table-message">Не удалось получить рейтинг. <button type="button" class="text-button" onclick="loadLeaderboard()">Попробовать снова</button></td></tr>';
    } finally { clearTimeout(timeout); }
}

// Server-issued daily capsule; the nickname is public, redemption requires the linked Twitch identity.
let capsuleSeq=0,capsuleCommand='',capsuleLogin='';
function checkCapsuleAvailability() {
    const button=el('capsule-btn'),fallback=el('capsule-code-btn');if(!button)return;
    const available=hasProfile&&userData.capsulesEnabled===true&&userData.capsuleEligible===true;
    button.disabled=false;button.textContent='Открыть капсулу';
    if(fallback)fallback.disabled=!available;
    textAt('capsule-status-desc','Одна капсула, 12 исходов. 65% риска потери XP. Доступ с 250 XP; войдите через Twitch или используйте резервный код.');
    if(capsuleLogin&&(!hasProfile||normalizeUser(userData.username)!==capsuleLogin))closeCapsuleModal();
}
function openCapsuleTerminal(){window.location.assign('https://kripton-lab-admin.ilya427855.workers.dev/capsule');}
async function openCapsuleModal() {
    if(!hasProfile||!userData.capsulesEnabled||!userData.capsuleEligible)return;
    const login=normalizeUser(userData.username),seq=++capsuleSeq;
    capsuleLogin=login;capsuleCommand='';
    const modal=el('capsule-modal'),button=el('capsule-copy-btn');if(!modal||!button)return;
    button.disabled=true;modal.dataset.state='loading';
    textAt('modal-code-display','ПОДКЛЮЧЕНИЕ…');textAt('modal-cmd-text','Ожидание кода…');
    if(typeof window.showModal==='function')window.showModal('capsule-modal');
    else{modal.hidden=false;modal.style.display='flex';}
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    try{
        const r=await fetch(PUBLIC_API+'capsule',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login}),credentials:'omit',cache:'no-store',signal:controller.signal});
        const data=await r.json();
        if(seq!==capsuleSeq||!hasProfile||normalizeUser(userData.username)!==login)return;
        if(!r.ok||data.version!=='4-capsule'||data.source!=='d1')throw Error('Сервер капсул недоступен');
        if(!data.ok){
            const messages={already_claimed:'Капсула уже получена сегодня',identity_pending:'Требуется привязка Twitch ID',maintenance:'Капсулы на обслуживании',maintenance_or_retry:'Повторите запрос позже',excluded:'Служебный аккаунт'};
            throw Error(messages[data.status]||'Код не выдан');
        }
        if(data.login!==login||!/^KRP-[A-F0-9]{8}$/.test(data.code)||!Number.isSafeInteger(data.expires_at)||data.expires_at<=Date.now()/1000)throw Error('Некорректный ответ');
        capsuleCommand='!код '+data.code+' риск';modal.dataset.state='success';
        textAt('modal-code-display',data.code);textAt('modal-cmd-text',capsuleCommand);button.disabled=false;
    }catch(e){if(seq===capsuleSeq){modal.dataset.state='error';textAt('modal-code-display',e.name==='AbortError'?'Время ожидания истекло':e.message||'Ошибка сервера');textAt('modal-cmd-text','Попробуйте позже');button.disabled=true}}
    finally{clearTimeout(timeout)}
}
function closeCapsuleModal() {
    capsuleSeq++;capsuleCommand='';capsuleLogin='';
    if(typeof window.hideModal==='function')window.hideModal('capsule-modal');
    else if(el('capsule-modal')){el('capsule-modal').hidden=true;el('capsule-modal').style.display='none';}
}
function copyModalCode(){if(capsuleCommand)copyCmd(capsuleCommand);}

async function copyCmd(command) {
    const value = String(command || '').trim();
    if (!value) return;
    let copied = false;
    try {
        if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(value); copied = true; }
    } catch {}
    if (!copied) {
        const field = document.createElement('textarea');
        field.value = value;
        field.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
        field.setAttribute('readonly', '');
        document.body.append(field);
        field.select();
        try { copied = document.execCommand('copy'); } catch {}
        field.remove();
    }
    if (copied) copyToast('Команда скопирована: ' + value);
    else {
        const toast = el('toast-msg');
        if (toast) {
            clearTimeout(toastTimer);
            toast.replaceChildren();
            const label = document.createElement('span');
            label.textContent = 'Скопируйте команду вручную: ';
            const field = document.createElement('input');
            field.type = 'text'; field.value = value; field.readOnly = true;
            field.setAttribute('aria-label','Команда для копирования');
            const close = document.createElement('button');
            close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label','Закрыть уведомление');
            close.addEventListener('click', () => { toast.style.display = 'none'; });
            toast.append(label, field, close);
            toast.style.display = 'block';
            field.focus(); field.select();
        }
    }
}
function copyToast(message) {
    const toast = el('toast-msg');
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.style.display = 'block';
    toastTimer = setTimeout(() => { toast.style.display = 'none'; }, 3400);
}

function switchNav(tabName, button) {
    const names = {catalog:'36 вех комплекса', wardrobe:'Гардероб исследователя', market:'Чёрный рынок', hof:'Зал славы', faq:'Частые вопросы', ideas:'Идеи и предложения', commands:'Пульт команд', map:'Схема лаборатории'};
    if (!names[tabName] || !el('tab-' + tabName)) return;
    window.closeMenu?.();
    document.querySelectorAll('.overview-btn').forEach(item => {
        item.classList.remove('active');
        item.setAttribute('aria-selected', 'false');
    });
    document.querySelectorAll('.nav-btn').forEach(item => {
        const active = item === button || item.dataset.tab === tabName;
        item.classList.toggle('active', active);
        item.setAttribute('aria-selected', String(active));
        if (item.getAttribute('role') === 'tab') item.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('.module-tab').forEach(item => {
        const active = item.id === 'tab-' + tabName;
        item.hidden = !active;
        item.style.display = active ? 'block' : 'none';
    });
    document.querySelectorAll('.module-select').forEach(item => {
        const active = item.dataset.select === tabName;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
    });
    const heading = el('module-heading');
    if (heading) {
        const count = heading.querySelector('.heading-count');
        heading.replaceChildren(document.createTextNode(names[tabName]));
        if (count) { count.hidden = tabName !== 'catalog'; heading.append(count); }
    }
    if (tabName === 'hof') loadLeaderboard();
    if (tabName === 'wardrobe') renderWardrobe();
    if (tabName === 'commands') window.renderCommandConsole?.();
    if (tabName === 'map') window.renderLaboratoryMap?.();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el('modules')?.scrollIntoView({behavior:reduced ? 'instant' : 'smooth', block:'start'});
}
function applyUser() {
    const value = el('username-input')?.value.trim();
    if (!value) { setSyncStatus('Введите свой ник на Twitch.', 'empty'); return; }
    return loadUserData(value, true);
}

function initializeKripton() {
    updateProfileUI();
    renderAchievements();
    renderWardrobe();
    checkCapsuleAvailability();
    let username = '';
    try {
        const parameters = new URLSearchParams(window.location.search);
        username = parameters.get('u') || parameters.get('user') || '';
    } catch {}
    if (!username) { try { username = localStorage.getItem('kripton_lab_last_user') || ''; } catch {} }
    if (username) {
        if (el('username-input')) el('username-input').value = username;
        loadUserData(username, false);
    }
    const canvas = el('flaskCanvas');
    if (canvas && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        const context = canvas.getContext('2d');
        if (context) {
            let angle = 0;
            function animateFlask() {
                if (!canvas.isConnected) return;
                angle += .035;
                const width = canvas.width, height = canvas.height;
                context.clearRect(0,0,width,height);
                context.fillStyle = 'rgba(130,221,216,.15)';
                context.beginPath(); context.moveTo(0,height); context.lineTo(0,height * .4);
                for (let x=0;x<=width;x+=3) context.lineTo(x,height*.4+Math.sin(angle+x*.1)*3);
                context.lineTo(width,height); context.fill();
                context.fillStyle = userData.level >= 15 ? '#ba9cf5' : '#83dcd7';
                context.beginPath(); context.arc(width/2,height*.58,6+Math.sin(angle)*1.8,0,Math.PI*2); context.fill();
                requestAnimationFrame(animateFlask);
            }
            requestAnimationFrame(animateFlask);
        }
    }
}
window.kripton = Object.freeze({
    get userData() { return {...userData}; },
    get hasProfile() { return hasProfile; },
    get achievementsCount() { return ACHIEVEMENTS_36.length; },
    get achievements() {
        return ACHIEVEMENTS_36.map(achievement => {
            const {unlocked, unknown} = getAchievementStatus(achievement);
            const secret = Boolean(achievement.isSecret && !unlocked);
            return {
                id:achievement.id, code:achievement.code, group:achievement.group,
                name:secret ? 'Засекреченный протокол' : achievement.name,
                description:secret ? 'Условие скрыто. Особый протокол станет известен после открытия вехи.' : achievement.desc,
                reward:secret ? '???' : achievement.reward,
                unlocked, secret, unknown
            };
        });
    }
});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeKripton, {once:true});
else initializeKripton();

let profileRefreshTimer;
function refreshProfileWhenVisible() {
    if (document.visibilityState === 'hidden' || !hasProfile || Date.now() - lastProfileRefresh < 40000) return;
    lastProfileRefresh = Date.now();
    loadUserData(userData.username, false, true);
}
function startProfileRefresh() {
    if (profileRefreshTimer) clearInterval(profileRefreshTimer);
    profileRefreshTimer = setInterval(refreshProfileWhenVisible, 45000);
}
startProfileRefresh();
document.addEventListener('visibilitychange', refreshProfileWhenVisible);
window.addEventListener?.('pagehide', () => clearInterval(profileRefreshTimer));
window.addEventListener?.('pageshow', startProfileRefresh);
