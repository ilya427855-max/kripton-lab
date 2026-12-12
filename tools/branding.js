import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const target = 'branding/winter/';
const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {});
const page = await browser.newPage();
const exportFile = (f, b) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, b);
};
let list = [];
await page.exposeFunction('save', (name, w, h, url) => {
  const file = name.startsWith('source/') ? name : target + name + '.png';
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  exportFile(file, bytes);
  list.push([file, w + ' × ' + h, bytes.length]);
});
await page.evaluate(
  async (urls) => {
    const [bg, portrait, rig] = await Promise.all(
      urls.map(async (url) => {
        let img = new Image();
        img.src = url;
        await img.decode();
        return img;
      }),
    );
    const c = document.createElement('canvas'),
      ctx = c.getContext('2d');
    const sheet = document.createElement('canvas');
    sheet.width = 1050;
    sheet.height = 1360;
    const d = sheet.getContext('2d');
    d.fillStyle = '#0d1f2b';
    d.fillRect(0, 0, 1050, 1190);
    let n = 0;
    const emit = async (name) => {
      let s = Math.min(330 / c.width, 138 / c.height),
        x = 10 + (n % 3) * 350,
        y = 8 + Math.floor(n / 3) * 170;
      d.drawImage(c, x + (330 - c.width * s) / 2, y, c.width * s, c.height * s);
      d.fillStyle = '#c8feef';
      d.font = '13px Segoe UI';
      d.fillText(name, x + 12, y + 154);
      n++;
      await window.save(name, c.width, c.height, c.toDataURL());
    };
    function init(w, h) {
      c.width = w;
      c.height = h;
      ctx.imageSmoothingQuality = 'high';
    }
    function cover(image) {
      let s = Math.max(c.width / image.width, c.height / image.height);
      ctx.drawImage(
        image,
        (c.width - image.width * s) / 2,
        (c.height - image.height * s) / 2,
        image.width * s,
        image.height * s,
      );
    }
    function text(value, x, y, size, width, color = '#f2fbff', weight = 750) {
      ctx.fillStyle = color;
      ctx.font = weight + ' ' + size + 'px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(value, x, y, width);
    }
    function frame(w, h, r = 14) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#67cecba3';
      ctx.beginPath();
      ctx.roundRect(7, 7, w - 14, h - 14, r);
      ctx.stroke();
      for (let i = 0; i < 2; i++) {
        ctx.fillStyle = '#ffcf86';
        ctx.fillRect(i ? w - 69 : 26, i ? h - 9 : 6, 43, 3);
      }
    }
    init(960, 960);
    cover(rig);
    await emit('source/companion.png');
    for (const [file, w] of [
      ['avatar', 1024],
      ['avatar-360', 360],
      ['avatar-circle', 360],
    ]) {
      init(w, w);
      if (file.endsWith('circle')) {
        ctx.beginPath();
        ctx.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2);
        ctx.clip();
      }
      cover(bg);
      cover(portrait);
      await emit(file);
    }
    for (const [file, w, h, title] of [
      ['profile-banner', 1200, 480, 'KRIPTON LAB'],
      ['profile-wide', 2880, 480, 'KRIPTON LAB'],
      ['offline', 1920, 1080, 'Лаборатория отдыхает'],
      ['obs/starting', 1920, 1080, 'Скоро начнём'],
      ['obs/brb', 1920, 1080, 'Скоро вернусь'],
      ['obs/ending', 1920, 1080, 'До следующего эфира'],
    ]) {
      init(w, h);
      cover(bg);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#02152200');
      g.addColorStop(0.5, '#021522db');
      g.addColorStop(1, '#02152220');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      frame(w, h, 30);
      ctx.shadowBlur = 28;
      ctx.shadowColor = '#032237';
      text(
        h > 500 ? 'K R I P T O N   L A B    /    С Е К Т О Р   № 3 6' : 'С Е К Т О Р   № 3 6',
        w / 2,
        h * 0.42,
        h * 0.033,
        w * 0.6,
        '#94f1e4',
      );
      text(title, w / 2, h * 0.57, h > 500 ? 94 : 66, Math.min(1300, w * 0.58));
      text('─   ✧   ─', w / 2, h * 0.67, h * 0.042, w * 0.5, '#ffcf86');
      await emit(file);
    }
    for (const [type, entries] of [
      [
        'panels',
        {
          about: 'ОБО МНЕ',
          lab: 'ЛАБОРАТОРИЯ',
          rules: 'ПРАВИЛА',
          schedule: 'ЭФИРЫ',
          support: 'ПОДДЕРЖКА',
          commands: 'КОМАНДЫ',
          memes: 'МЕМЫ',
        },
      ],
      [
        'alerts',
        {
          donation: 'Спасибо за поддержку!',
          follow: 'Новый зритель',
          sub: 'Новая подписка',
          gift: 'Подписка в подарок',
          raid: 'Встречаем рейд!',
          bits: 'Спасибо за Bits!',
        },
      ],
    ]) {
      let i = 0;
      for (const [file, label] of Object.entries(entries)) {
        const a = type === 'alerts';
        const w = a ? 560 : 320,
          h = 120;
        init(w, h);
        ctx.beginPath();
        ctx.roundRect(4, 4, w - 8, h - 8, 18);
        ctx.clip();
        cover(bg);
        ctx.fillStyle = '#031b2ddb';
        ctx.fillRect(0, 0, w, h);
        frame(w, h);
        text(Array.from(a ? '♥✦★♢✧◆' : '◎△◇◷♥⌘✧')[i++], 48, 76, 42, 56, '#ffcf86');
        text('K R 3 6    /    ❆', w / 2 + 29, 45, 13, w - 110, '#88e5de');
        text(label, w / 2 + 29, 81, a ? 29 : 21, w - 104);
        await emit(type + '/' + file);
      }
    }
    await window.save('contact-sheet', sheet.width, sheet.height, sheet.toDataURL());
  },
  ['observatory', 'scientist', 'rig'].map(
    (name) =>
      'data:image/png;base64,' +
      fs.readFileSync('branding/master/' + name + '.png').toString('base64'),
  ),
);
await browser.close();
for (const [key, duration] of Object.entries({
  chime: 0.57,
  purr: 1.25,
  rustle: 0.46,
  glass: 0.41,
  tap: 0.17,
})) {
  const rate = 24000,
    n = Math.floor(rate * duration),
    b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  let seed = 36,
    noise = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate,
      f = t / duration,
      s = (x) => Math.sin(2 * Math.PI * x * t);
    seed = (seed * 16807) % 2147483647;
    noise = 0.79 * noise + 0.21 * (seed / 1073741824 - 1);
    const y = {
      chime: 0.45 * s(523) + 0.32 * s(784),
      purr: (0.32 * s(96) + 0.25 * s(120) + noise) * (0.68 + 0.32 * s(24)),
      rustle: noise,
      glass: (0.51 * s(1240) + 0.17 * s(2121)) * Math.exp(-4 * f),
      tap: 0.57 * s(490 - 270 * f) * Math.exp(-4 * f),
    }[key];
    b.writeInt16LE(
      Math.round(14800 * Math.tanh(y) * Math.min(1, 100 * t) * Math.min(1, 5 * (1 - f))),
      44 + i * 2,
    );
  }
  const file = 'source/' + key + '.wav';
  exportFile(file, b);
  list.push([file, duration + ' s', b.length]);
}
fs.writeFileSync(
  'branding/ASSET_MANIFEST.md',
  '# KRIPTON LAB · Сектор №36\n\nОригинальная графика проекта. Мастера в master созданы с помощью OpenAI ImageGen по образу персонажа канала. Компоновка, отдельные слои, текст и синтез звука воспроизводятся командой node tools/branding.js в Windows. Права на использование в рамках проекта у владельца канала. Внешние музыкальные записи не использованы. Segoe UI растрирован системным браузером, файл шрифта не распространяется. WAV PCM 24 кГц моно без циклов. В OBS используются obs и source, в Twitch загружаются avatar-360, profile-banner, offline и panels. Для Donatty предусмотрен alerts/donation. Статус установки в приватном отчёте. Исходное оформление сохранено в защищённой резервной копии.\n\n| Файл | Размер | Байт |\n|---|---|---|\n' +
    list.map((row) => '| ' + row.join(' | ') + ' |').join('\n') +
    '\n',
);
