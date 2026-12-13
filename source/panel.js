export function panel(parent, api) {
  const box = document.createElement('details');
  parent.append(box);
  function add(tag, text, at = box) {
    const a = document.createElement(tag);
    a.textContent = text;
    at.append(a);
    return a;
  }
  add('summary', 'Управление сектором');
  const status = add('p', ''),
    content = add('div', '');
  const call = (op, params = {}) => api('admin', { op, ...params });
  function button(text, run, at = content) {
    const b = add('button', text, at);
    b.onclick = async () => {
      b.disabled = true;
      try {
        const value = await run();
        if (value) status.textContent = JSON.stringify(value);
      } catch (e) {
        status.textContent = e.message;
      } finally {
        b.disabled = false;
      }
    };
  }
  function field(name, type = 'text', value = '') {
    const l = add('label', name + ' ', content),
      input = add('input', '', l);
    input.type = type;
    input.value = value;
    return input;
  }
  async function refresh() {
    const x = await call('status'),
      { v, stop, frozen, ...c } = x.config;
    content.replaceChildren();
    add(
      'h3',
      'V' + x.release + ' · D1 ' + x.schema + ' · Конфигурация ' + v + ' · ' + x.role,
      content,
    );
    add(
      'p',
      'Twitch ' +
        (x.twitch?.verified ? (x.twitch.live ? 'в эфире' : 'офлайн') : 'нет данных') +
        ' · Бот ' +
        x.bot +
        ' · OBS ' +
        x.obs +
        ' · Очередь ' +
        x.queue +
        ' · Расхождения ' +
        x.drift +
        ' · Блокировка ' +
        frozen,
      content,
    );
    add(
      'p',
      'Streamer.bot · ' +
        (x.botRelease || 'нет связи') +
        ' · Развёртывание ' +
        (x.deployment || 'неизвестно') +
        ' · ' +
        (x.build || ''),
      content,
    );
    button('Обновить', refresh);
    const rx = add('details', '', content);
    add('summary', 'Реактор', rx);
    const area = add('div', '', rx);
    async function load() {
      const { stats, policy, runs, active, resources, seasons, faults } = await call('reactor');
      area.replaceChildren();
      add(
        'p',
        'Сегодня · ' +
          resources.games +
          ' попыток · ' +
          resources.bytes +
          ' байт итогов · на проверке ' +
          resources.reviews,
        area,
      );
      add('p', 'Активные сеансы · ' + active.length + (active.length === 100 ? '+' : ''), area);
      for (const x of active)
        add(
          'p',
          x.source +
            ' · ' +
            ['Штатный', 'Форсаж', 'Критический'][x.mode] +
            ' · этап ' +
            (x.seq + 1) +
            ' · до ' +
            new Date(x.expires).toLocaleTimeString(),
          area,
        );
      if (faults.length)
        add('p', 'Истекло за последние сутки · ' + faults.reduce((s, x) => s + x.n, 0), area);
      if (seasons.length)
        add('p', 'Закрытые сезоны · ' + seasons.map((x) => x.period).join(', '), area);
      add(
        'p',
        stats
          .map((x) => x.status + ' · ' + x.games + ' игр · ' + x.players + ' игроков')
          .join(' / ') || 'Пока нет попыток',
        area,
      );
      const reason = add('input', '', area);
      reason.placeholder = 'Причина изменения';
      const change = async (data) => {
        await call('reactor', { ...data, reason: reason.value, rev: policy.rev });
        await load();
      };
      const values = { ...policy };
      for (const [k, name] of Object.entries({
        enabled: 'Рейтинговый доступ',
        rewards: 'Награды',
        collective: 'Общее ядро',
        cosmetic: 'Оболочки',
        alerts: 'Карточки эфира',
        m0: 'Штатный',
        m1: 'Форсаж',
        m2: 'Критический',
      })) {
        const l = add('label', name, area),
          i = add('input', '', l);
        i.type = 'checkbox';
        const bit = k.length === 2 ? 1 << Number(k[1]) : 0;
        i.checked = bit ? !!(values.modes & bit) : !!values[k];
        i.onchange = () => {
          if (bit) values.modes ^= bit;
          else values[k] = Number(i.checked);
        };
      }
      button('Сохранить правила доступа', () => change({ ...values, action: 'policy' }), area);
      for (const x of runs) {
        const row = add(
          'p',
          new Date(x.at * 1000).toLocaleString() +
            ' · ' +
            x.status +
            ' · ' +
            x.score +
            ' / ×' +
            x.combo,
          area,
        );
        if (x.status !== 'practice')
          for (const action of ['valid', 'excluded'])
            if (x.status !== action)
              button(
                action === 'valid' ? 'Восстановить зачёт' : 'Исключить',
                () => change({ id: x.id, action }),
                row,
              );
      }
    }
    rx.ontoggle = () => {
      if (rx.open) load().catch((e) => (status.textContent = e.message));
    };
    if (x.role !== 'reader') {
      for (const [op, text] of Object.entries({
        safe: 'Безопасный режим',
        stop: 'Стоп всем эффектам',
        skip: 'Пропустить текущий эффект',
        mute: c.overlay.mute ? 'Разрешить звук' : 'Выключить звук',
        hold: c.overlay.pause ? 'Возобновить оверлей' : 'Пауза оверлея',
        pause: 'Пауза события',
        resume: 'Продолжить',
        cancel: 'Завершить без новых вкладов',
      }))
        button(text, async () => {
          await call(op);
          await refresh();
        });
      const event = add('select', '', content);
      event.setAttribute('aria-label', 'Событие');
      c.events.forEach((e, i) => (add('option', e.name, event).value = i));
      const time = field('Старт по местному времени, пусто для запуска сейчас', 'datetime-local');
      button('Запланировать', () =>
        call('schedule', {
          kind: +event.value,
          start: Math.floor((Date.parse(time.value) || Date.now()) / 1000),
        }),
      );
      add('h4', 'Проверка OBS без списаний', content);
      for (const e of c.effects) button(e.name, () => call('preview', { effect: e.id }));
      for (const q of x.pending)
        if (q.status === 'uncertain' && x.role === 'owner') {
          const when = new Date(q.at * 1000).toLocaleString('ru-RU');
          const label =
            (c.effects.find((e) => e.id === q.kind)?.name || q.kind) +
            ' · ' +
            when +
            ' · ' +
            q.duration +
            ' с · ' +
            q.cost +
            ' Kr-36';
          add('p', label, content);
          if (q.preview) {
            button('Закрыть неподтверждённый предпросмотр', async () => {
              await call('closePreview', { id: q.id });
              await refresh();
            });
            continue;
          }
          const evidence = field(
            'Основание подтверждения полного показа, без ссылок и личных данных',
          );
          evidence.maxLength = 200;
          button('Подтвердить полный показ', async () => {
            if (evidence.value.trim().length < 12)
              throw Error(
                'Укажи, по чему проверен полный показ. Если доказательств нет, оставь вопрос открытым.',
              );
            if (!window.confirm('Проверен весь показ ' + label + '? Возврата не будет.')) return;
            await call('confirmDelivery', {
              id: q.id,
              confirm: q.id,
              evidence: evidence.value.trim(),
            });
            await refresh();
          });
          button('Возврат', async () => {
            if (
              !window.confirm('Подтверждаешь отсутствие полного показа и возврат за ' + label + '?')
            )
              return;
            await call('refund', { id: q.id });
            await refresh();
          });
        }
    }
    const target = field('Ник или ID'),
      viewer = add('div', '', content);
    button('Открыть досье', async () => {
      const u = await call('find', { target: target.value.trim().toLowerCase() });
      viewer.replaceChildren();
      add('p', JSON.stringify(u), viewer);
      if (x.role === 'reader') return;
      const reason = field('Основание');
      button(
        u.banned ? 'Разрешить игру' : 'Ограничить игру',
        () => call('ban', { uid: u.uid, banned: !u.banned, reason: reason.value }),
        viewer,
      );
      if (x.role !== 'owner') return;
      const xp = field('Изменение XP', 'number', 0),
        kr = field('Изменение Kr-36', 'number', 0);
      button(
        'Предпросмотр',
        async () => {
          const request = {
            uid: u.uid,
            id: crypto.randomUUID(),
            arg: { xp: +xp.value, kr: +kr.value, reason: reason.value, rev: u.rev },
          };
          const estimate = await call('estimate', request);
          button(
            'Подтвердить · ' + u.login + ' → ' + estimate.xp + ' XP / ' + estimate.kr + ' Kr-36',
            async () => {
              const receipt = await call('adjust', { ...request, confirm: estimate.confirm });
              await refresh();
              return receipt;
            },
            viewer,
          );
        },
        viewer,
      );
    });
    if (x.role === 'owner') {
      add('h4', 'Версии и правила', content);
      const editor = add('textarea', JSON.stringify(x.draft || c, null, 2), content);
      editor.rows = 20;
      editor.style.width = '100%';
      editor.setAttribute('aria-label', 'Конфигурация JSON');
      button('Проверить и сохранить черновик', () =>
        call('draft', { config: JSON.parse(editor.value) }),
      );
      button('Опубликовать проверенный черновик', () =>
        call('publish', { config: JSON.parse(editor.value) }),
      );
      for (const old of x.versions.filter((y) => y.v !== v))
        button('Вернуть v' + old.v, () => call('rollback', { v: old.v }));
    }
    add('h4', 'Экономика, очередь и аудит', content);
    for (const entry of [x.analytics, ...x.pending, ...x.audit])
      add('p', JSON.stringify(entry), content);
  }
  box.ontoggle = () => {
    if (box.open) refresh().catch((e) => (status.textContent = e.message));
  };
}
