// Offline only. Real elapsed time, no network, no Twitch.
import { fixture } from './db.js';
import { config, reconcile } from '../admin/economy.js';
import { chat } from '../admin/stream.js';
import { Cat } from '../source/companion.js';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
const db = fixture(100),
  c = await config(db),
  cat = new Cat(0),
  start = performance.now();
let total = 0,
  peak = 0,
  errors = 0,
  last = -60;
const duration = Number(process.argv[2] || 7200);
for (;;) {
  const elapsed = (performance.now() - start) / 1000;
  const t = Math.floor(Date.now() / 1000);
  for (let j = 0; j < 25; j++) {
    const uid = String(1 + (total % 100)),
      event = crypto.randomUUID(),
      b = { uid, login: 'viewer' + uid, event, type: 'chat', qualified: total % 179 === 0 };
    try {
      await chat({ DB: db }, b, t, c);
    } catch (e) {
      if (!['COOLDOWN', 'LIMIT'].includes(e.code)) throw e;
      errors++;
    }
    assert.deepEqual(await chat({ DB: db }, b, t, c), {});
    cat.send(total % 120 === 0 ? 'raid' : 'chat', elapsed * 1000, 1700, event);
    peak = Math.max(peak, cat.queue.length);
    assert.ok(peak <= 8);
    total++;
  }
  cat.pose(elapsed * 1000);
  if (elapsed >= last + 60 || elapsed >= duration) {
    last = elapsed;
    const drift = await reconcile(db);
    assert.equal(drift, 0);
    // Emulate the actual retention cycle on an accelerated isolated dataset.
    db.db.prepare('DELETE FROM v7_seen WHERE expires<?').run(t + 604800 - 120);
    global.gc?.();
    console.log(
      JSON.stringify({
        elapsed,
        at: new Date(),
        total,
        peak,
        drift,
        limited: errors,
        heap: process.memoryUsage().heapUsed,
        rss: process.memoryUsage().rss,
      }),
    );
  }
  if (elapsed >= duration) break;
  await delay(1000);
}
