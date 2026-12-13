import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
const hash = (v) => createHash('sha256').update(v).digest('base64');
const types = ['ChatMessage', 'ChatMessageDeleted', 'UserTimedOut', 'UserBanned', 'ChatCleared'];
const id = (v) => (/^[\w-]{1,90}$/.test(v || '') ? String(v) : '');

const consumed = new Set();
export function echo(text, dir, now = Math.floor(Date.now() / 1000)) {
  const checksum = createHash('sha256').update(text.trim().normalize('NFKC')).digest('hex');
  for (let t = now; t >= now - 15; t--) {
    const key = t + ' ' + checksum;
    if (consumed.has(key)) continue;
    try {
      if (
        readFileSync(join(dir, 'echo-' + (t % 24) + '.txt'), 'utf8')
          .split(/\r?\n/)
          .includes(key)
      ) {
        consumed.add(key);
        if (consumed.size > 32) consumed.delete(consumed.values().next().value);
        return true;
      }
    } catch {}
  }
  return false;
}
export function present(
  type,
  data,
  settings = {},
  isEcho = (v) => echo(v, join(process.env.LOCALAPPDATA, 'KriptonLab', 'stream')),
) {
  if (
    data.isTest ||
    data.isFromSharedChatGuest ||
    (data.broadcaster?.login && String(data.broadcaster.login).toLowerCase() !== 'kriptonilya36')
  )
    return;
  const m = data.message && typeof data.message === 'object' ? data.message : data;
  const uid = id(data.targetUser?.id || m.userId || m.user?.id || data.userId || data.user?.id);
  if (type === 'ChatMessageDeleted')
    return { remove: id(m.msgId || m.messageId || m.targetMsgId || m.id) || '*' };
  if (['UserTimedOut', 'UserBanned'].includes(type)) return uid ? { ban: uid } : { remove: '*' };
  if (type === 'ChatCleared') return { remove: '*' };
  if (type !== 'ChatMessage') return;
  const login = String(
    m.username ||
      m.userName ||
      m.user?.login ||
      data.user?.login ||
      m.user?.name ||
      data.user?.name ||
      '',
  ).toLowerCase();
  const key = id(m.msgId || m.messageId || m.id);
  const raw = m.text ?? m.message;
  const text = typeof raw === 'string' ? raw.trim().slice(0, 600) : '';
  if (
    !key ||
    !uid ||
    !text ||
    !/^[a-z0-9_]{1,25}$/.test(login) ||
    (!settings.commands && text.startsWith('!')) ||
    (!settings.bots && login === 'kriptonilya36' && isEcho(text)) ||
    (!settings.bots && /^(nightbot|streamelements|wizebot|streamlabs|moobot|fossabot)$/.test(login))
  )
    return;
  const icons = Object.create(null);
  for (const x of (Array.isArray(m.emotes) ? m.emotes : []).slice(0, 32)) {
    const name = x.name || x.Name,
      ref = id(
        x.id ||
          x.emoteId ||
          /^https:\/\/static-cdn\.jtvnw\.net\/emoticons\/v[12]\/([\w-]+)\//.exec(
            x.ImageUrl || x.imageUrl || '',
          )?.[1],
      );
    if (ref && typeof name === 'string' && /^\S{1,48}$/.test(name)) icons[name] = ref;
  }
  const parts = text.split(/(\s+)/u).map((v) => (Object.hasOwn(icons, v) ? [icons[v], v] : v));
  const avatar = String(m.profileImageUrl || data.user?.profileImageUrl || '');
  return {
    key,
    uid,
    owner: login === 'kriptonilya36' && !text.startsWith('!'),
    name: String(
      m.displayName || m.user?.display || data.user?.display || m.user?.name || login,
    ).slice(0, 32),
    parts,
    at: Date.now(),
    badge: settings.badges ? (m.isModerator ? '◆' : m.isSubscriber ? '★' : '') : '',
    avatar: settings.avatars && avatar.startsWith('https://static-cdn.jtvnw.net/') ? avatar : '',
  };
}

export function chatFilter() {
  const seen = new Set();
  return (type, data, settings, isEcho) => {
    if (type === 'ChatMessage') {
      const message = typeof data.message === 'object' && data.message ? data.message : data;
      const key = id(message.msgId || message.messageId || message.id);
      // Remember suppressed IDs too. Retried echoes must not escape a consumed fingerprint.
      if (!key || seen.has(key)) return;
      seen.add(key);
      if (seen.size > 512) seen.delete(seen.values().next().value);
    }
    return present(type, data, settings, isEcho);
  };
}
export function subscribe(send, settings) {
  const state = { ready: false },
    filter = chatFilter();
  let reset = 1000;
  function open() {
    let s, watchdog, heartbeat;
    const retry = () => {
      state.ready = false;
      send({ remove: '*' });
      clearTimeout(watchdog);
      clearInterval(heartbeat);
      setTimeout(open, reset);
      reset = Math.min(30000, reset * 2);
    };
    try {
      const file =
        process.env.KR36_BOT_PATH ||
        join(process.env.USERPROFILE, 'Desktop', 'Бот стример', 'Streamer.bot.exe');
      const cfg = JSON.parse(
        readFileSync(join(dirname(file), 'data', 'settings.json'), 'utf8').replace(/^\uFEFF/, ''),
      ).websockets;
      if (!cfg.authPassword) throw Error();
      s = new WebSocket('ws://127.0.0.1:8080/');
      const call = (request, args = {}) =>
        s.send(JSON.stringify({ request, id: request, ...args }));
      watchdog = setTimeout(() => s.close(), 9000);
      s.onclose = retry;
      s.onerror = () => s.close();
      s.onmessage = ({ data }) => {
        try {
          const x = JSON.parse(data);
          if (x.request === 'Hello') {
            const { salt, challenge } = x.authentication;
            call('Authenticate', {
              authentication: hash(hash(cfg.authPassword + salt) + challenge),
            });
            return;
          }
          if (x.status === 'error') return s.close();
          if (x.id === 'Authenticate') call('GetBroadcaster');
          if (x.id === 'GetBroadcaster') {
            if (x.platforms?.twitch?.broadcastUserName !== 'kriptonilya36') return s.close();
            call('Subscribe', { events: { Twitch: types } });
          }
          if (x.id === 'Subscribe' && x.status === 'ok') {
            state.ready = true;
            clearTimeout(watchdog);
            reset = 1000;
            heartbeat = setInterval(() => {
              call('GetInfo');
              watchdog = setTimeout(() => s.close(), 9000);
            }, 18000);
          }
          if (x.id === 'GetInfo') clearTimeout(watchdog);
          if (
            Date.parse(x.data?.createdAt) < Date.now() - 12000 ||
            !state.ready ||
            x.event?.source !== 'Twitch' ||
            !types.includes(x.event.type)
          )
            return;
          const p = filter(x.event.type, x.data, settings());
          if (p) send(p);
        } catch {
          s.close();
        }
      };
    } catch {
      retry();
    }
  }
  open();
  return state;
}
