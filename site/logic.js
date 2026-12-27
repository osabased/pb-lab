import { ATTRS, BADGES, BODIES, LINKS, POSITIONS, TAKEOVERS, badgeLimits } from '../engine/data.js';
import { MIN, applyLinks, attrCost, badgePoints, badgeTiers, badgeTotal, decode, encode, takeovers } from '../engine/build.js';
import { caps } from '../engine/caps.js';
import { NOTHING } from '../engine/loadout.js';
import { barFill, budget, fits, spend } from '../engine/cost.js';

export const GROUPS = ['Finishing', 'Shooting', 'Playmaking', 'Defense', 'Physicals'];

const memo = new Map();
export function derive(build) {
  const key = encode(build);
  if (memo.has(key)) return memo.get(key);
  if (memo.size > 200) memo.clear();
  const tiers = badgeTiers(build.values, build);
  const d = {
    caps: caps(build), tiers, total: badgeTotal(tiers), points: badgePoints(build.position, tiers),
    bar: barFill(build, build.values), spent: spend(build.values), budget: budget(build), fits: fits(build, build.values), takeovers: takeovers(build.position, build.values).map(t => t.id),
    spend: GROUPS.map(g => ATTRS.reduce((s, a, i) => s + (a.group === g ? attrCost(build.values[i]) : 0), 0)),
  };
  memo.set(key, d);
  return d;
}

export function clampToCaps(values, cap) {
  const v = values.map((n, i) => Math.min(n, cap[i]));
  for (let again = true; again;) {
    again = false;
    for (const [a, b, gap] of LINKS) if (v[a] > v[b] + gap) { v[a] = v[b] + gap; again = true; }
  }
  return v;
}

const over = (v, cap) => v.flatMap((n, i) => n > cap[i] ? [{ i, need: n, cap: cap[i] }] : []);
const withStat = (values, i, n) => applyLinks(values.map((x, j) => j === i ? n : x));

export function setStat(values, i, target, cap) {
  const n = Math.max(MIN, Math.min(cap[i], target)), name = ATTRS[i].name;
  let why = target > cap[i] ? `${name} is capped at ${cap[i]} on this body.` : '';
  let v = withStat(values, i, n);
  const [stop] = over(v, cap);
  for (let t = n; over(v, cap).length;) v = withStat(values, i, --t);
  if (stop) why = `${name} stops at ${v[i]}: ${n} would need ${ATTRS[stop.i].name} ${stop.need}, capped at ${stop.cap}.`;
  if (v[i] > n) {
    const [a] = LINKS.find(([a, b, gap]) => b === i && v[a] - gap === v[i]);
    why = `${name} can't go below ${v[i]} while ${ATTRS[a].name} is ${v[a]}.`;
  }
  return { values: v, why };
}

export function plan(build, routes) {
  const cap = derive(build).caps, base = spend(build.values);
  let best = null, blocked = null;
  for (const route of routes) {
    const v = [...build.values];
    for (const [i, n] of route) v[i] = Math.max(v[i], n);
    const values = applyLinks(v), bad = over(values, cap), excess = bad.reduce((s, x) => s + x.need - x.cap, 0);
    if (bad.length) { if (!blocked || excess < blocked.excess) blocked = { bad, excess }; continue; }
    const cost = spend(values) - base;
    if (!best || cost < best.cost) best = { values, cost };
  }
  return best ?? { why: blocked.bad.map(x => `${ATTRS[x.i].name} ${x.need} (cap ${x.cap})`).join(' and ') };
}

export function planBadge(build, badge, tier) {
  return tier > (badgeLimits(build)?.[badge.id] ?? 5) ? { why: `a body without the ${build.anomaly} anomaly` } : plan(build, badge.tiers[tier - 1]);
}

const STEPS = ATTRS.map((_, i) => [...new Set([...BADGES.flatMap(b => b.tiers.flat()), ...TAKEOVERS.flatMap(t => t.routes)]
  .flatMap(r => r.filter(([j]) => j === i).map(([, n]) => n)))].sort((a, b) => a - b));

export function nextStep(build, i) {
  const now = derive(build), v = build.values;
  for (const n of STEPS[i]) {
    if (n <= v[i] || n > now.caps[i]) continue;
    const { values } = setStat(v, i, n, now.caps);
    if (values[i] < n) return null;
    if (badgeTiers(values, build).some((t, k) => t > now.tiers[k]) || takeovers(build.position, values).length > now.takeovers.length) return { n, values };
  }
  return null;
}

const diffTiers = (a, b) => BADGES.flatMap((_, k) => a[k] === b[k] ? [] : [{ k, from: a[k], to: b[k] }]);
export function diff(from, to) {
  const a = derive(from), b = derive(to);
  return {
    bar: b.spent - a.spent, budget: b.budget - a.budget, points: b.points - a.points,
    stats: to.values.map((n, i) => n - from.values[i]), caps: b.caps.map((n, i) => n - a.caps[i]),
    badges: diffTiers(a.tiers, b.tiers),
    loadout: diffTiers(from.equipped ?? NOTHING, to.equipped ?? NOTHING),
    gainedTakeovers: b.takeovers.filter(t => !a.takeovers.includes(t)), lostTakeovers: a.takeovers.filter(t => !b.takeovers.includes(t)),
  };
}

export function changeBody(build, change) {
  const next = { ...build, ...change }, p = POSITIONS[next.position], into = (n, [lo, hi]) => Math.max(lo, Math.min(hi, n));
  next.height = into(next.height, p.height);
  next.weight = into(next.weight, p.weight);
  if (!p.anomalies.includes(next.anomaly)) next.anomaly = 'None';
  next.wingspan = Math.max(next.height, Math.min(next.height + p.wingspanMax, next.wingspan));
  next.values = clampToCaps(build.values, caps(next));
  return next;
}

export function open(code) {
  const b = decode(code), p = POSITIONS[b.position], whole = Number.isInteger;
  if (!p) throw new Error(`Only ${Object.values(POSITIONS).map(x => x.name).join(', ')} builds are supported so far`);
  const within = (n, [lo, hi]) => whole(n) && n >= lo && n <= hi;
  const legal = within(b.height, p.height) && within(b.wingspan, [b.height, b.height + p.wingspanMax]) && within(b.weight, p.weight)
    && (b.weight - p.weight[0]) % p.weightStep === 0 && BODIES.includes(b.body) && p.anomalies.includes(b.anomaly) && b.values.every(whole);
  if (!legal) throw new Error("That body or stat line isn't possible in the game");
  const values = clampToCaps(b.values, caps(b));
  return { build: { ...b, values }, lowered: values.flatMap((n, i) => n < b.values[i] ? [`${ATTRS[i].name} ${b.values[i]} to ${n}`] : []) };
}
