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
        if (q.status === 'uncertain' && x.role === 'owner')
          button(
            (q.preview ? 'Закрыть неподтверждённый предпросмотр · ' : 'Возврат · ') +
              q.kind +
              ' · ' +
              q.id,
            () => call(q.preview ? 'closePreview' : 'refund', { id: q.id }),
          );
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
