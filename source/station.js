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
import { symbol, initials, prepareFrame } from './orbit.js';
import { mount } from './companion.js';
import { weather, prefs, play, save, silence } from './climate.js';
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
  OPT_IN: 'Участие ограничено в настройках профиля.',
  STALE: 'Условия изменились. Обнови данные перед подтверждением.',
  FULL: 'Достигнут предел экземпляров.',
  READ_ONLY: 'Доступен только просмотр',
  OFFLINE: 'Эффекты эфира сейчас недоступны',
  CONTRIBUTED: 'Вклад уже учтён',
  ANSWER: 'Проверь ответ',
  LIMIT: 'Слишком много запросов. Подожди минуту',
  INACTIVE: 'Событие завершено',
  UNLINKED: 'Завершаем настройку профиля. Если это надолго, напиши kriptonilya36 в Twitch.',
  DISABLED: 'Временно недоступно',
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
    const remember = '30d';
    const proof = JSON.stringify([location.origin, 'device', 'Bearer ' + bearer, remember]);
    const signature = base64(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        device.privateKey,
        new TextEncoder().encode(proof),
      ),
    );
    await api('device', { pub: device.pub, signature, remember }, bearer);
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
    lastRanking = null;
    views.clear();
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
    lastRanking = null;
    views.clear();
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
  const area = $('notice7');
  delete area.dataset.receipt;
  area.textContent = message;
}
function completedNotice() {
  const area = $('notice7');
  if (!area.textContent || lastAction || !connected) return;
  area.dataset.receipt = 'true';
  const dismiss = btn(area, '', () => notice(''), false, 'dismiss');
  dismiss.setAttribute('aria-label', 'Закрыть результат');
  symbol(dismiss, 'close');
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
  // A server predating this edition must reject the request rather than charge the old price.
  if (!retry && (kind === 'capsule' || kind === 'experiment') && arg?.rule) b.version = arg.version;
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
    const receiptRoute = location.hash;

    offset = from = 0;
    await refresh(msg);
    if (connected && $('notice7').textContent === msg) {
      if (receiptRoute !== location.hash) {
        notice('');
        return;
      }
      completedNotice();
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
    reactor: 'Реактор',
    exchange: 'Обмен',
    pin: 'Витрина',
    favorite: 'Избранное',
    resetLook: 'Смена образа',
    pause: 'Ограничение участия',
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
let kindFilter = '';
async function history() {
  const h = reset('history'),
    filter = el(h, 'input');
  const kind = select(h, 'Операции', [
    'Все',
    'Синтез',
    'Капсула',
    'Эксперимент',
    'Реактор',
    'Заказы',
    'Возвраты',
  ]);
  const keys = ['', 'craft', 'capsule', 'experiment', 'reactor', 'buy', 'refund'];
  kind.selectedIndex = keys.indexOf(kindFilter);
  kind.onchange = () => {
    kindFilter = keys[kind.selectedIndex];
    offset = 0;
    history().catch(() => notice('Журнал недоступен'));
  };
  filter.type = 'date';
  filter.setAttribute('aria-label', 'Операции с даты');
  if (from) filter.value = new Date(from * 1000).toISOString().slice(0, 10);
  filter.onchange = () => {
    from = Date.parse(filter.value) / 1000 || 0;
    offset = 0;
    history().catch(() => notice('Журнал недоступен'));
  };
  const data = await api('history?offset=' + offset + '&from=' + from + '&kind=' + kindFilter);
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
        p(a, e.question);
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
  const burst = el(b, 'span', '✧', 'burst ' + r.kind);
  const a = b.animate(
    [
      { opacity: 0.65, transform: 'translateY(8px)' },
      { opacity: 1, transform: 'none' },
    ],
    1800,
  );
  const skip = btn(b, 'Пропустить анимацию', () => a.finish());
  a.onfinish = () => {
    skip.remove();
    burst.remove();
  };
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
  const box = el(wrap, 'div');
  const luck = g.cost_xp === 0;
  const info =
    (luck ? 'Без платы за запуск' : g.cost_xp + ' XP') +
    ' · баланс от ' +
    g.min_balance_xp +
    ' XP · ' +
    g.daily_cap +
    ' в день' +
    (g.cooldown_seconds ? ' · перерыв ' + g.cooldown_seconds / 60 + ' мин' : '');
  el(box, 'h3', k === 'capsule' ? 'Раскрой ядро Kr-36' : 'Исследуй реакцию образца');
  p(box, info);
  if (w)
    p(box, 'В наличии ' + w.xp + ' XP · осталось попыток ' + Math.max(0, g.daily_cap - w.day[k]));
  p(
    box,
    luck
      ? 'Результат случайный. Можно потерять до ' + g.max_loss_xp + ' XP.'
      : 'Результат случайный. Можно потерять XP.',
  );
  const why = reason(w, k);
  if (w?.[k] > status.time) timer(box, w[k]);
  if (w) link(box, 'history', 'Моя история →');
  if (why) p(box, why);
  if (w && !w.settings.risk) link(box, 'settings', 'Настройки профиля');
  action(
    box,
    k,
    (k === 'capsule' ? 'Открыть капсулу' : 'Запустить эксперимент') +
      (luck ? '' : ' · ' + g.cost_xp + ' XP'),
    luck ? { rule: g.rule, version: c.recipeVersion, maxLoss: g.max_loss_xp } : null,
    !!why,
  );
}
function equip(a, w, i) {
  const slot = c.catalog[i].slot || 'ornament';
  const active = (slot === 'ornament' ? w.ornament : w.look[slot]) === i;
  btn(
    a,
    active ? 'Снять украшение' : 'Применить к профилю',
    () => submit('wear', { slot, value: active ? null : i }),
    !connected || !c.enabled || w.banned,
  );
}
function craft(a, w) {
  const b = group(a, 'Мои материалы · ' + w.materials);
  p(
    b,
    'Компоненты дают задания, события и образцы. Можно обменять два материала на один компонент.',
  );
  c.parts.forEach((name, i) => {
    const row = group(b, name + ' · ' + w.parts[i]);
    btn(
      row,
      'Обменять 2 материала',
      () => {
        const d = detail(name);
        p(d, 'Списать два материала и получить один компонент?');
        btn(d, 'Обменять', () => {
          d.close();
          submit('exchange', i);
        });
      },
      w.materials < 2 || !connected,
    );
  });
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
    for (const { item: i, materials: n, part, units } of c.recipes) {
      const x = c.catalog[i],
        count = w.inventory[i] || 0,
        missing = units && w.parts[part] < units,
        ok = !missing && w.materials >= n && count < 999 && connected && c.enabled && !w.banned;
      if (![true, ok, missing || w.materials < n, count > 0][filter.selectedIndex]) continue;
      const card = group(grid, x.name);
      art(card, i, x.name);
      el(card, 'small', rarity[x.rarity] + ' · знак профиля', 'grade ' + x.rarity);
      p(card, 'Необходимо ' + n + ' материалов · в наличии ' + w.materials);
      p(card, 'Экземпляров · ' + count);
      if (units) p(card, c.parts[part] + ' · ' + w.parts[part] + ' / ' + units);
      meter(card, w.materials, n);
      btn(
        card,
        ok ? 'Создать' : 'Предпросмотр',
        () => {
          const d = detail(x.name);
          art(d, i, x.name);
          p(d, x.description + ' · украшение профиля. На награды не влияет.');
          p(
            d,
            'Цена · ' +
              n +
              ' материалов' +
              (units ? ' + ' + c.parts[part] + ' × ' + units : '') +
              '. Будет добавлен 1 экземпляр.',
          );
          if (ok)
            btn(
              d,
              'Создать за ' + n + ' материалов',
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
                  ? 'Не хватает ' + (n - w.materials) + ' материалов'
                  : missing
                    ? 'Не хватает компонента · ' + c.parts[part]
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
      const stage = el(d, 'div', '', 'showcase demo' + i);
      const icon = art(stage, id, x.name);
      if (document.documentElement.dataset.calm !== 'true') {
        for (let j = 0; j < 16; j++) {
          const spark = el(stage, 'span', ['♡', '❧', '◉', '⚠', '∿', '❄', '✴', '36'][i]);
          const u = (j * Math.PI) / 8,
            r = 65 + 25 * (j % 3);
          spark.animate(
            [
              { transform: 'translate(0,0) scale(.3)', opacity: 0 },
              { opacity: 0.95, offset: 0.3 },
              {
                transform:
                  'translate(' +
                  Math.cos(u) * r +
                  'px,' +
                  (i === 5 ? 90 : Math.sin(u) * r) +
                  'px) rotate(' +
                  j * 24 +
                  'deg)',
                opacity: 0,
              },
            ],
            { duration: 1100 + i * 100, delay: j * 55, iterations: 2 },
          );
        }
      }

      icon.classList.add('preview', 'fx' + i);
      const stop = () => {
        silence();
        stage.getAnimations({ subtree: true }).forEach((a) => a.cancel());
        stage.remove();
        icon.getAnimations().forEach((a) => a.cancel());
        icon.classList.remove('preview');
      };
      d.addEventListener('close', stop, { once: true });
      btn(d, 'Остановить', stop);
      play(i === 4 ? 'chime' : i === 0 ? 'purr' : 'glass');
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
        : !status.effectsAvailable || !status.twitch?.verified || !status.twitch.live
          ? errors.OFFLINE
          : next > status.time
            ? 'Перерыв ' + (next - status.time) + ' с'
            : w?.kr < x.price_kr36
              ? errors.BALANCE
              : '';
    if (reason)
      next > status.time && reason.startsWith('Перерыв') ? timer(card, next) : p(card, reason);
    action(card, 'buy', 'Заказать · ' + x.price_kr36 + ' Kr-36', x.id, !!reason);
  }
}
function face(a, user) {
  const b = el(a, 'span', user.login.slice(0, 2).toUpperCase(), 'face');
  initials(b, user.login);
  if (user.avatar?.startsWith('https://static-cdn.jtvnw.net/')) {
    const i = el(b, 'img');
    i.alt = '';
    i.loading = a.id === 'oauth' ? 'eager' : 'lazy';
    i.decoding = 'async';
    i.referrerPolicy = 'no-referrer';
    i.onerror = () => i.remove();
    i.src = user.avatar;
  }
}
function styling(b, w) {
  const look = w.look || w.appearance || {};
  for (const [slot, i] of Object.entries(look))
    if (Number.isInteger(i)) {
      b.dataset[slot] = String(i);
      if (['mark', 'signature', 'artifact'].includes(slot))
        el(b, 'strong', ' ✧ ' + c.catalog[i].name);
    }
  for (const pin of w.pins || []) el(b, 'small', ' ◆ ' + pin);
}
function extraWardrobe(q, w) {
  for (const [i, x] of c.catalog.entries())
    if (x.slot && w.inventory[i]) {
      const card = group(q, x.name);
      art(card, i, x.name);
      equip(card, w, i);
    }
  btn(q, 'Снять всё', () => submit('resetLook'));
}
function portrait(a, w) {
  const b = group(a);
  b.className = 'passport';
  styling(b, w);
  if (w.ornament != null) {
    b.dataset.trim = w.ornament;
    art(b, w.ornament, c.catalog[w.ornament].name);
  }
  return b;
}
// Refresh long-open directories on the normal site heartbeat. Keep paging and
// an applied search on this tab only. A different account starts a new search.
let directoryAt = 0,
  lastRanking = null;
function rankView(a, compact = false) {
  directoryAt = Date.now();
  const params = new URLSearchParams();
  const names = [
    'Накопленный XP',
    'Активность за неделю',
    'Доступный XP',
    'Kr-36',
    'Достижения',
    'Уникальные предметы',
    'Репутация',
    'Активность за месяц',
    'Активность за квартал',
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
    if (lastRanking && lastRanking.login === me?.login) {
      page = lastRanking.page;
      search.value = lastRanking.search;
      field.selectedIndex = lastRanking.index;
    }
    controls.onsubmit = (e) => {
      e.preventDefault();
      page = 1;
      draw();
    };
    field.onchange = () => {
      page = 1;
      draw();
    };
    const find = btn(controls, 'Найти', () => {});
    find.type = 'submit';
    symbol(find, 'search');
    controls.classList.add('rank-filter');
  }
  const list = el(a, 'div', undefined, 'ranking');
  list.setAttribute('aria-live', 'polite');
  if (compact) list.classList.add('mini-ranking');
  async function draw() {
    const id = ++serial;
    list.replaceChildren();
    el(list, 'p', 'Загружаем места…', 'loading');
    const idx = field?.selectedIndex || 0,
      q = search?.value.trim().replace(/^@/, '') || '';
    params.set(
      'metric',
      ['life', 'life', 'xp', 'kr', 'achievements', 'collection', 'rep', 'life', 'life'][idx],
    );
    if ([1, 7, 8].includes(idx)) params.set('period', { 1: 'week', 7: 'month', 8: 'season' }[idx]);
    else params.delete('period');
    params.set('page', String(page));
    params.set('q', q);
    if (!compact) lastRanking = { login: me?.login, page, search: search.value, index: idx };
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
      const units = idx === 3 ? ' Kr-36' : [0, 1, 2, 7, 8].includes(idx) ? ' XP' : '';
      if (data.mine) {
        const m = data.mine;
        el(
          list,
          'b',
          m.place
            ? 'Моё место · №' +
                m.place +
                ' · ' +
                m.score.toLocaleString('ru-RU') +
                units +
                (m.listed ? '' : ' · видно только мне')
            : 'Моё место появится после первого результата',
          'myplace',
        );
      }
      const podium = el(list, 'div', undefined, 'podium');
      const standings = el(list, 'div', '', 'standings');
      for (const [i, x] of data.items.slice(0, compact ? 3 : 10).entries()) {
        const medal = i < 3 && page === 1 && !q && x.place <= 3;
        const row = link(medal ? podium : standings, 'viewer/' + x.login, '');
        row.className = 'player';
        row.dataset.place = x.place;
        const rank = el(row, 'strong', '№' + x.place);
        if (medal) symbol(rank, x.place === 1 ? 'crown' : 'achievements');
        face(row, x);
        const handle = el(row, 'span', '@' + x.login, 'player-name');
        if (x.login === me?.login) {
          row.classList.add('self');
          el(handle, 'small', 'Вы');
        }
        el(row, 'b', x.score.toLocaleString('ru-RU') + units);
        if (!medal) symbol(row, 'next', true);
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
  directoryAt = Date.now();
  const login = (location.hash.split('/')[1] || query || '').toLowerCase();
  const loading = p(a, 'Открываем профиль…');
  try {
    if (!/^[a-z0-9_]{3,25}$/.test(login)) throw Error();
    const x = await api('viewer?login=' + login);
    if (!loading.isConnected) return;
    if (!x.login) throw Error();
    loading.remove();
    const card = portrait(a, x);
    p(card, [x.title, x.badge].filter(Boolean).join(' · '));
    if (x.favorites?.length)
      p(
        card,
        'Избранное · ' +
          x.favorites
            .map((i) => c.catalog[i]?.name)
            .filter(Boolean)
            .join(' · '),
      );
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
      for (const name of x.awards) p(a, c.badges.find((b) => b.name === name)?.title || name);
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
    switcher(card, {
      capsule: 'Капсула',
      experiment: 'Эксперимент',
      cat: 'Кот',
      craft: 'Синтез',
      reactor: 'Реактор',
    });
    reactorCard(board, w);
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
    const milestone = group(g, 'Ближайшее достижение');
    const stats = { ...w, items: Object.keys(w.inventory).length, seasons: w.seasons.length };
    const target = c.badges
      .filter(
        (x) =>
          !w.grants.includes(x.name) && !w.legacy?.includes(x.name) && (stats[x.key] || 0) < x.n,
      )
      .sort((a, b) => (stats[b.key] || 0) / b.n - (stats[a.key] || 0) / a.n)[0];
    if (target) {
      p(milestone, target.title + ' · ' + (stats[target.key] || 0) + ' / ' + target.n);
      meter(milestone, stats[target.key] || 0, target.n);
    } else p(milestone, 'Все цели достигнуты');
    link(milestone, 'achievements', 'К достижениям →');
    const attempts = group(g, 'Сегодня');
    for (const k of ['capsule', 'experiment']) {
      link(
        attempts,
        k,
        (k === 'capsule' ? 'Капсула' : 'Эксперимент') +
          ' · осталось ' +
          Math.max(0, c[k].daily_cap - w.day[k]),
      );
      p(attempts, reason(w, k) || 'Доступно');
      if (w[k] > status.time) timer(attempts, w[k]);
    }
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
    if (messages?.items.length) link(recent, 'inbox', 'Уведомления →');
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
    case 'reactor':
      return ['Реактор · ' + v, 'reactor/history'];
    case 'badge':
      return ['Достижение · ' + (c.badges.find((b) => b.name === v)?.title || v), 'achievements'];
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
        messages = await api('inbox?before=' + (messages.before || ''), {
          ids: items.map((x) => x.id),
        });
        render();
      } catch {
        notice('Не удалось сохранить прочтение.');
      }
    });

  if (messages.next != null)
    btn(a, 'Архив уведомлений', async (e) => {
      const more = e.currentTarget;
      more.disabled = true;
      try {
        const old = await api('inbox?before=' + messages.next);
        messages = old;
        render();
      } catch {
        more.disabled = false;
        notice('Не удалось открыть архив.');
      }
    });
  if (messages.before) btn(a, 'К последним', () => refresh());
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
      : 'Архив · дата неизвестна';
const tabs = {
  profile: 'Обзор',
  achievements: 'Достижения',
  collection: 'Коллекция',
  quests: 'Задания',
  history: 'История',
};
const routes = {
  reactor: 'Реактор',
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
  box.setAttribute('role', 'navigation');
  box.setAttribute(
    'aria-label',
    values.profile ? 'Разделы профиля' : values.top ? 'Рейтинги' : 'Разделы лаборатории',
  );
  box.dataset.tabs = values.profile ? 'profile' : values.top ? 'top' : 'tools';
  for (const [k, v] of Object.entries(values)) {
    const item = smallAction(box, k, v);
    if (route() === k) item.setAttribute('aria-current', 'page');
  }
}
function select(a, name, values) {
  const box = el(a, 'select');
  box.setAttribute('aria-label', name);
  for (const x of values) el(box, 'option', x);
  return box;
}
function library(a, w, action, collection) {
  const owned = Object.values(w.inventory).filter((v) => v > 0),
    legacy = [...new Set([...(w.legacy || []), ...w.grants, ...(w.medals || [])])];
  if (collection) {
    const details = el(a, 'details');
    el(details, 'summary', 'Наборы · за каждый полный набор титул и аномальный образец');
    for (const set of new Set(c.catalog.map((x) => x.set))) {
      const entries = c.catalog.map((x, i) => (x.set === set ? i : -1)).filter((i) => i >= 0);
      p(
        details,
        set +
          ' · ' +
          entries.filter((i) => w.inventory[i]).length +
          ' / ' +
          entries.length +
          ((w.sets || []).includes(set) ? ' · получено' : ''),
      );
    }
  }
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
    : c.badges.filter((x) => w.grants.includes(x.name) || legacy.includes(x.name)).length;
  el(
    a,
    'h3',
    title +
      count +
      ' из ' +
      (collection ? records.length : c.badges.length) +
      (collection
        ? ' · Экземпляров ' + owned.reduce((a, b) => a + b, 0) + ' · Материалы ' + w.materials
        : ''),
  );
  if (!collection) {
    p(
      a,
      Math.floor((100 * count) / c.badges.length) + '% · архив и особые награды считаются отдельно',
    );
    meter(a, count, c.badges.length);
  }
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
    grade = collection
      ? select(controls, 'Редкость', ['Любая', ...Object.values(rarity), 'Избранное'])
      : null,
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
        name = secret ? 'Неизвестный образец' : x.title || x.name;
      if (
        grade?.selectedIndex &&
        (grade.value === 'Избранное' ? !w.favorites.includes(i) : rarity[x.rarity] !== grade.value)
      )
        continue;
      if (
        !(name + ' ' + (!secret ? x.name : ''))
          .toLowerCase()
          .includes(search.value.toLowerCase()) ||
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
        if (n) {
          p(card, date(w.received?.[i]));
          btn(card, w.favorites.includes(i) ? '★ Убрать' : '☆ В избранное', () =>
            submit('favorite', i),
          );
        }
        const recipe = c.recipes.find((r) => r.item === i);
        if (recipe) {
          link(card, 'craft', 'К чертежам →');
          if (n) equip(card, w, i);
        }
        if (n > 1) action(card, 'recycle', '1 копия → 1 материал', i);
      } else {
        if (n && !w.medals?.includes(x.name))
          btn(
            card,
            w.pins.includes(x.name) ? 'Открепить' : 'Закрепить',
            () => submit('pin', x.name),
            w.pins.length >= 3 && !w.pins.includes(x.name),
          );
        const series = c.badges.filter((y) => y.key === x.key);
        const goal = {
          maxCombo: 'Комбо в реакторе',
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
        p(
          card,
          n ? 'Получено · ' + date(me.dates.find((y) => y.name === x.name)?.at) : 'В процессе',
        );
      }
    }
    if (!grid.childElementCount) p(grid, 'По этим условиям ничего не найдено.');
  }
  if (grade) grade.onchange = draw;
  search.oninput = filter.onchange = section.onchange = sort.onchange = draw;
  draw();
}
function tasks(a, w) {
  const extra = group(a, 'Дополнительные задания');
  w.missions?.forEach((x, i) => {
    p(
      extra,
      ['День', 'Неделя', 'Сезон'][i] +
        ' · ' +
        x.name +
        ' · ' +
        x.progress +
        ' / ' +
        x.need +
        ' · ' +
        (x.done ? 'Получено' : c.parts[i]),
    );
    meter(extra, x.progress, x.need);
  });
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
  p(a, 'Траты XP не снижают уровень. Для игры в реакторе не нужно тратить XP или Kr-36.');
  link(a, 'reactor', 'Игра и правила реактора →');
  link(a, 'lab', 'Правила лаборатории →');
  link(a, 'settings', 'Управление публичностью →');
  p(
    a,
    'Смена — игровой день. Участие в чате приносит XP и один Kr-36 за каждый третий активный день.',
  );
  const info = group(a, 'Команды Twitch');
  for (const [k, v] of Object.entries({
    сайт: 'Ссылка на лабораторию',
    профиль: 'Уровень и звание',
    баланс: 'Запас XP и Kr-36',
    эксперимент:
      c?.experiment.cost_xp === 0
        ? 'Без платы за запуск. Можно потерять XP. Подтверждение на сайте.'
        : 'Запуск за ' + (c?.experiment.cost_xp || 'игровые') + ' XP с риском потери',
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
      'Используй свой профиль Twitch. Не автоматизируй действия. Перед подтверждением проверь условия. В капсуле и эксперименте можно потерять игровые XP.',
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
  disposeCore?.();
  disposeCore = null;
  $('pet').classList.toggle('moon', !!me?.profile?.look?.pillow);
  $('nest').append($('pet'));
  reset('dashboard');
  const k = route(),
    a = reset('page'),
    w = me?.profile,
    key = ++turn,
    lab = ['lab', 'capsule', 'experiment', 'cat', 'craft', 'reactor'].includes(k);
  const disabled = !connected || !c.enabled || !!(token && (!w || w.banned));
  function action(box, kind, label, arg = null, off = false) {
    btn(
      box,
      token ? label : 'Войти · ' + label,
      () => {
        if (!token) return login();
        if (['capsule', 'experiment', 'recycle', 'craft', 'buy'].includes(kind)) {
          const d = detail(label);
          if (kind === 'capsule' || kind === 'experiment') {
            const price = c[kind].cost_xp;
            p(
              d,
              (price ? 'Цена ' + price + ' XP' : 'Без платы за запуск') +
                ' · в наличии ' +
                w.xp +
                ' XP',
            );
            p(
              d,
              'Можно потерять до ' + (price || c[kind].max_loss_xp) + ' XP. Уровень сохранится.',
            );
          } else
            p(
              d,
              kind === 'buy'
                ? c.effects.find((x) => x.id === arg).name + ' · в наличии ' + w.kr + ' Kr-36'
                : c.catalog[arg].name,
            );
          btn(
            d,
            'Подтвердить',
            () => {
              d.close();
              submit(kind, arg);
            },
            false,
            'primary',
          );
          return;
        }
        submit(kind, arg);
      },
      disabled || !!(token && off),
      'primary',
    );
  }
  a.dataset.screen = k;
  $('home').hidden = k !== 'home';
  a.hidden = k === 'home';
  $('pet').hidden = k !== 'home' && k !== 'cat';
  for (const item of document.querySelectorAll('.mast nav a')) {
    if (
      item.hash ===
      '#' +
        (lab
          ? 'lab'
          : k === 'viewer'
            ? 'top'
            : Object.hasOwn(tabs, k) || ['inbox', 'settings', 'dress'].includes(k)
              ? 'profile'
              : k)
    )
      item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  $('oauth').textContent = me ? '' : 'Войти через Twitch';
  if (me) face($('oauth'), me);
  $('oauth').setAttribute('aria-label', me ? 'Мой профиль · ' + me.login : 'Войти через Twitch');

  const unread = messages?.items.filter((x) => !x.read).length || 0;
  $('bell').hidden = !me;
  $('bell').setAttribute('aria-label', 'Уведомления · ' + unread);
  $('bell').dataset.count = String(unread);
  $('bell').classList.toggle('unread', !!me && !!messages?.items.some((x) => !x.read));
  $('air').textContent =
    connected && status.twitch?.verified && typeof status.twitch.live === 'boolean'
      ? status.twitch.live
        ? '● В эфире'
        : 'Не в эфире'
      : 'Статус пока недоступен';
  $('balance').textContent = w ? w.xp + ' XP · ' + w.kr + ' Kr-36' : '';
  $('cta').textContent = w ? 'Мой профиль' : 'Войти через Twitch';
  $('cta').onclick = () => (w ? go('profile') : login());
  const catbox = reset('companion', 'Кот KR-36');
  $('capsule-section').hidden = !c.flags.capsule;
  $('capsule-status-desc').textContent = 'Исследуй энергетическое ядро';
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
  if (k === 'top') {
    switcher(a, { top: 'Лаборатория', 'reactor/top': 'Реактор' });
    return rankView(a);
  }
  if (k === 'reactor') return openCore(a, w);
  if (k === 'help') return help(a);
  if (k === 'viewer') return publicCard(a);
  if (lab) {
    if (k !== 'lab')
      switcher(a, {
        capsule: 'Капсула',
        experiment: 'Эксперимент',
        cat: 'Кот',
        craft: 'Синтез',
        reactor: 'Реактор',
      });
    if (k === 'lab') {
      reactorCard(a, w);
      const box = el(a, 'div', undefined, 'shelf modules');
      for (const [key, name, tag] of [
        ['capsule', 'Капсула', 'Открыть капсулу'],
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
      const pose = el(catbox, 'small');
      pose.id = 'mood';
      catMood();
      if (w) {
        meter(catbox, w.trust, 100);
        p(catbox, 'Осталось поглаживаний · ' + Math.max(0, c.care.pet - w.day.pet));
        link(catbox, 'history', 'Мои находки →');
      }
      p(
        catbox,
        'Образец появляется за активность в чате раз в ' +
          c.care.sampleSeconds / 60 +
          ' мин. За изучение и поглаживание — по ' +
          c.care.xp +
          ' XP. Игры с котом бесплатны.',
      );
      if (w?.nextPet > status.time) timer(catbox, w.nextPet);
      a.append($('pet'));
      if (w?.look?.toy)
        btn(catbox, 'Поиграть с клубком', () => {
          cat.send('stretch');
          const toy = art(catbox, 18, 'Клубок');
          toy.animate(
            [
              { transform: 'translateX(-3rem)' },
              { transform: 'rotate(270deg) translateY(-2rem)' },
              { transform: 'translateX(3rem)' },
            ],
            1500,
          ).onfinish = () => toy.remove();
        });
      if (w)
        p(
          catbox,
          (w.trust >= 60 ? 'Кот доверяет тебе' : 'Кот присматривается') +
            ' · поглаживания ' +
            w.day.pet +
            ' / ' +
            c.care.pet +
            ' · интервал ' +
            c.care.petSeconds / 60 +
            ' мин' +
            (w.nextPet > status.time ? ' · доступно с ' + stamp(w.nextPet) : ''),
        );
      p(
        catbox,
        w
          ? 'Доверие ' + w.trust + ' / 100 · Образцов ' + ((w.day.windows || 0) - w.day.sample)
          : 'Для начислений войди через Twitch.',
      );
      action(
        catbox,
        'pet',
        'Погладить',
        null,
        !c.flags.pet || w?.day.pet >= c.care.pet || w?.nextPet > status.time,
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
    if (status.event?.until > status.time) timer(a, status.event.until);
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

    for (const [field, label, max] of [
      ['volume', 'Громкость', 0.4],
      ['fx', 'Яркость эффектов', 1],
    ]) {
      const l = el(b, 'label', label),
        i = el(l, 'input');
      i.type = 'range';
      i.min = '0';
      i.max = String(max);
      i.step = '.05';
      i.value = String(prefs[field]);
      i.oninput = () => {
        prefs[field] = Number(i.value);
        save();
      };
    }
    if (w)
      btn(
        b,
        w.settings.risk
          ? 'Приостановить попытки с риском потери XP'
          : 'Разрешить попытки с риском потери XP',
        () => submit('pause', !!w.settings.risk),
      );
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
      if (me.rememberUntil) {
        const until = new Date(me.rememberUntil * 1000).toLocaleDateString('ru-RU', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });
        p(q, 'Вход на этом устройстве сохранён до ' + until + '.');
      }
      if (me.renewOwner) btn(a, 'Подтвердить вход для управления каналом', login);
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
    switcher(a, { ...tabs, dress: 'Гардероб' });
    const q = portrait(a, w);
    extraWardrobe(q, w);
    const sp = select(q, 'Специальность', c.specialties);
    sp.value = w.settings.specialty;
    const specialty = el(q, 'div');
    sp.onchange = () => {
      specialty.replaceChildren();
      const x = w.distinctions?.[sp.selectedIndex];
      if (!x) return;
      p(specialty, x.goal + ' · ' + x.value + ' / ' + x.need);
      meter(specialty, x.value, x.need);
      p(
        specialty,
        (x.value >= x.need ? 'Открыт титул «' : 'Цель · титул «') +
          x.name +
          '». Выбор меняет оформление, прогресс сохраняется.',
      );
    };
    sp.onchange();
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
        ...(w.extraTitles || []),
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
  profileCard(a, w, k === 'profile');
  switcher(a, { ...tabs, dress: 'Гардероб' });
  if (k === 'profile') {
    profileDetails(a, w);
  } else if (k === 'history') {
    el(a, 'div').id = 'history';
    history().catch(() => notice('Журнал недоступен'));
  } else if (k === 'quests') tasks(a, w);
  else library(a, w, action, k === 'collection');
}
let disposeCore,
  poll,
  failures = 0,
  lastCatalog = 0,
  expired = false;
const views = new Map();
function fields() {
  return Array.from($('page').querySelectorAll('select,input[type=search]'));
}
function snapshot() {
  return { y: scrollY, v: fields().map((x) => x.value) };
}
function recall(saved = views.get(location.hash)) {
  if (!saved) return;
  fields().forEach((x, i) => {
    if (saved.v[i] != null && x.value !== saved.v[i]) {
      x.value = saved.v[i];
      if (x.type === 'search') x.oninput?.(new Event('input'));
      else x.onchange?.(new Event('change'));
    }
  });
  requestAnimationFrame(() => scrollTo(0, saved.y));
}
function preserve() {
  const old = snapshot();
  render();
  recall(old);
}
function schedule(delay = 0) {
  clearTimeout(poll);
  if (document.hidden) return;
  poll = setTimeout(
    () => {
      if (
        busy ||
        restoring ||
        lastAction ||
        document.querySelector('dialog[open]') ||
        document.activeElement?.matches('input,select,textarea') ||
        route() === 'reactor'
      )
        return schedule(8000);
      refresh('', true);
    },
    delay || Math.min(180000, (token ? 30000 : 55000) * 2 ** failures) + Math.random() * 4000,
  );
}
function timer(box, t) {
  const node = el(box, 'small');
  node.dataset.until = t;
  tickTimers();
}
function catMood() {
  const a = $('mood');
  if (!a) return;
  const phase = $('cat').dataset.phase || '';
  a.textContent = /SLEEP/.test(phase)
    ? 'Спит'
    : /WAKE/.test(phase)
      ? 'Просыпается'
      : phase === 'IDLE'
        ? 'Отдыхает'
        : 'Играет';
}
function tickTimers() {
  catMood();
  if (document.hidden) return;
  for (const x of document.querySelectorAll('[data-until]')) {
    const value = Math.ceil(+x.dataset.until - (Date.now() + clockOffset) / 1000);
    if (value <= 0) {
      x.removeAttribute('data-until');
      x.textContent = 'Обновляем…';
      expired = true;
      schedule(300);
      continue;
    }
    x.textContent =
      'Осталось ' +
      [Math.floor(value / 3600), Math.floor(value / 60) % 60, value % 60]
        .map((n) => String(n).padStart(2, '0'))
        .join(':');
  }
}
setInterval(tickTimers, 1000);
document.addEventListener('visibilitychange', () => {
  tickTimers();
  schedule(400);
});
document.addEventListener(
  'click',
  (e) => {
    if (e.target.closest('a[href^="#"]')) views.set(location.hash, snapshot());
  },
  true,
);
document.querySelector('.skip-link').onclick = (e) => {
  e.preventDefault();
  $('main').focus();
};
function profileCard(a, w, expanded) {
  const block = expanded ? portrait(a, w) : el(a, 'div', '', 'compact-profile');
  block.classList.add('identity');
  const headline = el(block, 'div', '', 'identity-person');
  face(headline, me);
  const name = el(headline, 'div', '', 'identity-name');
  const level = el(name, 'div', '', 'rank-line');
  el(level, 'span', 'Ур. ' + w.level, 'level-label');
  el(level, 'span', c.ranks[Math.min(w.level - 1, c.ranks.length - 1)]);
  el(name, 'h3', '@' + me.login);
  if (!expanded) return;
  const data = el(name, 'div', '', 'specialisms');
  const seen = new Set();
  for (const item of [w.badge, w.title, w.settings.specialty]) {
    const label = item?.replace?.(/^\[|\]$/g, '').trim();
    if (label && !seen.has(label)) {
      seen.add(label);
      el(data, 'span', label);
    }
  }
  const wallet = el(block, 'div', '', 'figures');
  for (const [key, label, value] of [
    ['xp', 'Доступно XP', w.xp],
    ['kr', 'Kr-36', w.kr],
    ['rep', 'Репутация', w.rep],
  ]) {
    const metric = el(wallet, 'div', '', 'metric');
    const prop = el(metric, 'span', label);
    symbol(prop, key);
    el(metric, 'b', value.toLocaleString('ru-RU'));
  }
  const xp = el(block, 'div', '', 'experience');
  const line = el(xp, 'div', '', 'xp-legend');
  const life = el(line, 'span', 'Накоплено ');
  el(life, 'b', w.life.toLocaleString('ru-RU') + '\u00a0XP');
  if (w.level >= 100) el(line, 'span', 'Максимальный уровень');
  else {
    const next = c.levels[w.level];
    const total = next - c.levels[w.level - 1];
    const rest = el(line, 'span', 'До ' + (w.level + 1) + ' уровня ');
    el(rest, 'b', (next - w.life).toLocaleString('ru-RU') + '\u00a0XP');
    meter(xp, w.life - c.levels[w.level - 1], total);
  }
}
function smallAction(box, k, label, icon = k) {
  const jump = link(box, k, label);
  symbol(jump, icon);
  return jump;
}
function profileDetails(a, w) {
  const layout = el(a, 'div', '', 'profile-columns');
  const left = el(layout, 'div', '', 'profile-section');
  const right = el(layout, 'div', '', 'profile-section');
  reactorCard(left, w);
  const progress = group(left, 'Мои результаты');
  progress.classList.add('stats-panel');
  const numbers = el(progress, 'div', '', 'scores');
  const play = ['Штатный', 'Форсаж', 'Критический'];
  for (const [i, name] of play.entries()) {
    const cell = el(numbers, 'div', '', 'score');
    el(cell, 'span', name);
    const record = w.records?.find((r) => r.mode === i)?.score;
    el(cell, 'b', record == null ? '—' : record.toLocaleString('ru-RU'));
    cell.setAttribute(
      'aria-label',
      name + (record == null ? ' · ещё нет попыток' : ' · ' + record + ' очков'),
    );
  }
  const feats = el(progress, 'div', '', 'feats');
  const master = el(feats, 'span', 'Мастерство ');
  symbol(master, 'reactor');
  el(master, 'b', Math.min(20, 1 + Math.floor((w.reactor?.points || 0) / 30)));
  const combo = el(feats, 'span', 'Комбо ');
  symbol(combo, 'xp');
  el(combo, 'b', '×' + (w.maxCombo || 0));
  link(progress, 'reactor/history', 'История попыток →');
  const account = group(right, 'Активность');
  account.classList.add('activity');
  const standing = link(account, 'top', '');
  standing.className = 'standing';
  symbol(standing, 'top');
  const position = el(standing, 'span', 'Место в общем топе');
  const place = el(standing, 'b', '…');
  const rows = el(account, 'div', '', 'stat-list');
  const monthly = el(rows, 'div', '', 'xp-month');
  symbol(monthly, 'xp');
  el(monthly, 'span', 'За месяц');
  const month = el(monthly, 'b', '…');
  const rank = (k) => api('ranking?metric=life' + k).then((x) => x.mine);
  Promise.all([rank(''), rank('&period=month')])
    .then(([x, y]) => {
      if (!account.isConnected) return;
      position.textContent =
        x?.listed === false ? 'Моё место · видно только мне' : 'Место в общем топе';
      place.textContent = x?.place ? '№' + x.place : '—';
      month.textContent = y?.score != null ? '+' + y.score.toLocaleString('ru-RU') + ' XP' : '—';
    })
    .catch(() => {
      place.textContent = '—';
      month.textContent = '—';
    });
  for (const [key, title, value] of [
    ['days', 'Активных дней', (w.legacyUnknown ? '≥ ' : '') + w.days],
    ['quests', 'Заданий выполнено', w.completed || 0],
    ['achievements', 'Достижений', new Set([...w.grants, ...(w.legacy || [])]).size],
    ['collection', 'Разных предметов', Object.values(w.inventory).filter((x) => x > 0).length],
  ]) {
    const cell = key === 'days' ? el(rows, 'div') : link(rows, key, '');
    symbol(cell, key);
    el(cell, 'span', title);
    el(cell, 'b', String(value));
  }
  const recent = group(right, 'За эту смену');
  recent.classList.add('recent');
  const last = w.grants.at(-1) || w.legacy?.at(-1);
  if (last) {
    const award = el(recent, 'div', '', 'latest');
    symbol(award, 'achievements');
    const caption = el(award, 'div');
    el(caption, 'small', 'Последнее достижение');
    el(caption, 'b', last);
  }
  const available = c.quests.slice(0, 4).filter((_, i) => !w.day.quests.includes(i));
  if (available.length) {
    const goals = el(recent, 'div', '', 'goals');
    for (const task of available) smallAction(goals, 'quests', task, 'next');
  } else p(recent, 'Все задания смены выполнены');
  const shortcuts = el(a, 'div', '', 'profile-links');
  smallAction(shortcuts, 'cat', 'Доверие кота · ' + w.trust);
  smallAction(shortcuts, 'events', 'События · ' + w.events);
  smallAction(shortcuts, 'settings', 'Мои настройки');
  smallAction(shortcuts, 'dress', 'Оформить профиль');
  symbol(
    btn(shortcuts, 'Как это работает', () => tour()),
    'help',
  );
}

function reactorCard(a, w) {
  const b = group(a);
  b.classList.add('launch-core');
  const box = el(b, 'div', '', 'core-info');
  const season = el(box, 'span', c.season, 'season-title');
  symbol(season, 'reactor/top');
  el(box, 'h3', 'Реактор Kr-36');
  if (w?.reactor?.best) {
    const pb = p(box, 'Личный рекорд ');
    el(pb, 'b', w.reactor.best.toLocaleString('ru-RU') + ' очков');
  } else p(box, 'Поймай луч в светлом секторе');
  const actions = el(box, 'div', '', 'core-actions');
  smallAction(actions, 'reactor', 'Играть', 'play');
  link(actions, 'reactor/daily', 'Аномалия дня');
  link(actions, 'reactor/top', 'Зачёт');
}
async function openCore(a, w) {
  const key = turn;
  try {
    const { mountCore } = await import('./reactor.js');
    if (key !== turn) return;
    disposeCore = mountCore(a, {
      call: (path, b) => api('reactor/' + path, b),
      signed: !!w,
      login,
      tab: location.hash.split('/')[1],
      settings: prefs,
      save,
      updated: async () => {
        expired = true;
        const session = token;
        if (!session) return;
        const [user, mail] = await Promise.all([
          api('me').catch(() => null),
          api('inbox').catch(() => null),
        ]);
        if (session !== token || key !== turn) return;
        if (user) me = user;
        if (mail) messages = mail;
      },
      navigate: (t) => go('reactor/' + t),
    });
  } catch {
    p(a, 'Нет связи с реактором.');
    btn(a, 'Повторить', render);
  }
}

let messages,
  request = 0;
async function refresh(msg = '', quiet = false) {
  const cycle = ++request;
  clearTimeout(poll);
  try {
    const [catalog, live, user, mail] = await Promise.all([
      quiet && c && Date.now() - lastCatalog < 120000
        ? c
        : api('catalog').then((x) => {
            lastCatalog = Date.now();
            return x;
          }),
      api('status'),
      token ? api('me') : null,
      token ? api('inbox').catch(() => null) : null,
    ]);
    if (cycle !== request) return;
    const changed =
      !connected ||
      JSON.stringify([
        c,
        status?.twitch,
        status?.event,
        status?.cooldowns,
        status?.effectsAvailable,
        me,
        messages,
      ]) !==
        JSON.stringify([
          catalog,
          live.twitch,
          live.event,
          live.cooldowns,
          live.effectsAvailable,
          user,
          mail,
        ]);
    failures = 0;
    c = catalog;
    status = live;
    me = user;
    messages = mail;
    connected = true;
    weather(c);
    if (quiet) {
      const directoryDue =
        ['home', 'top', 'viewer'].includes(route()) && Date.now() - directoryAt >= 6 * 3600 * 1000;
      if (changed || expired || directoryDue) {
        expired = false;
        preserve();
      }
      return;
    }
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
    failures++;
    connected = false;
    if (error.status === 401 && token) {
      const previous = token;
      token = '';
      lastRanking = null;
      views.clear();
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
  } finally {
    if (cycle === request) schedule();
  }
}
addEventListener('hashchange', () => {
  if ($('notice7').dataset.receipt && !lastAction) notice('');
  $('detail').close();
  if (c) {
    render();
    recall();
  } else if (!restoring) refresh();
  $('main').focus({ preventScroll: true });
  if (!views.has(location.hash)) scrollTo(0, 0);
  schedule();
});
addEventListener('online', () => refresh());
$('cat').onclick = () => cat.send('stretch');
document.querySelector('[data-tour]').onclick = () => tour();
$('reactor-button').onclick = $('hint').onclick = () => {
  if (prefs.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    $('reactor-button').animate([{ scale: '1' }, { scale: '1.075' }, { scale: '1' }], 600);
  play('chime');
  go('reactor');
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
prepareFrame();
restore();
