import { mount } from './cat.js';
import { panel } from './panel.js';
const origin = 'https://kripton-lab-admin.ilya427855.workers.dev';
const $ = (id) => document.getElementById(id);
document.addEventListener('sector:wear', (e) => submit('wear', e.detail));
const cat = mount($('cat'));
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
  OFFLINE: 'Эфир или OBS недоступны',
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
    throw Object.assign(Error(errors[x.error] || 'Запрос отклонён · ' + (x.error || r.status)), {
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
$('capsule-btn').onclick = () => openCapsuleModal();
function notice(message) {
  $('notice7').textContent = message;
}
async function refresh(message) {
  try {
    const [catalog, live, user] = await Promise.all([
      api('catalog'),
      api('status'),
      token ? api('me') : null,
    ]);
    c = catalog;
    status = live;
    me = user;
    connected = true;
    window.dispatchEvent(new CustomEvent('sector:weather', { detail: c }));
    render();
    notice(
      message ||
        [
          c.season,
          c.timezone,
          c.safe || c.mode !== 'normal' || c.frozen ? 'Только просмотр' : 'Лаборатория открыта',
          status.twitch?.verified
            ? status.twitch.live
              ? 'Twitch в эфире'
              : 'Twitch офлайн'
            : 'Twitch не подтверждён',
          status.bot ? 'Бот на связи' : 'Бот вне сети',
          status.obs ? 'OBS на связи' : 'OBS вне сети',
        ].join(' · '),
    );
    if (me?.profile) {
      await history();
      try {
        const saved = JSON.parse(sessionStorage.getItem('kr36-pending'));
        if (saved?.user === me.login && saved.b?.id) {
          lastAction = saved.b;
          notice('Есть неподтверждённый запрос. Проверь журнал.');
          btn($('notice7'), 'Повторить с тем же номером', () =>
            submit(lastAction.kind, lastAction.arg, true),
          );
        }
      } catch {}
    }
  } catch (err) {
    connected = false;
    if (err.status === 401) {
      token = '';
      me = null;
    }
    if (c) render();
    else
      for (const k of [
        'companion',
        'daily',
        'live',
        'account',
        'odds',
        'inventory',
        'history',
        'settings-body',
        'shop7',
      ]) {
        p(reset(k), 'Данные временно недоступны. Обнови состояние сектора после восстановления связи.');
      }
    $('v7-signal').textContent = 'НЕТ СВЯЗИ';
    notice(
      'Нет подтверждения от сервера. Доступен просмотр. ' +
        (err.status ? err.message : 'Проверь подключение.'),
    );
    $('capsule-btn').textContent = 'Сервер недоступен';
    $('capsule-btn').disabled = true;
  }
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
    copyToast(msg);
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
    copyToast(msg);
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
    r.status,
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
    p(h, new Date(r.at * 1000).toLocaleString('ru-RU', { timeZone: c.timezone }) + ' · ' + receipt(r));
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
function render() {
  const w = me?.profile,
    disabled = !connected || !!(token && (!w || w.banned || c.mode !== 'normal' || c.safe || c.frozen));
  const action = (a, k, label, arg = null, off = false) =>
    btn(
      a,
      token ? label : 'Войти · ' + label,
      () => submit(k, arg),
      disabled || !!(token && off),
      'primary',
    );
  $('sector-name').textContent = c.welcome;
  $('v7-signal').textContent = status.twitch?.live
    ? '● В ЭФИРЕ'
    : status.bot
      ? '● БОТ НА СВЯЗИ'
      : 'БОТ ВНЕ СЕТИ';
  $('oauth').textContent = me ? 'Выйти' : 'Войти с Twitch';
  if (me?.avatar?.startsWith('https://static-cdn.jtvnw.net/')) {
    const img = el($('oauth'), 'img');
    img.src = me.avatar;
    img.alt = me.login;
  }
  $('capsule-btn').disabled = false;
  $('capsule-btn').textContent = 'Цена и шансы · ' + c.capsule.cost_xp + ' XP';
  $('capsule-status-desc').textContent = c.flags.capsule
    ? 'До ' + c.capsule.daily_cap + ' раз за сутки'
    : 'Открытие временно отключено';
  let a = reset('account', me ? '@' + me.login : 'Личный кабинет');
  if (!w) {
    p(a, me ? errors.UNLINKED : 'Войди, чтобы увидеть личный баланс, задания и коллекцию.');
    if (!token) btn(a, 'Войти с Twitch', login);
  } else {
    window.showPrivateDossier(me.login, w);
    p(a, w.xp + ' XP доступно · ' + w.kr + ' Kr-36 · ' + w.rep + ' репутации');
    p(
      a,
      'Уровень ' +
        w.level +
        ' · ' +
        c.ranks[Math.min(19, w.level - 1)] +
        ' · ' +
        w.life +
        ' XP за всё время',
    );
    p(a, (w.legacyUnknown ? 'Не менее ' : '') + w.days + ' смен · ' + w.settings.specialty);
    p(
      a,
      'Чат ' +
        w.day.chat +
        '/60 XP · Забота ' +
        w.day.pet * 4 +
        '/12 · Образцы ' +
        w.day.sample * 4 +
        '/12 · Доверие ' +
        (w.day.bonus ? 10 : 0) +
        '/10',
    );
    btn(a, 'Мои настройки', () => {
      $('settings7').open = true;
      $('settings7').scrollIntoView();
    });
  }
  btn(a, 'Эффекты эфира', () => switchNav('market', document.querySelector('[data-tab=market]')));
  a = reset('companion', 'Кот KR-36');
  p(
    a,
    w
      ? 'Доверие ' + w.trust + ' / 100 · Образцов ' + ((w.day.windows || 0) - w.day.sample)
      : 'Новый образец за активность в чате раз в 20 минут.',
  );
  action(a, 'pet', 'Погладить', null, !c.flags.pet || w?.day.pet >= 3 || w?.nextPet > status.time);
  action(a, 'sample', 'Изучить', null, !c.flags.sample || !(w?.day.windows > w?.day.sample));
  a = reset('daily', 'Задания смены');
  c.quests.forEach((q, i) => {
    if (i === 4) el(a, 'h4', 'На неделю');
    p(
      a,
      ((i < 4 ? w?.day : w?.week)?.quests.includes(i) ? '✓ ' : '○ ') +
        q +
        ' · ' +
        (i < 4 ? '+' + [5, 5, 10, 5][i] + ' XP' : '3 материала'),
    );
  });
  a = reset('live', 'Общее событие');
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
            submit('contribute', { id: e.id, choice: side || choice?.value.trim().toLowerCase() || '' }),
          disabled || !c.flags.events,
        );
    }
  }
  a = reset('odds');
  for (const k of ['capsule', 'experiment']) {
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
    const table = el(box, 'table');
    for (const row of [
      ['Исход', 'Шанс', 'XP', 'Итог'],
      ...g.outcomes.map((o) => [o.name, o.weight_bps / 100 + '%', o.payout_xp, o.payout_xp - g.cost_xp]),
    ]) {
      const tr = el(table, 'tr');
      for (const x of row) el(tr, 'td', x);
    }
    const wait = Math.ceil(((w?.[k] || 0) - status.time) / 60);
    const reason = !c.flags[k]
      ? 'Отключено владельцем'
      : !w?.settings.risk
        ? 'Включи участие в настройках профиля'
        : w.xp < g.min_balance_xp
          ? errors.BALANCE
          : w.day[k] >= g.daily_cap
            ? 'Лимит на сегодня исчерпан'
            : wait > 0
              ? 'Осталось ' + wait + ' мин'
              : '';
    if (reason) p(box, reason);
    action(box, k, 'Потратить ' + g.cost_xp + ' XP', null, !!reason);
  }
  a = reset('inventory');
  p(a, 'Материалы · ' + (w?.materials ?? 'Войди в профиль'));
  const grid = el(a, 'div', undefined, 'shelf');
  c.catalog.forEach((x, i) => {
    const card = el(grid, 'section'),
      n = w?.inventory[i] || 0,
      r = c.recipes.find((y) => y.item === i);
    el(card, 'b', x.icon);
    el(card, 'strong', x.name + ' × ' + n);
    p(card, x.description);
    el(card, 'small', x.rarity + ' · ' + x.origin);
    if (r) action(card, 'craft', 'Синтез · ' + r.materials, i, w?.materials < r.materials);
    if (n > 1) action(card, 'recycle', 'В материал', i);
  });
  a = reset('shop7');
  for (const x of c.effects) {
    const card = el(a, 'article');
    el(card, 'h3', x.name);
    p(card, x.duration_seconds + ' с · перерыв ' + x.global_cooldown_seconds + ' с');
    const next = (status.cooldowns.find((y) => y.kind === x.id)?.at || 0) + x.global_cooldown_seconds;
    const reason =
      !x.enabled || !c.flags.shop || !c.flags.overlay || c.overlay.pause
        ? 'Отключено'
        : !status.bot || !status.obs
          ? errors.OFFLINE
          : status.queue >= 12
            ? 'Очередь заполнена'
            : next > status.time
              ? 'Перерыв ' + (next - status.time) + ' с'
              : w?.kr < x.price_kr36
                ? errors.BALANCE
                : '';
    if (reason) p(card, reason);
    action(card, 'buy', x.price_kr36 + ' Kr-36', x.id, !!reason);
  }
  a = reset('settings-body');
  if (!w) {
    p(a, 'Настройки доступны после входа и привязки.');
    reset('history');
    p($('history'), 'Личный журнал доступен после входа.');
  } else {
    const fields = {};
    for (const [key, label] of Object.entries({
      public: 'Показывать уровень и репутацию в открытом досье',
      hud: 'Показывать мои данные в эфире и в чате по моей команде',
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
    p(a, 'Вехи · ' + w.grants.length + '/' + c.badges.length + ' · ' + w.grants.join(', '));
    if (w.legacy?.length) p(a, 'Архив достижений · ' + w.legacy.join(', '));
  }
  if (me?.role) panel(a, api);
}
document.querySelector('a[href="#log"]').onclick = () => {
  $('log').open = true;
};
$('cat').onclick = () => cat.send('stretch');
refresh();
