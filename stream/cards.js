const node = document.querySelector('#chat'),
  cache = new Map();
let last = 0,
  rate = 0;
export function empty() {
  for (const x of cache.values()) {
    clearTimeout(x.timer);
    x.remove();
  }
  cache.clear();
}
function remove(key) {
  const x = cache.get(key);
  if (x) {
    clearTimeout(x.timer);
    x.remove();
    cache.delete(key);
  }
}
export function receive(p, s) {
  if (p.remove === '*') return empty();
  if (p.ban) {
    for (const [key, x] of cache) if (x.dataset.uid === p.ban) remove(key);
    return;
  }
  if (p.remove) return remove(p.remove);
  if (cache.has(p.key) || Date.now() - p.at > 5000) return;
  if (Date.now() - last >= 1000) {
    last = Date.now();
    rate = 0;
  }
  if (++rate > 16) return;
  if (cache.size >= 7) remove(cache.keys().next().value);
  const x = document.createElement('article');
  cache.set(p.key, x);
  x.dataset.uid = p.uid;
  const strong = document.createElement('strong');
  strong.textContent =
    (s.timestamps ? new Date(p.at).toLocaleTimeString('ru-RU') + '  ' : '') +
    p.badge +
    ' ' +
    p.name +
    '  ';
  if (p.avatar) {
    const img = new Image();
    img.src = p.avatar;
    img.alt = '';
    x.append(img);
  }
  x.append(strong);
  for (const part of p.parts)
    if (typeof part === 'string') x.append(part);
    else {
      const img = new Image();
      img.alt = part[1];
      img.src =
        'https://static-cdn.jtvnw.net/emoticons/v2/' +
        encodeURIComponent(part[0]) +
        '/default/dark/2.0';
      img.onerror = () => img.replaceWith(document.createTextNode(part[1]));
      x.append(img);
    }
  node.style.flexDirection = s.reverse ? 'column-reverse' : 'column';
  node.style.gap = s.spacing + 'px';
  x.style.backgroundColor = 'rgba(10,27,38,' + s.opacity + ')';
  x.style.fontSize = s.fontSize + 'px';
  x.style.webkitLineClamp = s.lines;
  node.append(x);
  while (node.scrollHeight > node.clientHeight && cache.size > 1) remove(cache.keys().next().value);
  x.timer = setTimeout(() => {
    x.classList.add('hide');
    x.timer = setTimeout(() => remove(p.key), 210);
  }, s.chatSeconds * 1000);
}
