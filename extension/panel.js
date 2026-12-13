import { mountCore } from './reactor.js';
const ext = window.Twitch?.ext;
let token = '',
  linked = false,
  dispose;
async function call(path, b) {
  const headers = {};
  if (linked) headers.Authorization = 'Extension ' + token;
  if (b) headers['Content-Type'] = 'application/json';
  const r = await fetch('https://kripton-lab-admin.ilya427855.workers.dev/v7/reactor/' + path, {
    method: b ? 'POST' : 'GET',
    headers,
    body: b ? JSON.stringify(b) : undefined,
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  });
  if (!r.ok && linked && path === 'state' && [401, 503].includes(r.status)) {
    const guest = await fetch('https://kripton-lab-admin.ilya427855.workers.dev/v7/reactor/state', {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (guest.ok) return { ...(await guest.json()), allowed: false };
  }
  if (!r.ok) throw Error('Offline');
  return r.json();
}
const settings = { sound: false, volume: 0.12, fx: 0.75 };
try {
  settings.snow = localStorage.getItem('rx-snow') === 'on';
} catch {}
function show() {
  dispose?.();
  dispose = mountCore(document.getElementById('game'), {
    compact: true,
    settings,
    signed: linked,
    call,
    save: () => {
      try {
        localStorage.setItem('rx-snow', settings.snow ? 'on' : 'off');
      } catch {}
    },
    login: ext ? () => ext.actions.requestIdShare() : null,
  });
}
if (ext) {
  let identity = '';
  ext.onAuthorized((auth) => {
    token = auth.token;
    const next = ext.viewer?.id || '';
    linked = !!next && !!token;
    if (identity !== next || !dispose) {
      identity = next;
      show();
    }
  });
  ext.onVisibilityChanged((value) =>
    document.dispatchEvent(new CustomEvent('rxvisible', { detail: value })),
  );
}
if (!dispose) show();
