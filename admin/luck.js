// Signed XP changes. Entry itself costs zero. Never import this module in a browser.
export const luckEdition = 'luck20-v1';
// The owner approved an edition of the two offers on existing configuration v2.
// Read it in memory. Do not edit that historic row, old receipts, drafts or balances.
// New versions have explicit terms. A rollback to the stored paid v2 uses its original terms.
export function effectiveAttempts(stored, version) {
  if (
    stored.attemptEdition ||
    version !== 2 ||
    stored.capsule?.cost_xp !== 100 ||
    stored.experiment?.cost_xp !== 30 ||
    stored.capsule.min_balance_xp !== 250 ||
    stored.experiment.min_balance_xp !== 250
  )
    return stored;
  return luckPreset(stored);
}
const rules = {
  capsule: {
    amounts: [-200, -90, -40, -15, -5, 0, 15, 40, 90, 180, 550, 1500],
    weights: [80, 280, 760, 1380, 1560, 1015, 2100, 1580, 830, 315, 80, 20],
  },
  experiment: {
    amounts: [-250, -120, -60, -30, -10, 0, 20, 45, 100, 250, 750, 2000],
    weights: [100, 365, 850, 1360, 1530, 1080, 1900, 1570, 810, 330, 85, 20],
  },
};
export const maximumLoss = (kind) => -rules[kind].amounts[0];
export function exactLuck(g, kind) {
  const terms = rules[kind];
  return (
    g.cost_xp === 0 &&
    g.min_balance_xp >= 250 &&
    g.outcomes.length === terms.weights.length &&
    g.outcomes.every(
      (item, i) => item.payout_xp === terms.amounts[i] && item.weight_bps === terms.weights[i],
    )
  );
}
// An owner-only draft editor uses this pure transform. It cannot publish or overwrite settings.
export function luckPreset(previous) {
  const next = structuredClone(previous);
  next.attemptEdition = luckEdition;
  for (const kind of ['capsule', 'experiment']) {
    const g = next[kind],
      terms = rules[kind];
    g.cost_xp = 0;
    g.min_balance_xp = 250;
    g.outcomes.forEach((o, i) => {
      o.weight_bps = terms.weights[i];
      o.payout_xp = terms.amounts[i];
    });
  }
  return next;
}
export function attemptSummary(kind, g) {
  const { cost_xp, min_balance_xp, cooldown_seconds, daily_cap } = g;
  const base = { cost_xp, min_balance_xp, cooldown_seconds, daily_cap };
  return cost_xp === 0 ? { ...base, rule: luckEdition, max_loss_xp: maximumLoss(kind) } : base;
}
export function confirmedAttempt(kind, g, version, arg) {
  if (g.cost_xp !== 0) return arg == null;
  return (
    exactLuck(g, kind) &&
    arg &&
    typeof arg === 'object' &&
    Object.keys(arg).length === 3 &&
    arg.rule === luckEdition &&
    arg.version === version &&
    arg.maxLoss === maximumLoss(kind)
  );
}
