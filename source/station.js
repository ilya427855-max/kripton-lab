const delivery = {
  queued: 'В очереди',
  cancelled: 'Отменён',
  started: 'Запущен',
  delivered: 'Показан',
  owner_confirmed: 'Показ подтверждён владельцем',
  refunded: 'Возврат',
  uncertain: 'Уточняется',
  leased: 'Ожидает показа',
};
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
  CLOCK: 'Проверь время на устройстве и обнови данные.',
  AUTH: 'Войди через Twitch повторно',
  OPT_IN: 'Личная пауза включена. Управление в справке.',
  STALE: 'Условия изменились. Обнови данные перед подтверждением.',
  FULL: 'Достигнут предел экземпляров.',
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
// Persist a non-exportable device key, not the OAuth response or a bearer token.
const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('kr36-viewer') : null;
function deviceStore(op, device) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('kr36-viewer', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('session');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('session', op === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('session');
      const current = store.get('active');
      current.onsuccess = () => {
        if (op === 'set') store.put(device, 'active');
        if (op === 'clear' && current.result?.pub === device?.pub) store.delete('active');
      };
      tx.oncomplete = () => resolve(current.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
const base64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
let clockOffset = 0;
async function authorization(url, method, body, session) {
  if (typeof session === 'string') return 'Bearer ' + session;
  const stamp = String(Math.floor((Date.now() + clockOffset) / 1000)),
    nonce = crypto.randomUUID();
  const payload = JSON.stringify([
    location.origin,
    new URL(url).href,
    method,
    stamp,
    nonce,
    body || {},
  ]);
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    session.privateKey,
    new TextEncoder().encode(payload),
  );
  return 'KR36 ' + [session.pub, stamp, nonce, base64(sig)].join('.');
}
async function bindSession(bearer) {
  let device;
  try {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'sign',
      'verify',
    ]);
    device = {
      pub: base64(await crypto.subtle.exportKey('raw', pair.publicKey)),
      privateKey: pair.privateKey,
    };
    await deviceStore('set', device);
  } catch {
    return bearer;
  }
  try {
    const proof = JSON.stringify([location.origin, 'device', 'Bearer ' + bearer]);
    const signature = base64(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        device.privateKey,
        new TextEncoder().encode(proof),
      ),
    );
    await api('device', { pub: device.pub, signature }, bearer);
    return device;
  } catch (error) {
    // A lost response can still mean the binding committed. Prove possession before falling back.
    try {
      await api('me', null, device);
      return device;
    } catch {
      if (error.status && error.status < 500) {
        await deviceStore('clear', device).catch(() => {});
        return bearer;
      }
      return device;
    }
  }
}
async function api(path, b, session = token) {
  const url = origin + '/v7/' + path,
    method = b ? 'POST' : 'GET';
  const publicRead = path === 'catalog' || path === 'status' || path.startsWith('viewer?');
  const r = await fetch(url, {
    method,
    redirect: 'error',
    credentials: 'omit',
    headers: {
      ...(session && !publicRead
        ? { Authorization: await authorization(url, method, b, session) }
        : {}),
      ...(b ? { 'Content-Type': 'application/json' } : {}),
    },
    body: b ? JSON.stringify(b) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const x = await r.json();
  if (!r.ok && x.error === 'CLOCK' && !b && session && Math.abs(clockOffset) < 120000) {
    const status = await api('status', null, null);
    if (Number.isSafeInteger(status.time) && Math.abs(clockOffset) >= 120000)
      return api(path, b, session);
  }
  if (!r.ok)
    throw Object.assign(Error(errors[x.error] || 'Не удалось выполнить запрос. Попробуй позже.'), {
      status: r.status,
    });
  if (path === 'status' && Number.isSafeInteger(x.time)) clockOffset = x.time * 1000 - Date.now();
  return x;
}
function login() {
  if (restoring) return;
  popup = window.open(origin + '/auth/login?viewer=1', 'kr36OAuth', 'width=520,height=730');
  if (!popup) copyToast('Разреши всплывающее окно Twitch для входа.');
}
let restoring = true;
function lockLogin(value) {
  restoring = value;
  $('oauth').disabled = $('cta').disabled = value;
}
window.addEventListener('message', async (e) => {
  if (
    !popup ||
    e.origin !== origin ||
    e.source !== popup ||
    typeof e.data?.kr36 !== 'string' ||
    !e.data.kr36
  )
    return;
  popup = null;
  lockLogin(true);
  ++request;
  try {
    token = await bindSession(e.data.kr36);
    await refresh(
      typeof token === 'string'
        ? 'Браузер не сохранил вход. После обновления потребуется войти снова.'
        : '',
    );
    if (token && typeof token === 'object') changes?.postMessage('login');
  } finally {
    lockLogin(false);
  }
});
$('oauth').onclick = () => (token ? go('profile') : login());
async function logout() {
  if (!token || busy || restoring) return;
  const previous = token;
  lockLogin(true);
  try {
    try {
      await api('logout', {});
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    ++request;
    token = '';
    me = messages = lastAction = null;
    if (previous.pub) await deviceStore('clear', previous).catch(() => {});
    changes?.postMessage('logout');
    location.reload();
  } catch {
    notice('Не удалось завершить сеанс. Проверь подключение и нажми «Выйти» ещё раз.');
    lockLogin(false);
  }
}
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
    const r = retry ? (await api('receipt?id=' + b.id)).receipt : await api('action', b);
    if (!r) {
      notice('Пока нет подтверждения. Сверь историю перед новым действием.');
      btn($('notice7'), 'Проверить снова', () => submit(kind, arg, true));
      link($('notice7'), 'history', 'Журнал');
      btn($('notice7'), 'Завершить проверку', () => {
        if (confirm('Запрос ещё может завершиться. Снять блокировку новых действий?')) {
          lastAction = null;
          try {
            sessionStorage.removeItem('kr36-pending');
          } catch {}
          notice('Проверь историю перед следующим действием.');
        }
      });
      return;
    }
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
    if (connected) {
      if (!retry) animateResult(r);
      $('notice7').scrollIntoView({ block: 'nearest' });
    }
  } catch (e) {
    if (!retry && e.status && e.status < 500) {
      lastAction = null;
      try {
        sessionStorage.removeItem('kr36-pending');
      } catch {}
    }
    const msg = lastAction
      ? 'Результат не подтверждён. Проверь журнал без повторного запуска.'
      : e.message;
    notice(msg);

    if (lastAction) btn($('notice7'), 'Проверить операцию', () => submit(kind, arg, true));
  } finally {
    busy = false;
    $('sector').removeAttribute('aria-busy');
  }
}
function receipt(r) {
  const name = {
    pause: 'Личная пауза',
    privacy: 'Публичность',
    specialty: 'Специальность',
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
    delivery[r.status],
    r.xp != null ? 'Остаток ' + r.xp + ' XP · ' + r.kr + ' Kr-36' : '',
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
      p(
        a,
        'До ' + stamp(e.until) + (me?.profile ? ' · твой вклад ' + me.profile.contribution : ''),
      );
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
const sources =
  'За задание дня даётся 1 материал, за недельное — 3. Первое участие в событии приносит ещё 2. Лишнюю копию предмета можно разобрать в коллекции и получить 1 материал. Синтез всегда даёт выбранный предмет.';
const rarity = {
  common: 'Обычный',
  uncommon: 'Необычный',
  rare: 'Редкий',
  epic: 'Эпический',
  legendary: 'Легендарный',
  anomalous: 'Аномальный',
};
function art(a, id, name) {
  const img = el(a, 'img', undefined, 'emblem');
  img.alt = name;
  img.loading = 'lazy';
  img.src = new URL('./glyphs.svg#i' + id, import.meta.url).href;
  return img;
}
function scene(a, k) {
  const b = el(a, 'div', undefined, 'illustration ' + k);
  b.setAttribute('role', 'img');
  b.setAttribute('aria-label', routes[k]);
}
function detail(title) {
  const b = reset('detail');
  el(b, 'h2', title).id = 'dialog-title';
  btn(b, 'Закрыть', () => b.close(), false, 'close');
  b.showModal();
  b.scrollTop = 0;
  return b;
}
function animateResult(r) {
  const b = $('notice7'),
    up = r.news?.find((x) => x.type === 'level');
  if (up) el(b, 'strong', ' ✦ Новый уровень · ' + up.value);
  if (r.kind === 'craft') {
    const x = r.news.find((x) => x.type === 'craft');
    if (x) {
      art(b, x.value, c.catalog[x.value].name);
      link(b, 'collection', 'В коллекцию →');
    }
  }
  if (
    (!up && !['craft', 'capsule', 'experiment'].includes(r.kind)) ||
    document.documentElement.dataset.calm === 'true'
  )
    return;
  const a = b.animate(
    [
      { opacity: 0.65, transform: 'translateY(8px)' },
      { opacity: 1, transform: 'none' },
    ],
    750,
  );
  const skip = btn(b, 'Пропустить анимацию', () => a.finish());
  a.onfinish = () => skip.remove();
}
function reason(w, k) {
  if (!connected || !c.enabled || w?.banned) return errors.READ_ONLY;
  if (!c.flags[k]) return errors.DISABLED;
  if (!w) return 'Вход через Twitch';
  if (!w.settings.risk) return errors.OPT_IN;
  if (w.day[k] >= c[k].daily_cap) return 'Лимит до полуночи';
  if (w[k] > status.time) return 'Доступно с ' + stamp(w[k]);
  return w.xp < c[k].min_balance_xp ? 'Нужно ещё ' + (c[k].min_balance_xp - w.xp) + ' XP' : '';
}
function odds(a, w, k, action) {
  const g = c[k],
    wrap = group(a);
  wrap.className = 'setup';
  scene(wrap, k);
  const box = el(wrap, 'div'),
    loss = Math.max(0, ...g.outcomes.map((o) => g.cost_xp - o.payout_xp));
  const info =
    g.cost_xp +
    ' XP · баланс от ' +
    g.min_balance_xp +
    ' XP · ' +
    g.daily_cap +
    ' в день' +
    (g.cooldown_seconds ? ' · перерыв ' + g.cooldown_seconds / 60 + ' мин' : '');
  el(box, 'h3', k === 'capsule' ? 'Раскрой ядро Kr-36' : 'Исследуй реакцию образца');
  p(box, info);
  if (w)
    p(box, 'В наличии ' + w.xp + ' XP · осталось попыток ' + Math.max(0, g.daily_cap - w.day[k]));
  const risk = 'Максимальная потеря · ' + loss + ' XP. Участие добровольное.';
  p(box, risk);
  const why = reason(w, k);
  if (why) p(box, why);
  if (w && !w.settings.risk) link(box, 'help', 'Управление паузой');
  btn(box, 'Правила и вероятности', () => {
    const d = detail('Правила и вероятности');
    p(d, info);
    p(d, risk + ' Итог равен выплате за вычетом цены.');
    const table = el(d, 'table');
    for (const [i, row] of [
      ['Исход', 'Шанс', 'XP', 'Итог'],
      ...g.outcomes.map((o) => [
        o.name,
        o.weight_bps / 100 + '%',
        o.payout_xp,
        o.payout_xp - g.cost_xp,
      ]),
    ].entries()) {
      const tr = el(table, 'tr');
      for (const x of row) el(tr, i ? 'td' : 'th', x);
    }
  });
  action(
    box,
    k,
    (k === 'capsule' ? 'Открыть капсулу' : 'Запустить эксперимент') + ' · ' + g.cost_xp + ' XP',
    null,
    !!why,
  );
}
function equip(a, w, i) {
  const active = w.ornament === i;
  btn(
    a,
    active ? 'Снять украшение' : 'Применить к профилю',
    () => submit('wear', { slot: 'ornament', value: active ? null : i }),
    !connected || !c.enabled || w.banned,
  );
}
function craft(a, w) {
  const b = group(a, 'Мои материалы · ' + w.materials);
  art(b, 7, 'Материал');
  p(b, 'Собирай материалы → выбирай чертёж → создавай предмет');
  btn(b, 'Где получить материалы?', () => p(detail('Материалы'), sources));
  link(b, 'quests', 'К заданиям →');
  link(b, 'events', 'К событиям →');
  el(a, 'h3', 'Чертежи');
  const filter = select(a, 'Чертежи', ['Все', 'Можно создать', 'Не хватает', 'Получено']);
  const grid = el(a, 'div', undefined, 'shelf');
  function draw() {
    grid.replaceChildren();
    for (const { item: i, materials: n } of c.recipes) {
      const x = c.catalog[i],
        count = w.inventory[i] || 0,
        ok = w.materials >= n && count < 999 && connected && c.enabled && !w.banned;
      if (![true, ok, w.materials < n, count > 0][filter.selectedIndex]) continue;
      const card = group(grid, x.name);
      art(card, i, x.name);
      el(card, 'small', rarity[x.rarity] + ' · знак профиля', 'grade ' + x.rarity);
      p(card, 'Материалы · ' + w.materials + ' / ' + n + ' · в коллекции ' + count);
      meter(card, w.materials, n);
      btn(
        card,
        ok ? 'Создать' : 'Предпросмотр',
        () => {
          const d = detail(x.name);
          art(d, i, x.name);
          p(d, x.description + ' · украшение профиля. На награды не влияет.');
          p(d, 'Материалы · ' + w.materials + ' / ' + n + '. Будет добавлен 1 экземпляр.');
          if (ok)
            btn(
              d,
              'Создать за ' + n + ' мат.',
              () => {
                d.close();
                submit('craft', { item: i, version: c.recipeVersion });
              },
              false,
              'primary',
            );
          else
            p(
              d,
              count >= 999
                ? errors.FULL
                : w.materials < n
                  ? 'Не хватает ' + (n - w.materials) + ' мат.'
                  : errors.READ_ONLY,
            );
        },
        false,
        ok ? 'primary' : '',
      );
      if (count) equip(card, w, i);
    }
    if (!grid.childElementCount) p(grid, 'Нет подходящих чертежей.');
  }
  filter.onchange = draw;
  draw();
}
const effects = [
  'Кот откликается на ласку',
  'Кот играет с мятой',
  'Волна энергии проходит по экрану',
  'Кот переходит в режим тревоги',
  'В эфире звучит радиосигнал',
  'Ледяное свечение на экране',
  'Появляется аномалия',
  'Активируется протокол сектора',
];
function shop(a, w, action) {
  for (const [i, x] of c.effects.entries()) {
    const card = el(a, 'article');
    el(card, 'h3', x.name);
    const id = [17, 19, 6, 23, 16, 1, 24, 22][i];
    art(card, id, x.name);
    p(card, effects[i]);
    btn(card, 'Предпросмотр', () => {
      const d = detail(x.name);
      const icon = art(d, id, x.name);
      p(d, effects[i] + ' · ' + x.duration_seconds + ' с. Только на этом экране.');
      if (document.documentElement.dataset.calm !== 'true')
        icon.animate(
          [{ transform: 'scale(.75)' }, { transform: 'scale(1.05)' }, { transform: 'none' }],
          1100,
        );
    });
    p(card, x.duration_seconds + ' с · перерыв ' + x.global_cooldown_seconds + ' с');
    const next = Math.max(
      ...status.cooldowns.map((y) => y.at + 5),
      (status.cooldowns.find((y) => y.kind === x.id)?.at || 0) + x.global_cooldown_seconds,
    );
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
function face(a, user) {
  const b = el(a, 'span', user.login.slice(0, 2).toUpperCase(), 'face');
  if (user.avatar?.startsWith('https://static-cdn.jtvnw.net/')) {
    const i = el(b, 'img');
    i.alt = '';
    i.loading = 'lazy';
    i.referrerPolicy = 'no-referrer';
    i.onerror = () => i.remove();
    i.src = user.avatar;
  }
}
function portrait(a, w) {
  const b = group(a);
  b.className = 'passport';
  if (w.ornament != null) {
    b.dataset.trim = w.ornament;
    art(b, w.ornament, c.catalog[w.ornament].name);
  }
  return b;
}
function rankView(a, compact = false) {
  const params = new URLSearchParams();
  const names = [
    'Накопленный XP',
    'Активность за неделю',
    'Доступный XP',
    'Kr-36',
    'Достижения',
    'Уникальные предметы',
    'Репутация',
  ];
  let page = 1,
    serial = 0,
    search,
    field;
  if (!compact) {
    const controls = el(a, 'form', undefined, 'filters');
    field = select(controls, 'Показатель', names);
    search = el(controls, 'input');
    search.placeholder = 'Поиск по нику';
    search.type = 'search';
    search.maxLength = 25;
    search.setAttribute('aria-label', 'Ник Twitch');
    controls.onsubmit = (e) => {
      e.preventDefault();
      page = 1;
      draw();
    };
    field.onchange = () => {
      page = 1;
      draw();
    };
    btn(controls, 'Найти', () => {}).type = 'submit';
  }
  const list = el(a, 'div', undefined, 'ranking');
  list.setAttribute('aria-live', 'polite');
  async function draw() {
    const id = ++serial;
    list.replaceChildren();
    el(list, 'p', 'Загружаем места…', 'loading');
    const idx = field?.selectedIndex || 0,
      q = search?.value.trim().replace(/^@/, '') || '';
    params.set('metric', ['life', 'life', 'xp', 'kr', 'achievements', 'collection', 'rep'][idx]);
    if (idx === 1) params.set('period', 'week');
    else params.delete('period');
    params.set('page', page);
    params.set('q', q);
    if (!/^[a-z0-9_]*$/i.test(q)) {
      list.textContent = 'Используй латинские буквы, цифры и знак подчёркивания.';
      return;
    }
    try {
      const data = await api('ranking?' + params);
      if (serial !== id || !list.isConnected) return;
      list.replaceChildren();
      if (!compact)
        p(
          list,
          (idx === 1
            ? 'С понедельника до ' +
              date(data.until) +
              ' · 00:00. XP за чат, кота, образцы и события. '
            : 'За всё время. ') +
            'Равные результаты делят место. В зачёте только положительные значения.',
        );
      if (data.mine) {
        const m = data.mine;
        el(
          list,
          'b',
          m.place
            ? 'Моё место · №' + m.place + ' · ' + m.score + (m.listed ? '' : ' · видно только мне')
            : 'Моё место появится после первого результата',
          'myplace',
        );
      }
      const podium = el(list, 'div', undefined, 'podium');
      for (const [i, x] of data.items.slice(0, compact ? 3 : 10).entries()) {
        const medal = i < 3 && page === 1 && !q && x.place <= 3;
        const row = link(medal ? podium : list, 'viewer/' + x.login, '');
        row.className = 'player';
        row.dataset.place = x.place;
        el(row, 'strong', '№' + x.place);
        face(row, x);
        el(row, 'span', '@' + x.login);
        el(row, 'b', x.score + (idx < 3 ? ' XP' : idx === 3 ? ' Kr-36' : ''));
      }
      if (!data.items.length) p(list, q ? 'Ник не найден.' : 'В этом зачёте пока нет результатов.');
      if (compact) link(list, 'top', 'Весь рейтинг →');
      else if (data.total > 10 || page > 1)
        for (const d of [-1, 1])
          btn(
            list,
            d < 0 ? 'Назад' : 'Дальше',
            () => {
              page += d;
              draw();
            },
            d < 0 ? page === 1 : page * 10 >= data.total,
          );
    } catch {
      if (serial === id) list.textContent = 'Рейтинг сейчас недоступен.';
    }
  }
  draw();
}
async function publicCard(a) {
  const login = (location.hash.split('/')[1] || query || '').toLowerCase();
  const loading = p(a, 'Открываем профиль…');
  try {
    if (!/^[a-z0-9_]{3,25}$/.test(login)) throw Error();
    const x = await api('viewer?login=' + login);
    if (!loading.isConnected) return;
    if (!x.login) throw Error();
    loading.remove();
    const card = portrait(a, x);
    face(card, x);
    el(card, 'h3', '@' + x.login);
    if (x.level) p(card, 'Уровень ' + x.level + ' · ' + x.life + ' XP накоплено');
    if (x.xp != null) p(card, x.xp + ' XP доступно · ' + x.kr + ' Kr-36');
    p(card, 'Репутация · ' + x.rep);
    if (x.inventory) {
      const items = Object.entries(x.inventory).filter(([, n]) => n > 0);
      el(a, 'h3', 'Коллекция · ' + items.length);
      const grid = el(a, 'div', undefined, 'shelf');
      for (const [i, n] of items) {
        const box = group(grid, c.catalog[i].name + ' × ' + n);
        art(box, i, c.catalog[i].name);
      }
    }
    if (x.awards) {
      el(a, 'h3', 'Достижения · ' + x.awards.length);
      for (const name of x.awards) p(a, name);
    }
  } catch {
    loading.textContent = 'Профиль недоступен.';
  }
}
function eventSummary(a, w) {
  const e = status.event;
  if (e?.state !== 'active') {
    p(a, 'Сейчас нет активного события.');
    return;
  }
  el(a, 'b', e.name);
  meter(a, e.score, e.goal);
  p(a, e.score + ' / ' + e.goal + ' · твой вклад ' + w.contribution);
  p(a, 'До ' + stamp(e.until) + ' · за участие до ' + e.reward + ' XP');
}
function home(w, catbox) {
  const board = reset('dashboard');
  document.querySelector('.hero').hidden = !!w;
  const fast = reset('fast', 'Эксперимент');
  link(fast, 'experiment', 'Изучить условия →');
  link(fast, 'craft', 'Чертежи синтеза →');
  link(fast, 'help', 'Правила и команды');
  if (w) p(catbox, 'Доверие · ' + w.trust + ' из 100');
  link(catbox, 'cat', 'Позвать кота →');
  const twitch = el($('air'), 'a', 'На стрим ↗');
  twitch.href = 'https://www.twitch.tv/kriptonilya36';
  twitch.target = '_blank';
  twitch.rel = 'noopener noreferrer';
  if (w) {
    const card = portrait(board, w);
    face(card, me);
    el(card, 'h2', 'Привет, ' + me.login + '!');
    p(
      card,
      c.ranks[Math.min(w.level - 1, c.ranks.length - 1)] +
        ' · Уровень ' +
        w.level +
        ' · Накоплено ' +
        w.life +
        ' XP',
    );
    if (w.level < 100)
      meter(card, w.life - c.levels[w.level - 1], c.levels[w.level] - c.levels[w.level - 1]);
    switcher(card, { capsule: 'Капсула', experiment: 'Эксперимент', cat: 'Кот', craft: 'Синтез' });
    const g = el(board, 'div', undefined, 'shelf');
    const e = group(g, 'Событие');
    eventSummary(e, w);
    link(e, 'events', 'Все события →');
    const b = group(g, 'Ближайшая цель');
    const task = c.quests
      .map((name, i) => ({ name, ...quest(w, i) }))
      .filter((x) => !x.done)
      .sort((a, b) => b.progress / b.need - a.progress / a.need)[0];
    if (task) {
      p(b, task.name + ' · ' + task.progress + ' / ' + task.need);
      meter(b, task.progress, task.need);
    } else p(b, 'Все задания выполнены.');
    link(b, 'quests', 'К заданиям →');
    const recent = group(g, 'Новые открытия');
    const latest =
      messages?.items.filter((x) => ['badge', 'item', 'craft'].includes(x.type)).slice(0, 3) || [];
    if (latest.length) for (const x of latest) p(recent, message(x)[0]);
    else
      p(
        recent,
        [...(w.legacy || []), ...w.grants].slice(-3).join(' · ') ||
          'Здесь появятся первые находки.',
      );
    link(recent, 'collection', 'Моя коллекция →');
  }
  rankView(group(board, 'Топ по накопленному опыту'), true);
}
function quest(w, i) {
  const done = (i < 4 ? w.day : w.week).quests.includes(i),
    need = [1, 1, 1, 1, 3, 3, 2, 1][i];
  return {
    done,
    need,
    progress: done
      ? need
      : i < 4
        ? 0
        : Math.min(need, w.week[['chat', 'pet', 'event', 'craft'][i - 4]] || 0),
  };
}
function stamp(t) {
  return new Date(t * 1000).toLocaleString('ru-RU', {
    timeZone: c.timezone,
    dateStyle: 'short',
    timeStyle: 'short',
  });
}
function message(x) {
  const v = x.value;
  switch (x.type) {
    case 'badge':
      return ['Достижение · ' + v, 'achievements'];
    case 'level':
      return ['Новый уровень · ' + v, 'profile'];
    case 'quest':
      return ['Задание выполнено · ' + v, 'quests'];
    case 'refund':
      return ['Возвращено ' + v + ' Kr-36', 'history'];
    case 'order':
      return [v.label + ' · ' + (delivery[v.status] || 'Проверяем показ'), 'history'];
    default:
      return [
        (x.type === 'craft' ? 'Синтез · ' : 'В коллекции · ') + c.catalog[v].name,
        'collection',
      ];
  }
}
function inboxView(a) {
  if (!messages) {
    p(a, 'Не удалось загрузить уведомления.');
    return;
  }
  const items = messages.items;
  if (!items.length) p(a, 'Здесь появятся награды и статусы заказов.');
  if (items.some((x) => !x.read))
    btn(a, 'Прочитать все', async () => {
      try {
        messages = await api('inbox', { ids: items.map((x) => x.id) });
        render();
      } catch {
        notice('Не удалось сохранить прочтение.');
      }
    });
  for (const x of items) {
    const [name, k] = message(x);
    const b = group(a);
    el(b, 'small', (x.read ? 'Прочитано' : '● Новое') + ' · ' + stamp(x.at));
    link(b, k, name + ' →');
  }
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
  ...tabs,
  top: 'Топ',
  inbox: 'Уведомления',
  dress: 'Оформить профиль',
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
  wardrobe: 'dress',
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
      art(
        card,
        secret ? 'lock' : collection ? i : x.key === 'archive' ? 'archive' : 'badge-' + i,
        name,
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
          card.querySelector('small').className = 'grade ' + x.rarity;
          p(card, x.description);
        }
        if (n) p(card, date(w.received?.[i]));
        const recipe = c.recipes.find((r) => r.item === i);
        if (recipe) {
          link(card, 'craft', 'К чертежам →');
          if (n) equip(card, w, i);
        }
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
    const { done, need, progress } = quest(w, i);
    const card = group(box, q);
    el(card, 'small', (i < 4 ? 'Сегодня' : 'На неделе') + ' · ' + progress + ' / ' + need);
    meter(card, progress, need);
    p(card, (i < 4 ? '+' + [5, 5, 10, 5][i] + ' XP · 1 материал' : '3 материала') + ' · предмет');
    el(card, 'b', done ? 'Выполнено · получено' : c.flags.quest ? 'Доступно' : 'Пауза');
  });
  const goals = group(a, 'Долгосрочные цели');
  for (const key of ['days', 'items', 'trust']) {
    const b = c.badges.find((x) => x.key === key && !w.grants.includes(x.name));
    if (b) {
      p(goals, b.name + ' · награда — достижение без срока');
      meter(
        goals,
        key === 'items' ? Object.values(w.inventory).filter((n) => n > 0).length : w[key],
        b.n,
      );
    }
  }
  link(a, 'achievements', 'Все цели →');
  link(a, 'events', 'События →');
  link(a, 'history', 'Архив смен');
}
function tour(first = false) {
  const d = $('tour'),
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
        'Погладь кота и изучи образец. Из материалов заданий создавай предметы для коллекции. Капсула и эксперимент добровольны. Можно потерять XP.',
      ],
      [
        'user',
        'Решай, что увидят другие',
        'У новых игроков открыты ник, аватар, уровень, XP, Kr-36, репутация, достижения и коллекция. В топе видны игровые результаты. Скрой профиль и карточки эфира в настройках.',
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
  }
  function draw(i) {
    const [icon, title, desc] = steps[i];
    d.replaceChildren();
    const art = el(d, 'div', undefined, 'insignia');
    const ns = 'http://www.w3.org/2000/svg',
      svg = document.createElementNS(ns, 'svg'),
      use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#i-' + icon);
    svg.append(use);
    art.append(svg);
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
    if (i) btn(d, 'Назад', () => draw(i - 1));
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
  if (me?.profile) {
    const b = group(a, 'Личная пауза');
    p(b, 'Приостанавливает только капсулы и эксперименты на сайте и в чате.');
    btn(b, me.profile.settings.risk ? 'Взять паузу' : 'Возобновить участие', () =>
      submit('pause', !!me.profile.settings.risk),
    );
  }
  link(a, 'lab', 'Правила и вероятности в лаборатории →');
  link(a, 'settings', 'Управление публичностью →');
  const info = group(a, 'Команды Twitch');
  for (const [k, v] of Object.entries({
    сайт: 'Ссылка на лабораторию',
    профиль: 'Уровень и звание',
    баланс: 'Запас XP и Kr-36',
    эксперимент: 'Запуск за ' + (c?.experiment.cost_xp || 'игровые') + ' XP с риском потери',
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
    ['Как работает синтез?', sources],
    [
      'Что увидят другие?',
      'В открытом профиле видны ник, аватар, игровые показатели, коллекция и достижения. Журнал операций доступен только тебе. Закрыть профиль и убрать его из рейтингов можно в настройках.',
    ],
    [
      'Как работает магазин?',
      'Эффекты на стриме стоят игровые Kr-36. У каждого свой перерыв. Проверяй доставку в истории.',
    ],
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
      'Смотри цель на Главной. При перегрузке можно помогать каждые пять минут. Награда приходит за первое участие.',
    ],
    [
      'Какие правила?',
      'Используй свой профиль Twitch. Не автоматизируй действия. Шансы и возможные потери указаны в лаборатории до подтверждения.',
    ],
    [
      'Что делать, если пропала связь?',
      'Обнови данные и сверь историю. Проверь операцию без повторного запуска. Для восстановления доступа войди через Twitch.',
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
  reset('dashboard');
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
  $('oauth').textContent = me ? '' : 'Войти через Twitch';
  if (me) face($('oauth'), me);
  $('oauth').setAttribute('aria-label', me ? 'Мой профиль · ' + me.login : 'Войти через Twitch');
  $('bell').classList.toggle('unread', !!me && !!messages?.items.some((x) => !x.read));
  $('air').textContent =
    connected && status.twitch?.verified && typeof status.twitch.live === 'boolean'
      ? status.twitch.live
        ? '● В эфире'
        : 'Эфир завершён'
      : 'Статус недоступен';
  $('balance').textContent = w ? w.xp + ' XP · ' + w.kr + ' Kr-36' : '';
  $('cta').textContent = w ? 'Мой профиль' : 'Войти через Twitch';
  $('cta').onclick = () => (w ? go('profile') : login());
  const catbox = reset('companion', 'Кот KR-36');
  $('capsule-section').hidden = !c.flags.capsule;
  $('capsule-status-desc').textContent = 'Цена и шансы перед открытием';
  $('capsule-btn').textContent = 'К капсуле';
  $('capsule-btn').disabled = !connected;
  if (k === 'home') return home(w, catbox);
  if (!['profile', 'lab', 'top', 'shop'].includes(k))
    link(
      a,
      lab
        ? 'lab'
        : k === 'viewer'
          ? 'top'
          : Object.hasOwn(tabs, k) || k === 'dress'
            ? 'profile'
            : 'home',
      '← Назад',
    );
  el(a, 'h2', Object.hasOwn(tabs, k) ? 'Мой профиль' : routes[k]);
  if (k === 'top') return rankView(a);
  if (k === 'help') return help(a);
  if (k === 'viewer') return publicCard(a);
  if (lab) {
    if (k !== 'lab')
      switcher(a, { capsule: 'Капсула', experiment: 'Эксперимент', cat: 'Кот', craft: 'Синтез' });
    if (k === 'lab') {
      const box = el(a, 'div', undefined, 'shelf modules');
      for (const [key, name, tag] of [
        ['capsule', 'Капсула', 'Открыть капсулу дня'],
        ['experiment', 'Эксперимент', 'Исследовать образец'],
        ['cat', 'Кот', 'Погладить и изучить образцы'],
        ['craft', 'Синтез', 'Собрать предмет из материалов'],
      ]) {
        const b = link(box, key, '');
        scene(b, key);
        el(b, 'h3', name + ' →');
        p(b, tag);
        el(
          b,
          'small',
          key === 'craft'
            ? w
              ? 'Материалы · ' + w.materials
              : 'Вход через Twitch'
            : key === 'cat'
              ? !c.flags.pet
                ? 'Забота на паузе'
                : w?.nextPet > status.time
                  ? 'С ' + stamp(w.nextPet)
                  : 'Позвать кота'
              : reason(w, key) || 'Доступно',
        );
      }
      return;
    }
    if (k === 'experiment' || k === 'capsule') return odds(a, w, k, action);
    if (k === 'cat') {
      a.append($('pet'));
      if (w)
        p(
          catbox,
          (w.trust >= 60 ? 'Кот доверяет тебе' : 'Кот присматривается') +
            ' · поглаживания ' +
            w.day.pet +
            ' / 3 · интервал 30 мин' +
            (w.nextPet > status.time ? ' · доступно с ' + stamp(w.nextPet) : ''),
        );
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
    const ev = group(a, 'Общее событие');
    if (status.event) art(ev, [7, 23, 24, 9, 11, 1, 17, 22][status.event.kind], status.event.name);
    eventCard(ev, disabled);
    link(a, 'top', 'К рейтингу →');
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
    el(a, 'h3', 'Воздействия на эфир');
    shop(el(a, 'div', undefined, 'shelf'), w, action);
    link(a, 'history', 'История заказов');
    el(a, 'h3', 'Косметика');
    link(a, 'craft', 'Украшения за материалы · к чертежам →');
    return;
  }
  if (k === 'settings') {
    const b = group(a, 'На этом устройстве');
    for (const [field, label] of [
      ['snow', 'Снег'],
      ['motion', 'Уменьшить анимацию'],
      ['sound', 'Звуки лаборатории'],
    ]) {
      const l = el(b, 'label'),
        i = el(l, 'input');
      i.type = 'checkbox';
      i.checked = field === 'motion' ? !prefs.motion : prefs[field];
      if (field === 'snow') {
        i.disabled = !c.flags.snow;
        i.id = 'snow-toggle';
      }
      i.onchange = () => {
        prefs[field] = field === 'motion' ? !i.checked : i.checked;
        save();
      };
      l.append(label);
    }
    btn(b, 'Как это работает', () => tour());
    if (w) {
      const q = group(a, 'Публичный профиль и рейтинги');
      p(
        q,
        'Ник, аватар, уровень, опыт, Kr-36, репутация, достижения и коллекция видны другим игрокам. При закрытии отключаются также карточки эфира и числовые ответы в чате.',
      );
      btn(q, w.settings.public ? 'Закрыть профиль' : 'Открыть профиль', () =>
        submit('privacy', !w.settings.public),
      );
      if (me.role === 'owner')
        import('./panel.js').then((x) => {
          if (key === turn) x.panel(a, api);
        });
    }
    if (token) btn(a, 'Выйти', logout);
    else btn(a, 'Войти через Twitch', login);
    return;
  }
  if (k === 'dress' && w) {
    const q = portrait(a, w);
    const sp = select(q, 'Специальность', c.specialties);
    sp.value = w.settings.specialty;
    btn(q, 'Выбрать специальность', () => submit('specialty', sp.value));
    link(q, 'collection', 'Украшения коллекции →');
    if (w.ornament != null)
      btn(q, 'Снять украшение', () => submit('wear', { slot: 'ornament', value: null }));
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
    return;
  }
  if (!w) {
    p(a, me ? errors.UNLINKED : 'Войди через Twitch, чтобы открыть личные данные.');
    if (!me) btn(a, 'Войти через Twitch', login, false, 'primary');
    return;
  }
  function actionChoice(q, slot, choices) {
    btn(q, 'Надеть', () => submit('wear', { slot, value: choices.value }));
    btn(q, 'Снять', () => submit('wear', { slot, value: '' }));
  }
  if (k === 'craft') return craft(a, w);
  if (k === 'inbox') return inboxView(a);
  const summary = portrait(a, w);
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
  p(summary, 'Накоплено ' + w.life + ' XP');
  switcher(a, tabs);
  if (k === 'profile') {
    p(
      a,
      (w.legacyUnknown ? 'Не менее ' : '') +
        w.days +
        ' активных дней · ' +
        (w.completed || 0) +
        ' заданий · ' +
        new Set([...w.grants, ...(w.legacy || [])]).size +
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
    link(a, 'dress', 'Оформить профиль →');
    btn(a, 'Как это работает', () => tour());
  } else if (k === 'history') {
    el(a, 'div').id = 'history';
    history().catch(() => notice('Журнал недоступен'));
  } else if (k === 'quests') tasks(a, w);
  else library(a, w, action, k === 'collection');
}
let messages,
  request = 0;
async function refresh(msg = '') {
  const cycle = ++request;
  try {
    const [catalog, live, user, mail] = await Promise.all([
      api('catalog'),
      api('status'),
      token ? api('me') : null,
      token ? api('inbox').catch(() => null) : null,
    ]);
    if (cycle !== request) return;
    c = catalog;
    status = live;
    me = user;
    messages = mail;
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
        btn($('notice7'), 'Проверить операцию', () =>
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
    if (error.status === 401 && token) {
      const previous = token;
      token = '';
      me = messages = lastAction = null;
      if (previous.pub) await deviceStore('clear', previous).catch(() => {});
      if (cycle === request) return refresh(errors.AUTH);
      return;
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
  $('detail').close();
  if (c) render();
  else if (!restoring) refresh();
  $('main').focus({ preventScroll: true });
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
async function restore() {
  lockLogin(true);
  try {
    const saved = await deviceStore('get').catch(() => null);
    if (saved?.pub && saved.privateKey?.type === 'private' && !saved.privateKey.extractable) {
      token = saved;
    }
    await refresh();
  } finally {
    lockLogin(false);
  }
}
if (changes) changes.onmessage = () => location.reload();
addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
restore();
