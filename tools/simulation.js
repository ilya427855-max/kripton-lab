import { defaults as c, level, outcome } from '../admin/catalog.js';
let seed = 3607;
const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
for (const [name, active, chats, pets, tries] of [
  ['low', 0.25, 2, 1, 0],
  ['medium', 0.65, 6, 2, 1],
  ['high', 0.95, 12, 3, 3],
]) {
  const users = Array.from({ length: 10000 }, () => ({ xp: 250, life: 250, days: 0, kr: 0 }));
  let emitted = 0,
    spent = 0,
    effects = 0;
  for (let day = 1; day <= 365; day++) {
    for (const u of users) {
      if (rng() > active) continue;
      u.days++;
      const event = rng() < 0.2;
      const daily =
        10 +
        5 * chats +
        4 * pets +
        4 * Math.min(3, Math.ceil(chats / 2)) +
        (u.days >= 20 ? 10 : 0) +
        15 +
        (event ? 30 : 0);
      u.xp += daily;
      u.life += daily;
      emitted += daily;
      if (u.days % 3 === 0) u.kr++;
      if (u.kr >= 2 && rng() < 0.14) {
        effects++;
        u.kr -= 2;
      }
      function risk(g) {
        if (u.xp < g.min_balance_xp) return;
        const payout = outcome(g, Math.floor(rng() * 10000)).payout_xp;
        emitted += payout;
        spent += g.cost_xp;
        u.xp += payout - g.cost_xp;
        u.life += Math.max(0, payout - g.cost_xp);
      }
      for (let i = 0; i < tries; i++) risk(c.capsule);
      if (rng() < active) risk(c.experiment);
    }
    if ([30, 90, 180, 365].includes(day)) {
      const sorted = (k) => users.map((x) => x[k]).sort((a, b) => a - b);
      const xp = sorted('xp');
      console.log(
        JSON.stringify({
          name,
          day,
          emitted,
          spent,
          net: emitted - spent,
          p: [xp[1000], xp[5000], xp[9000]],
          level: level(sorted('life')[5000]),
          below250: xp.filter((x) => x < 250).length,
          zero: xp.filter((x) => !x).length,
          kr: sorted('kr')[5000],
          effectDemand: effects,
        }),
      );
    }
  }
}
