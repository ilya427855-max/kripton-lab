'use strict';
/* The seasonal theme never writes to Firebase. Preferences are local only. */
(() => {
  const KEY = 'kripton_lab_theme_v1';
  const SNOW_KEY = 'kripton_lab_snow_v2';
  const snowModes = new Set(['full','calm','off']);
  let snow = 'full';
  try { const saved = localStorage.getItem(SNOW_KEY); if (snowModes.has(saved)) snow = saved; } catch {}
  document.documentElement.dataset.kr36Snow = snow;
  const START = Date.parse('2026-12-01T00:00:00+03:00');
  const NEW_YEAR = Date.parse('2027-01-01T00:00:00+03:00');
  const END = Date.parse('2027-01-15T00:00:00+03:00');
  const allowed = new Set(['auto','winter','standard']);
  let preference = 'auto';
  try { const saved = localStorage.getItem(KEY); if (allowed.has(saved)) preference = saved; } catch {}
  const modeAt = now => preference === 'auto' ? (now >= START && now < END ? 'winter' : 'standard') : preference;
  const setTheme = now => { document.documentElement.dataset.kr36Theme = modeAt(now); };
  setTheme(Date.now());
  function initialize() {
    const panel = document.getElementById('kr36-season');
    const select = document.getElementById('kr36-theme-select');
    const title = document.getElementById('kr36-season-title');
    const snowSelect = document.getElementById('kr36-snow-select');
    if (snowSelect) {
      snowSelect.value = snow;
      snowSelect.addEventListener('change', () => {
        if (!snowModes.has(snowSelect.value)) return;
        snow = snowSelect.value;
        document.documentElement.dataset.kr36Snow = snow;
        try { localStorage.setItem(SNOW_KEY, snow); } catch {}
      });
    }
    const time = document.getElementById('kr36-season-time');
    const kicker = document.getElementById('kr36-season-kicker');
    if (!panel || !select || !title || !time || !kicker) return;
    select.value = preference;
    function refresh() {
      const now = Date.now(), mode = modeAt(now);
      setTheme(now);
      kicker.textContent = mode === 'winter' ? 'ЗИМНИЙ ПРОТОКОЛ / 2026–2027' : 'НАСТРОЙКИ ТЕРМИНАЛА';
      title.textContent = mode === 'winter' ? 'FROST PROTOCOL · Полярный сектор 36' : 'Стандартный режим лаборатории';
      if (mode !== 'winter') { time.textContent = 'Выбери оформление. Прогресс и награды не изменятся.'; return; }
      if (now < NEW_YEAR) {
        const minutes = Math.max(0, Math.ceil((NEW_YEAR-now)/60000));
        const days = Math.floor(minutes/1440), hours = Math.floor(minutes%1440/60), mins = minutes%60;
        time.textContent = 'До 2027 года: ' + days + ' д. ' + hours + ' ч. ' + mins + ' мин. · МСК';
      } else if (now < END) {
        time.textContent = 'С Новым 2027 годом! Автоматическая зимняя тема до 14 января включительно.';
      } else { time.textContent = 'Зимняя тема включена вручную.'; }
    }
    select.addEventListener('change', () => {
      if (!allowed.has(select.value)) return;
      preference = select.value;
      try { localStorage.setItem(KEY, preference); } catch {}
      refresh();
    });
    refresh(); panel.hidden = false;
    let timer = setInterval(refresh,60000);
    window.addEventListener('pagehide', () => clearInterval(timer));
    window.addEventListener('pageshow', () => { clearInterval(timer); refresh(); timer = setInterval(refresh,60000); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, {once:true});
  else initialize();
})();
