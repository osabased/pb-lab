import { BADGES, TIERS, TIER_POINTS } from './data.js';
import { badgePoints, badgeTiers, badgeTotal } from './build.js';
import { BADGE_EFFECTS } from './effects.js';
import { ratingWeight } from './ratings.js';

export const NOTHING = BADGES.map(() => 0);
const rank = id => BADGE_EFFECTS[id] ? ratingWeight(id) : 0;

export function loadout(build) {
  const equipped = build.equipped ?? NOTHING, tiers = badgeTiers(build.values, build), points = badgePoints(build.position, tiers), used = badgeTotal(equipped), free = points - used;
  const problems = BADGES.flatMap((b, k) => equipped[k] > tiers[k] ? [`${b.name} ${TIERS[equipped[k]]} is equipped but ${tiers[k] ? `only ${TIERS[tiers[k]]} is` : 'not'} unlocked`] : []);
  if (free < 0) problems.push(`the equipped badges cost ${used} points, but this build has ${points}`);
  const buys = BADGES.flatMap((b, k) => {
    let to = tiers[k];
    while (to > equipped[k] && TIER_POINTS[to] - TIER_POINTS[equipped[k]] > free) to--;
    return to > equipped[k] ? [{ id: b.id, from: equipped[k], to, cost: TIER_POINTS[to] - TIER_POINTS[equipped[k]] }] : [];
  }).sort((a, b) => rank(b.id) - rank(a.id) || b.cost - a.cost);
  return { equipped, tiers, points, used, free, problems, buys };
}

const BENCH_TIER = 4, SWAP_COST = .1;

// The least valuable equipped badges to lower so that `need` points come free, or null when must-haves hold too many.
function drops(equipped, need, { value, must }) {
  let best = Array(need + 1).fill(null); best[0] = { loss: 0, list: [] };
  for (let i = 0; i < BADGES.length; i++) {
    const next = [...best];
    for (let to = must[i]; to < equipped[i]; to++) {
      const freed = TIER_POINTS[equipped[i]] - TIER_POINTS[to];
      best.forEach((b, had) => {
        if (!b) return;
        const at = Math.min(need, had + freed), loss = b.loss + freed * (value[i] + 1e-3) + SWAP_COST;
        if (!next[at] || loss < next[at].loss) next[at] = { loss, list: [...b.list, { id: BADGES[i].id, from: equipped[i], to }] };
      });
    }
    best = next;
  }
  return best[need]?.list ?? null;
}

// Diamond and Amethyst badges that are unlocked but not equipped, each with the cheapest swap that fits it in.
export function benched(build, { value, must }) {
  const { tiers, equipped, free } = loadout(build);
  return BADGES.flatMap((b, k) => {
    if (equipped[k] || tiers[k] < BENCH_TIER) return [];
    const drop = drops(equipped, Math.max(0, TIER_POINTS[tiers[k]] - free), { value, must });
    return drop ? [{ id: b.id, tier: tiers[k], drop }] : [];
  }).sort((a, b) => rank(b.id) - rank(a.id) || b.tier - a.tier);
}
