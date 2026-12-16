// Single vector vocabulary for navigation, account details and scoreboards.
const paths = {
  profile: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  achievements:
    'M18 8a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM8 13l-3 8 5-2 2 3 2-3 5 2-3-8M10 8l1.3 1.4 3-3',
  collection: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7 4.9l9 5',
  quests:
    'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 2h8v5H8zM8 14l3 3 5-6',
  history: 'M3 5v5h5M3.8 9A9 9 0 1 1 4 16M12 7v5l3 2',
  dress: 'M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0Z',
  capsule:
    'M19.5 4.5a5.7 5.7 0 0 0-8 0l-7 7a5.7 5.7 0 0 0 8 8l7-7a5.7 5.7 0 0 0 0-8M8 8l8 8M14 7l1-1',
  experiment: 'M9 3h6m-5 0v6L3.7 19A1.4 1.4 0 0 0 5 21h14a1.4 1.4 0 0 0 1.3-2L14 9V3M7 14h10',
  cat: 'M4 6l5 3a12 12 0 0 1 6 0l5-3v10c-1 3-4 5-8 5s-7-2-8-5zM8.5 13.5v.8M15.5 13.5v.8M11 16.4l1 1 1-1',
  craft: 'm5 5 7-3 7 3v8l-7 4-7-4zM5 5l7 4 7-4M12 9v8M3 17l9 5 9-5',
  reactor: 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l8-8m-3 3V3m0 4h4',
  top: 'M7 4h10v5a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4M17 5h4v2a4 4 0 0 1-4 4M12 14v6m-5 1h10',
  'reactor/top': 'M2 12h5l3-9 4 18 3-9h5',
  xp: 'M14 2 4 14h7l-1 8 10-12h-7l1-8Z',
  kr: 'M2 9l4-6h12l4 6-10 12L2 9ZM2 9h20M9 9l3 12 3-12-3-6z',
  rep: 'M12 2l3 6.6 7 1-5.1 5 1.2 7L12 18l-6.2 3.6 1.2-7-5-5 7-1z',
  days: 'M4 5h16q1 0 1 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 1-2ZM3 10h18M7 3v4M17 3v4M8 15h2m4 0h2',
  combo: 'M12 2 5 10l7 12 7-12-7-8Zm-7 8h14M12 2v20',
  events: 'M13 2 9 10l-5 5 8 7 8-7-4-6-2 5-2-1 1-11Z',
  next: 'M9 5l7 7-7 7',
  play: 'M7 4l13 8-13 8z',
  crown: 'M3 6l5 5 4-8 4 8 5-5-2 11H5L3 6ZM6 21h12',
  support: 'M12 21 3 12a5.7 5.7 0 0 1 8-8l1 1 1-1a5.7 5.7 0 0 1 8 8z',
  twitch: 'M4 3h17v12l-6 6h-4l-3 2v-2H4zM11 8v5m5-5v5',
  help: 'M21.5 12A9.5 9.5 0 1 1 2.5 12 9.5 9.5 0 1 1 21.5 12zM9 9a3 3 0 1 1 5 2.2q-2 1.6-2 2.8m0 3v.2',
  privacy: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM8 12l3 3 5-6',
  refresh: 'M20 5v5h-5M4 19v-5h5M20 10A8 8 0 0 0 5 8m-1 6a8 8 0 0 0 15 2',
  settings:
    'M4 8H2V6h2l1-2 3 1 2-1V2h4v2l2 1 3-1 2 3-2 2 1 2h2v3h-2l-1 2 2 2-2 3-3-1-2 1v1h-4v-2l-2-1-3 1-2-3 2-2-1-2H2v-3h2Z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  snow: 'M12 2v20M3.4 7l17.2 10M3.4 17 20.6 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4m10 14-1-4 4-1M7 19l1-4-4-1M17 5l-1 4 4 1',
  search: 'M17 10a7 7 0 1 0-14 0 7 7 0 0 0 14 0Zm-2 5 6 6',
  close: 'M6 6l12 12M18 6 6 18',
};
export function symbol(parent, name, after = false) {
  if (!paths[name] || !parent) return;
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('line-icon', 'line-' + name.replace('/', '-'));
  path.setAttribute('d', paths[name]);
  svg.append(path);
  if (after) parent.append(svg);
  else parent.prepend(svg);
}
export function prepareFrame() {
  const controls = document.querySelectorAll('footer a,footer button');
  controls.forEach((item, i) =>
    symbol(item, ['privacy', 'twitch', 'help', 'support', 'refresh'][i]),
  );
  for (const [selector, key] of [
    ['.userbar a[href="#settings"]', 'settings'],
    ['#weather', 'snow'],
  ]) {
    const item = document.querySelector(selector);
    if (item) {
      item.replaceChildren();
      symbol(item, key);
    }
  }
}
// Hue classes are stable for each handle, even if the image URL is missing or unavailable.
export function initials(element, login) {
  let hue = 0;
  for (const code of login) hue = (hue * 31 + code.charCodeAt(0)) % 6;
  element.dataset.tone = String(hue);
  element.setAttribute('aria-hidden', 'true');
}
