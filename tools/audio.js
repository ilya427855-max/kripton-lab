import { readFileSync, writeFileSync } from 'node:fs';
const raw = Buffer.from(readFileSync(0, 'utf8').trim(), 'base64');
const rate = 22050,
  n = rate * 6,
  b = Buffer.alloc(44 + n * 2);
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
let peak = 1;
for (let i = 0; i < raw.length; i += 2) peak = Math.max(peak, Math.abs(raw.readInt16LE(i)));
if (peak < 100) throw Error('No speech');
for (let i = 0; i < n; i++) {
  const j = i - 16000;
  const v = j >= 0 && j * 2 < raw.length ? raw.readInt16LE(j * 2) / peak : 0;
  const gain = Math.min(1, i / 5000, (n - i) / 6000);
  b.writeInt16LE(Math.round(gain * (v * 13500 + (Math.random() - 0.5) * 800)), 44 + i * 2);
}
writeFileSync(process.argv[2], b, { flag: 'wx' });
