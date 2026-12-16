import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './db.js';
import { api, site } from '../admin/v7.js';
import { config } from '../admin/economy.js';

test('public attempt information excludes outcome names, payouts and weights', async () => {
  const DB = fixture();
  const env = { DB, TWITCH_OWNER_ID: '1', ADMIN_ORIGIN: 'https://local.invalid' };
  const url = new URL('/v7/catalog', env.ADMIN_ORIGIN);
  const reply = await api(new Request(url, { headers: { Origin: site } }), env, url, 1797010000);
  assert.equal(reply.status, 200);
  const publicData = await reply.json();
  const rules = await config(DB);
  const fields = ['cooldown_seconds', 'cost_xp', 'daily_cap', 'min_balance_xp'];
  for (const kind of ['capsule', 'experiment']) {
    assert.deepEqual(Object.keys(publicData[kind]).sort(), fields);
    for (const key of fields) assert.equal(publicData[kind][key], rules[kind][key]);
    assert.equal(rules[kind].outcomes.length, 12);
    for (const row of rules[kind].outcomes) assert(!JSON.stringify(publicData).includes(row.name));
  }
  assert.doesNotMatch(
    JSON.stringify(publicData),
    /weight_bps|payout_xp|"outcomes"|вероятност|шанс/iu,
  );
});
