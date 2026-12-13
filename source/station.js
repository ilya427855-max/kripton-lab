import { mount } from './companion.js';
import { weather, prefs, play, save } from './climate.js';
const origin = 'https://kripton-lab-admin.ilya427855.workers.dev';
const $ = (id) => document.getElementById(id);
document.addEventListener('sector:wear', (e) => submit('wear', e.detail));
const cat = mount($('cat'), play);
let token = '',
  popup,
  c,
  status,
  me,
  busy = false,
  offset = 0,
  from = 0,
  lastAction,
  connected = false;
const errors = {
  BALANCE: 'Недостаточно средств',
  COOLDOWN: 'Лимит исчерпан или ещё идёт перезарядка',
  NO_SAMPLE: 'Чтобы получить образец, прояви активность в чате',
  AUTH: 'Войди через Twitch повторно',
  OPT_IN: 'Разреши случайные действия в настройках профиля',
  READ_ONLY: 'Доступен только просмотр',
  OFFLINE: 'Эффекты эфира сейчас недоступны',
  CONTRIBUTED: 'Вклад уже учтён',
  ANSWER: 'Проверь ответ',
  LIMIT: 'Слишком много запросов. Подожди минуту',
  INACTIVE: 'Событие завершено',
  UNLINKED: 'Профиль ожидает привязки владельцем',
  DISABLED: 'Функция отключена владельцем',
  MATERIALS: 'Не хватает материалов',
};
function el(parent, tag, text, cls = '') {
  const a = document.createElement(tag);
  a.className = cls;
  if (text !== undefined) a.textContent = text;
  parent.append(a);
  return a;
}
const p = (a, text) => el(a, 'p', text);
function btn(a, text, fn, off = false, cls = '') {
  const b = el(a, 'button', text, cls);
  b.disabled = off;
  b.onclick = fn;
  return b;
}
function reset(id, title) {
  const a = $(id);
  a.replaceChildren();
  if (title) el(a, 'h3', title);
  return a;
}
async function api(path, b) {
  const r = await fetch(origin + '/v7/' + path, {
    method: b ? 'POST' : 'GET',
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(b ? { 'Content-Type': 'application/json' } : {}),
    },
    body: b ? JSON.stringify(b) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const x = await r.json();
  if (!r.ok)
    throw Object.assign(Error(errors[x.error] || 'Не удалось выполнить запрос. Попробуй позже.'), {
      status: r.status,
    });
  return x;
}
function login() {
  popup = window.open(origin + '/auth/login?viewer=1', 'kr36OAuth', 'width=520,height=730');
  if (!popup) copyToast('Разреши всплывающее окно Twitch для входа.');
}
window.addEventListener('message', (e) => {
  if (popup && e.origin === origin && e.source === popup && typeof e.data?.kr36 === 'string') {
    token = e.data.kr36;
    popup = null;
    refresh();
  }
});
$('oauth').onclick = async () => {
  if (!token) return login();
  try {
    await api('logout', {});
  } finally {
    token = '';
    location.reload();
  }
};
$('refresh7').onclick = () => refresh();
$('capsule-btn').onclick = () => go('capsule');
function notice(message) {
  $('notice7').textContent = message;
}
async function submit(kind, arg = null, retry = false) {
  if (!token) return login();
  if (busy || !connected) return;
  busy = true;
  $('sector').setAttribute('aria-busy', 'true');
  notice('Проверка операции…');
  if (lastAction && !retry) {
    notice('Сначала проверь результат предыдущей операции.');
    btn($('notice7'), 'Проверить операцию', () => submit(lastAction.kind, lastAction.arg, true));
    busy = false;
    $('sector').removeAttribute('aria-busy');
    return;
  }
  const b = retry ? lastAction : { kind, arg, id: crypto.randomUUID() };
  lastAction = b;
  try {
    sessionStorage.setItem('kr36-pending', JSON.stringify({ user: me.login, b }));
  } catch {}
  try {
    const r = await api('action', b);
    lastAction = null;
    try {
      sessionStorage.removeItem('kr36-pending');
    } catch {}
    if (kind === 'capsule') {
      $('capsule-section').classList.add('confirmed');
      setTimeout(() => $('capsule-section').classList.remove('confirmed'), 800);
    }
    cat.send(
      {
        sample: 'experiment',
        craft: 'experiment',
        pet: 'pet',
        experiment: 'experiment',
        capsule: 'follow',
      }[kind] || 'chat',
    );
    const msg = receipt(r);

    offset = from = 0;
    await refresh(msg);
  } catch (e) {
    if (e.status && e.status < 500) {
      lastAction = null;
      try {
        sessionStorage.removeItem('kr36-pending');
      } catch {}
    }
    const msg = lastAction
      ? 'Результат не подтверждён. Проверь журнал или повтори тот же запрос.'
      : e.message;
    notice(msg);

    if (lastAction) btn($('notice7'), 'Повторить запрос', () => submit(kind, arg, true));
  } finally {
    busy = false;
    $('sector').removeAttribute('aria-busy');
  }
}
function receipt(r) {
  const name = {
    wear: 'Гардероб',
    opening: 'Перенос остатка',
    chat: 'Чат',
    pet: 'Забота',
    sample: 'Образец',
    craft: 'Синтез',
    recycle: 'Переработка',
    settings: 'Настройки',
    contribute: 'Событие',
    refund: 'Возврат',
    buy: 'Заказ',
    adjust: 'Корректировка',
    experiment: 'Эксперимент',
    capsule: 'Капсула',
  }[r.kind];
  return [
    name,
    r.label,
    r.cost ? 'Списано ' + r.cost + ' XP · выплата ' + r.payout + ' XP' : '',
    r.net != null ? (r.net > 0 ? '+' : '') + r.net + ' XP' : '',
    r.dk ? r.dk + ' Kr-36' : '',
    {
      queued: 'В очереди',
      cancelled: 'Отменён',
      started: 'Запущен',
      delivered: 'Показан',
      owner_confirmed: 'Показ подтверждён владельцем',
      refunded: 'Возврат',
      uncertain: 'Уточняется',
      leased: 'Ожидает показа',
    }[r.status],
    'Остаток ' + (r.xp ?? 0) + ' XP',
  ]
    .filter(Boolean)
    .join(' · ');
}
async function history() {
  const h = reset('history'),
    filter = el(h, 'input');
  filter.type = 'date';
  filter.setAttribute('aria-label', 'Операции с даты');
  if (from) filter.value = new Date(from * 1000).toISOString().slice(0, 10);
  filter.onchange = () => {
    from = Date.parse(filter.value) / 1000 || 0;
    offset = 0;
    history().catch(() => notice('Журнал недоступен'));
  };
  const data = await api('history?offset=' + offset + '&from=' + from);
  for (const r of data.items) {
    if (r.id && r.id.endsWith(':' + lastAction?.id)) {
      lastAction = null;
      try {
        sessionStorage.removeItem('kr36-pending');
      } catch {}
    }
    p(
      h,
      new Date(r.at * 1000).toLocaleString('ru-RU', { timeZone: c.timezone }) + ' · ' + receipt(r),
    );
  }
  if (!data.items.length) p(h, 'За этот период записей нет.');
  for (const delta of [-20, 20])
    btn(
      h,
      delta > 0 ? 'Дальше' : 'Назад',
      () => {
        offset += delta;
        history().catch(() => notice('Журнал недоступен'));
      },
      delta < 0 ? !offset : data.items.length < 20,
    );
  el(h, 'h4', 'Последние 30 смен');
  for (const a of me.recent)
    p(
      h,
      a.day +
        ' · ' +
        a.season +
        ' · ' +
        JSON.parse(a.body)
          .map((i) => c.quests[i])
          .join(', '),
    );
}
function eventCard(a, disabled) {
  const e = status.event;
  if (!e) p(a, 'Активных событий пока нет.');
  else {
    p(
      a,
      e.name +
        ' · ' +
        {
          scheduled: 'Запланировано',
          completed: 'Завершено',
          cancelled: 'Отменено',
          paused: 'Пауза',
          active: 'Идёт сбор',
        }[e.state],
    );
    if (e.votes?.length) p(a, e.votes.map((v) => v.choice + ' · ' + v.n).join(' / '));
    if (e.state === 'scheduled')
      p(a, new Date(e.start * 1000).toLocaleString('ru-RU', { timeZone: c.timezone }));
    if (e.goal) {
      const bar = el(a, 'progress');
      bar.max = e.goal;
      bar.value = e.score;
      p(a, e.score + ' / ' + e.goal + ' · +' + e.reward + ' XP за участие, до 100 за сутки');
    }
    if (e.state === 'active') {
      let choice;
      if ([1, 4].includes(e.kind)) {
        p(
          a,
          e.kind === 1
            ? 'Сигнал 6 × 6. Введи число.'
            : 'Образец в центре реактора. Четыре буквы, первая Я.',
        );
        choice = el(a, 'input');
        choice.setAttribute('aria-label', 'Ответ');
      }
      for (const side of e.kind === 2 ? ['север', 'юг'] : [''])
        btn(
          a,
          side ||
            [
              'Стабилизировать',
              'Ответить',
              '',
              'Снять нагрузку',
              'Найти',
              'Утеплить сектор',
              'Успокоить кота',
              'Разблокировать',
            ][e.kind],
          () =>
            submit('contribute', {
              id: e.id,
              choice: side || choice?.value.trim().toLowerCase() || '',
            }),
          disabled || !c.flags.events,
        );
    }
  }
}
function odds(a, w, k, action) {
  const g = c[k],
    box = el(a, 'article');
  el(box, 'h3', k === 'capsule' ? 'Капсула' : 'Эксперимент');
  p(
    box,
    g.cost_xp +
      ' XP · баланс от ' +
      g.min_balance_xp +
      ' XP · осталось ' +
      (g.daily_cap - (w?.day[k] || 0)) +
      '/' +
      g.daily_cap +
      ' · интервал ' +
      g.cooldown_seconds / 60 +
      ' мин',
  );
  p(
    box,
    'Максимальная потеря · ' +
      Math.max(0, ...g.outcomes.map((o) => g.cost_xp - o.payout_xp)) +
      ' XP. Участие добровольное.',
  );
  const table = el(box, 'table');
  for (const row of [
    ['Исход', 'Шанс', 'XP', 'Итог'],
    ...g.outcomes.map((o) => [
      o.name,
      o.weight_bps / 100 + '%',
      o.payout_xp,
      o.payout_xp - g.cost_xp,
    ]),
  ]) {
    const tr = el(table, 'tr');
    for (const x of row) el(tr, 'td', x);
  }
  const wait = Math.ceil(((w?.[k] || 0) - status.time) / 60);
  const reason = !c.flags[k]
    ? 'Отключено владельцем'
    : !w?.settings.risk
      ? 'Участие доступно по желанию в настройках'
      : w.xp < g.min_balance_xp
        ? errors.BALANCE
        : w.day[k] >= g.daily_cap
          ? 'Лимит на сегодня исчерпан'
          : wait > 0
            ? 'Осталось ' + wait + ' мин'
            : '';
  if (reason) p(box, reason);
  if (w && !w.settings.risk) link(box, 'settings', 'Настроить участие');
  action(box, k, 'Потратить ' + g.cost_xp + ' XP', null, !!reason);
}
function shop(a, w, action) {
  for (const x of c.effects) {
    const card = el(a, 'article');
    el(card, 'h3', x.name);
    p(card, x.duration_seconds + ' с · перерыв ' + x.global_cooldown_seconds + ' с');
    const next =
      (status.cooldowns.find((y) => y.kind === x.id)?.at || 0) + x.global_cooldown_seconds;
    const reason =
      !c.shopOnline || !x.enabled || !c.flags.shop || !c.flags.overlay
        ? 'Отключено'
        : !status.effectsAvailable
          ? errors.OFFLINE
          : next > status.time
            ? 'Перерыв ' + (next - status.time) + ' с'
            : w?.kr < x.price_kr36
              ? errors.BALANCE
              : '';
    if (reason) p(card, reason);
    action(card, 'buy', 'Заказать · ' + x.price_kr36 + ' Kr-36', x.id, !!reason);
  }
}
function privacy(a, w, action) {
  const fields = {};
  for (const [key, label] of Object.entries({
    public: 'Участвовать в рейтинге',
    level: 'Показывать уровень и звание',
    balance: 'Показывать баланс',
    stats: 'Показывать задания и доверие кота',
    collection: 'Показывать коллекцию',
    achievements: 'Показывать достижения',
    hud: 'Также показывать разрешённые карточки в эфире',
    risk: 'Разрешить капсулу и эксперимент за бесплатный XP',
  })) {
    const l = el(a, 'label'),
      input = (fields[key] = el(l, 'input'));
    input.type = 'checkbox';
    input.checked = w.settings[key];
    l.append(label);
  }
  const select = el(a, 'select');
  select.setAttribute('aria-label', 'Специализация');
  for (const name of c.specialties)
    el(select, 'option', name).selected = w.settings.specialty === name;
  btn(
    a,
    'Сохранить',
    () =>
      submit('settings', {
        specialty: select.value,
        ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.checked])),
      }),
    !connected || !!c.frozen,
  );
  for (const slot of ['title', 'badge'])
    if (w[slot]) action(a, 'wear', 'Снять ' + w[slot], { slot, value: '' });
}

const go = (x) => {
    location.hash = x;
  },
  link = (a, k, v) => {
    const node = el(a, 'a', v);
    node.href = '#' + k;
    return node;
  },
  date = (t) =>
    t
      ? new Date(t * 1000).toLocaleDateString('ru-RU', { timeZone: c.timezone })
      : 'Дата не записана';
const tabs = {
  profile: 'Обзор',
  achievements: 'Достижения',
  collection: 'Коллекция',
  quests: 'Задания',
  history: 'История',
};
const routes = {
  ...tabs,top:'Топ',inbox:'Уведомления',dress:'Оформить профиль',
  home: 'Главная',
  lab: 'Лаборатория',
  capsule: 'Капсула',
  experiment: 'Эксперимент',
  cat: 'Кот',
  craft: 'Синтез',
  shop: 'Магазин',
  events: 'События',
  help: 'Справка',
  settings: 'Настройки',
  viewer: 'Карточка зрителя',
};
const aliases = {
  settings7: 'settings',
  'capsule-section': 'capsule',
  catalog: 'achievements',
  market: 'shop',
  shop7: 'shop',
  commands: 'help',
  faq: 'help',
  hof: 'events',
  log: 'history',
  companion: 'cat',
  inventory: 'collection',
  daily: 'quests',
  account: 'profile',
  sector: 'lab',
  odds: 'lab',
  wardrobe:'dress',
  live: 'events',
  community: 'help',
};
const query = new URLSearchParams(location.search).get('u');
function route() {
  const k = location.hash.slice(1).split('/')[0] || (query ? 'viewer' : 'home');
  return Object.hasOwn(routes, k) ? k : Object.hasOwn(aliases, k) ? aliases[k] : 'home';
}
function copyToast(msg) {
  notice(msg);
}
function group(a, title) {
  const box = el(a, 'article');
  if (title) el(box, 'h3', title);
  return box;
}
function meter(a, v, total) {
  const bar = el(a, 'progress');
  bar.max = total;
  bar.value = v;
  bar.setAttribute('aria-label', v + ' из ' + total);
}
function switcher(a, values) {
  const box = el(a, 'div', undefined, 'options');
  for (const [k, v] of Object.entries(values))
    if (link(box, k, v) && route() === k) box.lastElementChild.setAttribute('aria-current', 'page');
}
function select(a, name, values) {
  const box = el(a, 'select');
  box.setAttribute('aria-label', name);
  for (const x of values) el(box, 'option', x);
  return box;
}
function library(a, w, action, collection) {
  const owned = Object.values(w.inventory).filter((v) => v > 0),
    legacy = [...new Set(w.legacy || [])];
  const awards = [
    ...c.badges,
    ...legacy
      .filter((name) => !c.badges.some((x) => x.name === name))
      .map((name) => ({ key: 'archive', name, n: 1 })),
  ];
  const records = collection ? c.catalog : awards;
  const title = collection ? 'Собрано ' : 'Получено ';
  const count = collection
    ? owned.length
    : awards.filter((x) => w.grants.includes(x.name) || legacy.includes(x.name)).length;
  el(
    a,
    'h3',
    title +
      count +
      ' из ' +
      records.length +
      (collection
        ? ' · Экземпляров ' + owned.reduce((a, b) => a + b, 0) + ' · Материалы ' + w.materials
        : ''),
  );
  const values = { ...w, seasons: w.seasons.length, items: owned.length };
  const controls = el(a, 'div', undefined, 'filters'),
    search = el(controls, 'input');
  search.type = 'search';
  search.placeholder = 'Найти по названию';
  search.setAttribute('aria-label', 'Поиск');
  const category = (x) =>
    collection ? x.set : x.key === 'archive' ? 'Архив' : x.name.split(' · ')[0];
  const filter = select(controls, 'Статус', ['Все', 'Полученные', 'В процессе']),
    section = select(controls, 'Категория', ['Все категории', ...new Set(records.map(category))]),
    sort = select(controls, 'Порядок', ['По порядку', 'По названию', 'Сначала полученные']);
  const grid = el(a, 'div', undefined, 'shelf');
  function draw() {
    grid.replaceChildren();
    const list = records.map((x, i) => ({
      x,
      i,
      n: collection
        ? w.inventory[i] || 0
        : Number(w.grants.includes(x.name) || legacy.includes(x.name)),
    }));
    if (sort.selectedIndex === 1) list.sort((a, b) => a.x.name.localeCompare(b.x.name, 'ru'));
    if (sort.selectedIndex === 2) list.sort((a, b) => b.n - a.n);
    for (const { x, i, n } of list) {
      const secret = collection && !n && x.origin === 'Секретный сектор',
        name = secret ? 'Неизвестный образец' : x.name;
      if (
        !name.toLowerCase().includes(search.value.toLowerCase()) ||
        (section.selectedIndex && category(x) !== section.value) ||
        (filter.selectedIndex === 1 && !n) ||
        (filter.selectedIndex === 2 && n)
      )
        continue;
      const card = group(grid);
      card.className = n ? 'owned' : '';
      el(
        card,
        'b',
        collection
          ? secret
            ? '?'
            : x.icon
          : {
              days: '☀',
              level: '⬡',
              trust: '♥',
              items: '◈',
              events: '✧',
              seasons: '❄',
              pets: '🐾',
              archive: '◇',
            }[x.key] +
              ' ' +
              (x.key === 'archive' ? '' : x.n),
      );
      el(card, 'h4', name + (collection ? ' × ' + n : ''));
      if (collection) {
        if (!secret) {
          el(
            card,
            'small',
            {
              common: 'Обычный',
              uncommon: 'Необычный',
              rare: 'Редкий',
              epic: 'Эпический',
              legendary: 'Легендарный',
              anomalous: 'Аномальный',
            }[x.rarity] +
              ' · ' +
              x.origin,
          );
          p(card, x.description);
        }
        if (n) p(card, date(w.received?.[i]));
        const recipe = c.recipes.find((r) => r.item === i);
        if (recipe)
          action(
            card,
            'craft',
            'Синтез · материалов ' + recipe.materials,
            i,
            w.materials < recipe.materials,
          );
        if (n > 1) action(card, 'recycle', '1 копия → 1 материал', i);
      } else {
        const series = c.badges.filter((y) => y.key === x.key);
        const goal = {
          days: 'Активных дней',
          trust: 'Доверие кота',
          items: 'Разных предметов',
          events: 'Участий в событиях',
          level: 'Достигнутый уровень',
          seasons: 'Сезонов',
          pets: 'Поглаживаний',
        }[x.key];
        if (goal) {
          const progress = n ? x.n : Math.min(x.n, values[x.key] || 0);
          p(card, goal + ' · ' + progress + ' / ' + x.n);
          meter(card, progress, x.n);
          el(
            card,
            'small',
            'Ступень ' +
              (series.indexOf(x) + 1) +
              ' из ' +
              series.length +
              ' · ' +
              (x.n === series.at(-1).n
                ? 'Высшая'
                : x.n >= series[Math.floor(series.length * 0.7)].n
                  ? 'Редкая'
                  : 'Обычная'),
          );
        } else p(card, 'Ранее открытое достижение');
        p(card, n ? 'Получено · ' + date(me.dates.find((y) => y.name === name)?.at) : 'В процессе');
      }
    }
    if (!grid.childElementCount) p(grid, 'По этим условиям ничего не найдено.');
  }
  search.oninput = filter.onchange = section.onchange = sort.onchange = draw;
  draw();
}
function tasks(a, w) {
  p(
    a,
    'Награды приходят автоматически. Смена завершается в полночь, неделя — в понедельник. Часовой пояс ' +
      (c.timezone === 'UTC' ? 'UTC' : 'Москвы') +
      '.',
  );
  const box = el(a, 'div', undefined, 'shelf');
  c.quests.forEach((q, i) => {
    const done = (i < 4 ? w.day : w.week).quests.includes(i),
      need = [1, 1, 1, 1, 3, 3, 2, 1][i],
      progress = done
        ? need
        : i < 4
          ? 0
          : Math.min(need, w.week[['chat', 'pet', 'event', 'craft'][i - 4]] || 0);
    const card = group(box, q);
    el(card, 'small', (i < 4 ? 'Сегодня' : 'На неделе') + ' · ' + progress + ' / ' + need);
    meter(card, progress, need);
    p(card, (i < 4 ? '+' + [5, 5, 10, 5][i] + ' XP · 1 материал' : '3 материала') + ' · предмет');
    el(card, 'b', done ? 'Выполнено · получено' : c.flags.quest ? 'Доступно' : 'Пауза');
  });
  link(a, 'history', 'Архив смен');
}
function tour(first = false) {
  const d = $('tour'),
    dest = route(),
    steps = [
      [
        'atom',
        'Добро пожаловать в Сектор №36',
        'Ты исследователь. Твой профиль связан с Twitch. Поддержка стрима не даёт игровых преимуществ.',
      ],
      [
        'bolt',
        'Набирай опыт',
        'Общайся на эфире и выполняй задания. XP — бесплатные игровые очки. Траты не снижают уровень.',
      ],
      [
        'flask',
        'Знакомься с лабораторией',
        'Погладь кота и изучи образец. Капсула и эксперимент необязательны. В них можно потерять XP.',
      ],
      [
        'user',
        'Решай, что увидят другие',
        'Задания и история ждут в профиле. В настройках выбери, что показывать в чате и на стриме.',
      ],
    ];
  async function finish(result) {
    if (first) {
      try {
        await api('onboarding', { result });
        me.onboarding = false;
      } catch {
        d.replaceChildren();
        p(d, 'Не удалось сохранить выбор.');
        btn(d, 'Повторить', () => finish(result));
        btn(d, 'Закрыть', () => d.close());
        return;
      }
    }
    d.close();
    if (first) {
      go('home');
      if (dest !== 'home') {
        notice('');
        link($('notice7'), dest, 'Продолжить · ' + routes[dest]);
      }
    }
  }
  function draw(i) {
    const [icon, title, desc] = steps[i];
    d.replaceChildren();
    const art = el(d, 'div', undefined, 'insignia');
    art.append(document.querySelector('use[href="#i-' + icon + '"]').parentElement.cloneNode(true));
    el(d, 'small', 'Шаг ' + (i + 1) + ' из 4');
    el(d, 'h2', title);
    p(d, desc);
    btn(
      d,
      i === 3 ? 'Начать' : 'Далее',
      () => (i === 3 ? finish('completed') : draw(i + 1)),
      false,
      'primary',
    );
    btn(d, 'Пропустить', () => finish('skipped'));
    d.querySelector('button').focus();
  }
  d.oncancel = (e) => {
    e.preventDefault();
    finish('skipped');
  };
  draw(0);
  if (!d.open) d.showModal();
}
function help(a) {
  const info = group(a, 'Команды Twitch');
  for (const [k, v] of Object.entries({
    сайт: 'Ссылка на лабораторию',
    профиль: 'Уровень и звание',
    баланс: 'Запас XP и Kr-36',
    эксперимент: 'Случайный исход за XP после согласия',
    кот: 'Позвать кота',
    топ: 'Рейтинг',
    помощь: 'Ссылка на справку',
  })) {
    const row = el(info, 'p');
    btn(row, '!' + k, async () => {
      try {
        await navigator.clipboard.writeText('!' + k);
        notice('Команда скопирована');
      } catch {
        notice('Скопируй !' + k);
      }
    });
    row.append(v);
  }
  for (const [title, desc] of [
    [
      'Как получить XP и Kr-36?',
      'Участвуй в разговоре. За сообщение можно получить 5 XP раз в 10 минут, до 60 в день. За каждый третий активный день добавляется Kr-36. Спам и команды не учитываются.',
    ],
    [
      'Как растёт уровень?',
      'За активность растёт общий опыт. Потраченные очки не уменьшают уровень. Ставок деньгами нет.',
    ],
    [
      'Что делает кот?',
      'Поглаживания повышают доверие. Изучай образцы за активность в чате. Само движение кота ничего не начисляет.',
    ],
    [
      'Когда появляются события?',
      'Во время события каждый может один раз помочь сектору. Ищи цель во вкладке «События».',
    ],
    [
      'Какие правила?',
      'Используй свой профиль Twitch. Не автоматизируй действия. Шансы и возможные потери указаны в лаборатории до подтверждения.',
    ],
    [
      'Что делать, если пропала связь?',
      'Обнови данные и сверь историю. При неопределённом результате повтори тот же запрос. Для восстановления доступа войди через Twitch.',
    ],
  ]) {
    const item = el(a, 'details');
    el(item, 'summary', title);
    p(item, desc);
  }
  btn(a, 'Как это работает', () => tour());
}

let turn = 0,
  seenTour = false;
function render() {
  $('nest').append($('pet'));
  const k = route(),
    a = reset('page'),
    w = me?.profile,
    key = ++turn,
    lab = ['lab', 'capsule', 'experiment', 'cat', 'craft'].includes(k);
  const disabled = !connected || !c.enabled || !!(token && (!w || w.banned));
  function action(box, kind, label, arg = null, off = false) {
    btn(
      box,
      token ? label : 'Войти · ' + label,
      () => {
        if (!token) return login();
        if (
          ['capsule', 'experiment', 'recycle', 'craft', 'buy'].includes(kind) &&
          !confirm(
            (kind === 'craft' || kind === 'recycle'
              ? c.catalog[arg].name + ' · '
              : kind === 'buy'
                ? c.effects.find((x) => x.id === arg)?.name + ' · '
                : '') +
              label +
              '?',
          )
        )
          return;
        submit(kind, arg);
      },
      disabled || !!(token && off),
      'primary',
    );
  }
  $('home').hidden = k !== 'home';
  a.hidden = k === 'home';
  $('pet').hidden = k !== 'home' && k !== 'cat';
  for (const item of document.querySelectorAll('.mast nav a')) {
    if (item.hash === '#' + (lab ? 'lab' : Object.hasOwn(tabs, k) ? 'profile' : k))
      item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  $('oauth').textContent = me ? 'Выйти' : 'Войти через Twitch';
  $('air').textContent =
    connected && status.twitch?.verified
      ? status.twitch.live
        ? '● В эфире'
        : 'Эфир завершён'
      : 'Статус недоступен';
  $('balance').textContent = w ? w.xp + ' XP · ' + w.kr + ' Kr-36' : '';
  $('cta').textContent = w ? 'Мой профиль' : 'В лабораторию';
  $('cta').onclick = () => go(w ? 'profile' : 'lab');
  const catbox = reset('companion', 'Кот KR-36');
  $('capsule-section').hidden = !c.flags.capsule;
  $('capsule-status-desc').textContent = 'Цена и шансы перед открытием';
  $('capsule-btn').textContent = 'К капсуле';
  $('capsule-btn').disabled = !connected;
  if (k === 'home') {
    const fast = reset('fast', 'Эксперимент');
    if (!c.flags.experiment) fast.replaceChildren();
    else {
      p(fast, 'Изучи реакцию образца в колбе.');
      link(fast, 'experiment', 'Посмотреть условия →');
    }
    if (status.event?.state === 'active') link(fast, 'events', status.event.name + ' →');
    if (!fast.childElementCount) link(fast, 'events', 'События и рейтинг');
    link(catbox, 'cat', 'Позвать кота →');
    return;
  }
  el(a, 'h2', Object.hasOwn(tabs, k) ? 'Мой профиль' : routes[k]);
  if (k === 'help') return help(a);
  if (k === 'viewer') {
    const v = p(a, 'Проверяем доступ…');
    if (!/^[a-z0-9_]{3,25}$/i.test(query || '')) v.textContent = 'Карточка недоступна';
    else
      fetch(origin + '/public/v4/profile?login=' + encodeURIComponent(query.toLowerCase()), {
        cache: 'no-store',
      })
        .then((r) => r.json())
        .then(
          (x) =>
            (v.textContent = x?.user
              ? '@' + x.user + ' · Уровень ' + x.level
              : 'Карточка недоступна'),
        )
        .catch(() => (v.textContent = 'Попробуй позже'));
    link(a, 'profile', 'Мой профиль');
    return;
  }
  if (lab) {
    switcher(a, { capsule: 'Капсула', experiment: 'Эксперимент', cat: 'Кот', craft: 'Синтез' });
    if (k === 'lab') {
      const box = el(a, 'div', undefined, 'shelf');
      for (const [key, name, tag] of [
        ['capsule', 'Капсула', 'Открыть капсулу дня'],
        ['experiment', 'Эксперимент', 'Исследовать образец'],
        ['cat', 'Кот', 'Погладить и изучить образцы'],
        ['craft', 'Синтез', 'Собрать предмет из материалов'],
      ]) {
        const b = group(box, name);
        link(b, key, tag + ' →');
      }
      return;
    }
    if (k === 'experiment' || k === 'capsule') return odds(a, w, k, action);
    if (k === 'cat') {
      a.append($('pet'));
      p(
        catbox,
        w
          ? 'Доверие ' + w.trust + ' / 100 · Образцов ' + ((w.day.windows || 0) - w.day.sample)
          : 'Новый образец за активность в чате раз в 20 минут.',
      );
      action(
        catbox,
        'pet',
        'Погладить',
        null,
        !c.flags.pet || w?.day.pet >= 3 || w?.nextPet > status.time,
      );
      action(
        catbox,
        'sample',
        'Изучить',
        null,
        !c.flags.sample || !(w?.day.windows > w?.day.sample),
      );
      return;
    }
  }
  if (k === 'events') {
    el(a, 'h3', c.season);
    eventCard(group(a, 'Общее событие'), disabled);
    const top = group(a, 'Рейтинг по репутации');
    api('top')
      .then((x) => {
        if (!x.items.length) p(top, 'Пока никто не участвует');
        x.items.forEach((u, i) => p(top, i + 1 + '. @' + u.user + ' · ' + u.rep));
      })
      .catch(() => p(top, 'Рейтинг недоступен'));
    const archive = group(a, 'Завершённые события');
    if (!status.completed.length) p(archive, 'Пока нет завершённых событий.');
    for (const e of status.completed) p(archive, e.name + ' · ' + e.score + ' / ' + e.goal);
    return;
  }
  if (k === 'shop') {
    p(
      a,
      'Эффекты покупаются только за игровые Kr-36. На экране может идти один эффект. Если показ не начался, стоимость вернётся автоматически. При потере связи статус уточняется.',
    );
    shop(el(a, 'div', undefined, 'shelf'), w, action);
    link(a, 'history', 'История заказов');
    return;
  }
  if (k === 'settings') {
    const b = group(a, 'На этом устройстве');
    for (const [field, label] of [
      ['motion', 'Движение и анимация'],
      ['sound', 'Звуки лаборатории'],
    ]) {
      const l = el(b, 'label'),
        i = el(l, 'input');
      i.type = 'checkbox';
      i.checked = prefs[field];
      i.onchange = () => {
        prefs[field] = i.checked;
        save();
      };
      l.append(label);
    }
    const season = select(b, 'Оформление', ['По сезону', 'Зимнее', 'Обычное']);
    const values = ['auto', 'winter', 'standard'];
    season.selectedIndex = values.indexOf(prefs.theme);
    season.onchange = () => {
      prefs.theme = values[season.selectedIndex];
      save();
    };
    btn(b, 'Как это работает', () => tour());
    if (w) {
      const q = group(a, 'Приватность и участие');
      p(
        q,
        'Отметь сведения, которыми хочешь делиться по команде в чате. Уровень также виден по ссылке. В рейтинге видны ник и репутация. Выбор сохранится на всех устройствах.',
      );
      privacy(q, w, action);
      for (const [slot, items] of Object.entries({
        title: [
          'Стажёр',
          'Лаборант',
          w.days >= 10 && 'Следопыт бункера',
          w.experiments >= 25 && 'Укротитель Плазмы',
          w.level >= 20 && 'Создатель Вселенной',
          w.level >= 20 && 'Верховный Архитектор Сингулярности',
          w.legacyTitle,
        ],
        badge: ['[Стажёр]', w.pets >= 15 && '[🐾]', w.level >= 10 && '[⚡]', w.legacyBadge],
      })) {
        const choices = select(q, slot === 'title' ? 'Титул' : 'Значок', [
          ...new Set(items.filter(Boolean)),
        ]);
        actionChoice(q, slot, choices);
      }
      if (me.role === 'owner')
        import('./panel.js').then((x) => {
          if (key === turn) x.panel(a, api);
        });
      return;
    }
  }
  if (!w) {
    p(a, me ? errors.UNLINKED : 'Войди через Twitch, чтобы открыть личные данные.');
    if (!me) btn(a, 'Войти через Twitch', login, false, 'primary');
    return;
  }
  function actionChoice(q, slot, choices) {
    btn(q, 'Надеть', () => submit('wear', { slot, value: choices.value }));
  }
  if (k === 'craft') return library(a, w, action, true);
  const summary = group(a);
  if (me.avatar?.startsWith('https://static-cdn.jtvnw.net/')) {
    const img = el(summary, 'img');
    img.alt = '';
    img.src = me.avatar;
  }
  el(
    summary,
    'h3',
    '@' +
      me.login +
      ' · ' +
      c.ranks[Math.min(w.level - 1, c.ranks.length - 1)] +
      ' · Ур. ' +
      w.level,
  );
  p(summary, [w.badge, w.title, w.settings.specialty].filter(Boolean).join(' · '));
  el(summary, 'b', w.xp + ' XP доступно · ' + w.kr + ' Kr-36 · Репутация ' + w.rep);
  if (w.level >= 100) p(summary, 'Максимальный уровень');
  else {
    meter(summary, w.life - c.levels[w.level - 1], c.levels[w.level] - c.levels[w.level - 1]);
    p(
      summary,
      'До следующего уровня ' + (c.levels[w.level] - w.life) + ' XP. Траты не снижают уровень.',
    );
  }
  switcher(a, tabs);
  if (k === 'profile') {
    p(
      a,
      (w.legacyUnknown ? 'Не менее ' : '') +
        w.days +
        ' активных дней · ' +
        (w.completed || 0) +
        ' заданий · ' +
        (w.grants.length + (w.legacy?.length || 0)) +
        ' достижений · ' +
        Object.values(w.inventory).filter((x) => x > 0).length +
        ' уникальных предметов',
    );
    p(a, 'Последнее достижение · ' + (w.grants.at(-1) || w.legacy?.at(-1) || 'Пока нет'));
    p(
      a,
      'Сейчас доступны · ' +
        (c.quests
          .slice(0, 4)
          .filter((_, i) => !w.day.quests.includes(i))
          .join(', ') || 'Задания смены выполнены'),
    );
    link(a, 'cat', 'Доверие кота · ' + w.trust);
    link(a, 'events', 'События · ' + w.events);
    link(a, 'settings', 'Мои настройки');
    btn(a, 'Как это работает', () => tour());
  } else if (k === 'history') {
    el(a, 'div').id = 'history';
    history().catch(() => notice('Журнал недоступен'));
  } else if (k === 'quests') tasks(a, w);
  else library(a, w, action, k === 'collection');
}
let request = 0;
async function refresh(msg = '') {
  const cycle = ++request;
  try {
    const [catalog, live, user] = await Promise.all([
      api('catalog'),
      api('status'),
      token ? api('me') : null,
    ]);
    if (cycle !== request) return;
    c = catalog;
    status = live;
    me = user;
    connected = true;
    weather(c);
    render();
    notice(msg || (!c.enabled ? 'Доступен только просмотр.' : ''));
    if (me?.profile) {
      try {
        const saved = JSON.parse(sessionStorage.getItem('kr36-pending'));
        if (saved?.user === me.login && saved.b?.id) lastAction = saved.b;
      } catch {}
      if (lastAction) {
        notice('Проверь результат в журнале.');
        btn($('notice7'), 'Повторить тот же запрос', () =>
          submit(lastAction.kind, lastAction.arg, true),
        );
      }
      if (me.onboarding && !seenTour) {
        seenTour = true;
        tour(true);
      }
    }
  } catch (error) {
    if (cycle !== request) return;
    connected = false;
    if (error.status === 401) {
      token = '';
      me = null;
    }
    notice(
      error.status === 401 ? errors.AUTH : 'Нет связи с лабораторией. Попробуй обновить данные.',
    );
    btn($('notice7'), 'Обновить данные', () => refresh());
    if (c) render();
    else {
      $('capsule-section').hidden = true;
      $('nest').append($('pet'));
      if (route() === 'help') {
        $('home').hidden = true;
        help(reset('page'));
      }
    }
  }
}
addEventListener('hashchange', () => {
  if (c) render();
  else refresh();
  scrollTo(0, 0);
});
addEventListener('online', () => refresh());
$('cat').onclick = () => cat.send('stretch');
document.querySelector('[data-tour]').onclick = () => tour();
$('reactor-button').onclick = $('hint').onclick = () => {
  if (prefs.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    $('reactor-button').animate([{ scale: '1' }, { scale: '1.075' }, { scale: '1' }], 600);
  play('chime');
};
$('cta').onclick = () => go('lab');
refresh();
