import { ATTRS, BADGES, BADGE_GROUPS, BODIES, IDX, LINKS, POINT_SHARE, POSITIONS, TAKEOVERS, TIERS, TIER_POINTS, badgeLimits } from './data.js';
import { MIN, applyLinks, attrCost, badgePoints, badgeTiers, badgeTotal, encode, fmtHeight, meets, takeovers } from './build.js';
import { caps, isMeasured, legalBodies, safeCaps } from './caps.js';
import { barFill, budget, budgetFrom, fits, spend as spendOf } from './cost.js';
import { BADGE_EFFECTS } from './effects.js';
import { ratingWeight } from './ratings.js';
import { benched } from './loadout.js';

const N = ATTRS.length, NB = BADGES.length;
const GROUP = BADGES.map(b => BADGE_GROUPS.indexOf(b.group));
const BADGE_IDX = Object.fromEntries(BADGES.map((b, i) => [b.id, i]));
const STAT_BADGES = ATTRS.map((_, i) => BADGES.flatMap((b, k) => b.tiers.flat(2).some(([a]) => a === i) ? [k] : []));

// BAND[stat][n]: how many badge requirements on this stat n meets. Moves inside one band change no badge.
const BAND = ATTRS.map((_, i) => { const at = new Set(BADGES.flatMap(b => b.tiers.flat(2).flatMap(([a, n]) => a === i ? [n] : []))); let c = 0; return Uint8Array.from({ length: 100 }, (_, n) => at.has(n) ? ++c : c); });

// GAP[a][b]: b may never sit more than this below a, following chains of links.
const GAP = ATTRS.map((_, a) => ATTRS.map((_, b) => a === b ? 0 : Infinity));
for (const [a, b, g] of LINKS) GAP[a][b] = Math.min(GAP[a][b], g);
for (let k = 0; k < N; k++) for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) GAP[a][b] = Math.min(GAP[a][b], GAP[a][k] + GAP[k][b]);
const HOLDS = ATTRS.map((_, i) => ATTRS.flatMap((_, a) => a !== i && GAP[a][i] < 99 - MIN ? [[a, GAP[a][i]]] : []));

const fromRoute = route => { const v = Array(N).fill(MIN); for (const [i, n] of route) v[i] = Math.max(v[i], n); return applyLinks(v); };
const maxOf = (a, b) => a.map((x, i) => Math.max(x, b[i]));
const within = (v, c) => { for (let i = 0; i < N; i++) if (v[i] > c[i]) return false; return true; };
const under = (c, max) => c.map((n, i) => Math.min(n, max[i]));
// The highest values reachable together: a capped stat also holds down every stat that would pull it up.
const reach = c => c.map((n, a) => Math.min(...c.map((m, b) => m + GAP[a][b])));
const moveTo = route => { const v = fromRoute(route); return { v, raised: v.flatMap((n, i) => n > MIN ? [i] : []) }; };
const MOVES = BADGES.flatMap((b, badge) => b.tiers.flatMap((routes, t) => routes.map(r => ({ badge, tier: t + 1, ...moveTo(r) }))));

// A preferred stat at 99 is worth as much as an Amethyst badge with the same preference.
const statWorth = (n, weight) => (n - MIN) / (99 - MIN) * TIER_POINTS[5] * weight;
const STAT_LEVELS = [...Array.from({ length: 13 }, (_, i) => 30 + i * 5), 89, 95, 99];

const rng = a => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const MIN_STEPS = 6, MIN_BADGES = 3;
// 1 or more means two builds count as clearly different.
export function distance(a, b) { let steps = 0, n = 0; for (let i = 0; i < NB; i++) if (a[i] !== b[i]) { n++; steps += Math.abs(a[i] - b[i]); } return Math.min(steps / MIN_STEPS, n / MIN_BADGES); }
const limitsOf = body => { const at = badgeLimits(body); return BADGES.map(b => at?.[b.id] ?? 5); };
const isRoom = (picked, tiers) => picked.every(p => distance(p.tiers, tiers) >= 1);

const list = (names, word = 'and') => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`;
const needsText = route => list(route.map(([i, n]) => `${ATTRS[i].name} ${n}`));

function range(value, name) {
  if (value == null) return [-Infinity, Infinity];
  const r = Array.isArray(value) ? value : [value, value];
  if (r.length !== 2 || !r.every(Number.isFinite) || r[0] > r[1]) throw new Error(`${name} must be null or [min, max]`);
  return r;
}

function normalize(query = {}) {
  const position = query.position ?? 'SG', pos = POSITIONS[position];
  if (!pos) throw new Error(`Unknown position "${position}". Available: ${Object.keys(POSITIONS).join(', ')}`);
  const must = Array(NB).fill(0);
  for (const [id, tier] of Object.entries(query.badges ?? {})) {
    if (!Object.hasOwn(BADGE_IDX, id)) throw new Error(`Unknown badge "${id}"`);
    if (!Number.isInteger(tier) || tier < 0 || tier > 5) throw new Error(`Badge tier for "${id}" must be 0-5`);
    must[BADGE_IDX[id]] = tier;
  }
  if (!Array.isArray(query.takeovers ?? [])) throw new Error('takeovers must be a list of takeover ids');
  const wanted = [...new Set(query.takeovers)].map(id => {
    const t = TAKEOVERS.find(t => t.id === id);
    if (!t) throw new Error(`Unknown takeover "${id}"`);
    return t;
  });
  const stats = Object.entries(query.stats ?? {}).map(([id, n]) => {
    if (!Object.hasOwn(IDX, id)) throw new Error(`Unknown stat "${id}". Available: ${ATTRS.map(a => a.id).join(', ')}`);
    if (!Number.isInteger(n) || n < 0 || n > 99) throw new Error(`Minimum for "${id}" must be a whole number up to 99`);
    return [IDX[id], n];
  });
  const max = Array(N).fill(99);
  for (const [id, n] of Object.entries(query.max ?? {})) {
    if (!Object.hasOwn(IDX, id)) throw new Error(`Unknown stat "${id}". Available: ${ATTRS.map(a => a.id).join(', ')}`);
    if (!Number.isInteger(n) || n < MIN || n > 99) throw new Error(`Maximum for "${id}" must be a whole number from ${MIN} to 99`);
    max[IDX[id]] = n;
  }
  const given = query.priorities ?? {};
  for (const [g, p] of Object.entries(given)) {
    if (!BADGE_GROUPS.includes(g)) throw new Error(`Unknown badge group "${g}". Available: ${BADGE_GROUPS.join(', ')}`);
    if (!(p >= 0 && p <= 3)) throw new Error(`Priority for ${g} must be 0-3`);
  }
  let priorities = BADGE_GROUPS.map(g => given[g] ?? 0);
  if (!priorities.some(Boolean)) priorities = priorities.map(() => 1);
  // Points on a badge nobody can describe may do nothing, so it only counts when asked for by name.
  const value = BADGES.map((b, i) => BADGE_EFFECTS[b.id] ? priorities[GROUP[i]] * ratingWeight(b.id) : 0), never = Array(NB).fill(false), likes = Array(N).fill(0);
  for (const [id, p] of Object.entries(query.prefer ?? {})) {
    if (!Object.hasOwn(BADGE_IDX, id) && !Object.hasOwn(IDX, id)) throw new Error(`Unknown badge or stat "${id}"`);
    if (!(p >= 0 && p <= 3)) throw new Error(`Preference for "${id}" must be 0-3`);
    if (Object.hasOwn(IDX, id)) { likes[IDX[id]] = p; continue; }
    value[BADGE_IDX[id]] = p; never[BADGE_IDX[id]] = p === 0;
  }
  const choices = (value, all, fallback, name) => {
    const out = value?.length ? value : fallback;
    for (const x of out) if (!all.includes(x)) throw new Error(`Unknown ${name} "${x}". Available: ${all.join(', ')}`);
    return out;
  };
  const count = query.count ?? 10;
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error('count must be 1-100');
  return {
    position, must, wanted, stats, max, priorities, cares: BADGE_GROUPS.filter(g => given[g] > 0), value, never, likes, count, noBronze: !!query.noBronze,
    bodies: choices(query.bodies, BODIES, BODIES, 'body'), anomalies: choices(query.anomalies, pos.anomalies, ['None'], 'anomaly'),
    height: range(query.height, 'height'), wingspan: range(query.wingspan, 'wingspan'), weight: range(query.weight, 'weight'),
  };
}

const demands = q => [
  ...q.must.flatMap((t, i) => t ? [{ name: `${BADGES[i].name} ${TIERS[t]}`, routes: BADGES[i].tiers[t - 1] }] : []),
  ...q.wanted.map(t => ({ name: `the ${t.name} takeover`, routes: t.routes })),
  ...q.stats.map(([i, n]) => ({ name: `${ATTRS[i].name} ${n}`, routes: [[[i, n]]], stat: true })),
];

// Every cheapest way to satisfy all demands together; ways that need more of everything are dropped.
function floorsFor(items) {
  let out = [Array(N).fill(MIN)];
  for (const d of items) {
    const all = out.flatMap(f => d.routes.map(r => maxOf(f, fromRoute(r))));
    out = all.filter((f, i) => !all.some((g, j) => j !== i && within(g, f) && (j < i || !within(f, g))));
  }
  return out;
}

function explain(q, bodies, items) {
  const least = floors => Math.min(...floors.map(spendOf)), most = Math.max(...bodies.map(b => b.room));
  const anyBody = floors => bodies.some(b => floors.some(f => within(f, b.caps)));
  const top = i => Math.max(...bodies.map(b => b.caps[i]));
  for (const d of items) {
    const own = floorsFor([d]);
    if (!anyBody(own)) {
      const route = d.routes.map(r => [r, r.reduce((s, [i, n]) => s + Math.max(0, n - top(i)), 0)]).sort((a, b) => a[1] - b[1])[0][0];
      const over = route.filter(([i, n]) => n > top(i)).map(([i]) => `${ATTRS[i].name} tops out at ${top(i)}`);
      return `${d.name} is out of reach because of caps: ${d.stat ? '' : `it needs ${needsText(route)}, and `}${over.length ? `on the bodies you allowed ${list(over)}` : 'no body you allowed reaches all of that (with linked stats) at once'}.`;
    }
    if (least(own) > most) return `The bar is the limit: ${d.name} alone costs at least ${least(own)} points, and the bodies you allowed have at most ${most}.`;
  }
  const limit = floors => !anyBody(floors) ? 'caps' : bodies.some(b => floors.some(f => within(f, b.caps) && spendOf(f) <= b.room)) ? null : 'bar';
  const all = floorsFor(items), why = limit(all);
  if (!why) return null;
  const fixes = items.filter(d => !limit(floorsFor(items.filter(x => x !== d)))).map(d => d.name);
  const tail = fixes.length ? `Dropping or lowering ${list(fixes, 'or')} would make it possible.` : 'More than one of them has to be dropped or lowered.';
  if (why === 'caps') return `Caps are the limit: no body you allowed can reach ${list(items.map(d => d.name))} together. ${tail}`;
  return `The bar is the limit: ${list(items.map(d => d.name))} together cost at least ${least(all.filter(f => anyBody([f])))} points, more than any body that reaches them can spend. ${tail}`;
}

function equip(position, tiers, { must, value, never, noBronze }) {
  const size = badgePoints(position, tiers) + 1;
  let best = new Float64Array(size).fill(-Infinity); best[0] = 0;
  const picks = [];
  for (let i = 0; i < NB; i++) {
    const next = new Float64Array(size).fill(-Infinity), pick = new Uint8Array(size);
    for (let t = must[i], end = never[i] ? Math.min(t, tiers[i]) : tiers[i]; t <= end; t++) {
      if (noBronze && t === 1 && t !== must[i]) continue;
      const p = TIER_POINTS[t];
      // The small terms only settle ties: spend every point, on fewer, higher-tier badges.
      const gain = p * value[i] + p * p * 1e-6 + p * 1e-4;
      for (let s = p; s < size; s++) if (best[s - p] + gain > next[s]) { next[s] = best[s - p] + gain; pick[s] = t; }
    }
    best = next; picks.push(pick);
  }
  let s = 0;
  for (let i = 1; i < size; i++) if (best[i] > best[s]) s = i;
  if (best[s] === -Infinity) return null;
  const out = Array(NB).fill(0);
  for (let i = NB - 1; i >= 0; i--) { out[i] = picks[i][s]; s -= TIER_POINTS[out[i]]; }
  return out;
}

function nextUp(build, tiers, q, limit = 5) {
  const c = under(caps(build), q.max), now = spendOf(build.values), best = new Map(), limits = limitsOf(build);
  for (const m of MOVES) {
    if (m.tier !== tiers[m.badge] + 1 || m.tier > limits[m.badge] || !within(m.v, c)) continue;
    if (!q.value[m.badge] && !q.must[m.badge]) continue;
    const v = maxOf(build.values, m.v), extra = spendOf(v) - now;
    if (!best.has(m.badge) || extra < best.get(m.badge).extra) best.set(m.badge, { extra, id: BADGES[m.badge].id, tier: m.tier, needs: Object.fromEntries(v.flatMap((n, i) => n > build.values[i] ? [[ATTRS[i].id, n]] : [])) });
  }
  return [...best.values()].sort((a, b) => a.extra - b.extra).slice(0, limit).map(({ extra, ...x }) => x);
}

export const diffTiers = (from, to) => {
  const changed = BADGES.flatMap((b, i) => from[i] === to[i] ? [] : [{ id: b.id, from: from[i], to: to[i] }]);
  return { gained: changed.filter(c => c.to > c.from), lost: changed.filter(c => c.to < c.from) };
};

// Stats that only fit if a predicted cap is exactly right.
export function atCap(build) { const safe = safeCaps(build), top = caps(build); return ATTRS.flatMap((a, i) => build.values[i] > safe[i] && build.values[i] <= top[i] ? [a.id] : []); }

// Either-or badge routes and stats without a badge let a stat the player will feel stay low without costing any score.
const LOW = 60;
const leftLow = (build, q) => ATTRS.flatMap((a, i) => build.values[i] < LOW && !q.likes[i] && !q.stats.some(([k]) => k === i) && (a.group === 'Physicals' || q.cares.includes(a.group)) ? [a.id] : []);

// Stats far above what the equipped badges, must-haves and linked stats need, where the extra only unlocks badge points.
const EXTRA = 20;
function budgetOnly(build, equipped, q) {
  const v = [...build.values], out = [], pay = w => badgePoints(build.position, badgeTiers(w, build)), offer = w => takeovers(build.position, w).map(t => t.id);
  const works = w => { const t = badgeTiers(w, build); return equipped.every((e, k) => t[k] >= e) && q.wanted.every(x => x.routes.some(r => meets(w, r))) && q.stats.every(([i, n]) => w[i] >= n) && applyLinks(w).every((n, i) => n === w[i]); };
  if (!works(v)) return out;
  const rank = i => q.priorities[BADGE_GROUPS.indexOf(ATTRS[i].group)];
  // Lowered one after another, least wanted group first, so the whole list holds at once.
  for (const i of ATTRS.map((_, i) => i).filter(i => ATTRS[i].group !== 'Physicals' && !q.likes[i]).sort((a, b) => rank(a) - rank(b))) {
    const w = [...v];
    while (w[i] > MIN) { w[i]--; if (!works(w)) { w[i]++; break; } }
    const points = pay(v) - pay(w);
    if (v[i] - w[i] < EXTRA || points <= 0) continue;
    const kept = offer(w);
    out.push({ id: ATTRS[i].id, enough: w[i], points, takeovers: offer(v).filter(t => !kept.includes(t)) });
    v[i] = w[i];
  }
  return out;
}

function entryFor(build, q, worn) {
  const tiers = badgeTiers(build.values, build), equipped = worn ?? equip(build.position, tiers, q);
  if (!equipped) return null;
  const total = badgeTotal(tiers), spent = spendOf(build.values), room = budget(build);
  const value = equipped.reduce((s, t, i) => s + TIER_POINTS[t] * q.value[i], 0) + build.values.reduce((s, n, i) => s + statWorth(n, q.likes[i]), 0);
  return {
    build, code: encode({ ...build, equipped }), score: +(value + total * .001).toFixed(3), points: badgePoints(build.position, tiers), total, tiers, equipped,
    takeovers: takeovers(build.position, build.values).map(t => t.id), bar: barFill(build, build.values), spent, budget: room, slack: Math.max(0, room - spent),
    atCap: atCap(build), leftLow: leftLow(build, q), budgetOnly: budgetOnly(build, equipped, q), benched: benched({ ...build, equipped }, q), versusBest: { gained: [], lost: [] }, nextUp: nextUp(build, tiers, q),
  };
}
// Contract entry for any finished build, scored by the query's priorities; null when its must-have badges cannot all be equipped.
export function describe(build, { badges = {}, priorities = {}, prefer = {}, noBronze = false } = {}) {
  const asked = [badges, priorities, prefer].some(x => Object.keys(x).length);
  return entryFor(build, normalize({ badges, priorities, prefer, noBronze, position: build.position }), asked ? undefined : build.equipped);
}

function fillBar(q, body, values, c) {
  const room = budget(body), want = ATTRS.map((a, i) => q.likes[i] ? 3 + q.likes[i] : a.group === 'Physicals' ? 1.5 : q.priorities[BADGE_GROUPS.indexOf(a.group)]);
  let v = values;
  for (;;) {
    const now = spendOf(v);
    if (now >= room) return v;
    let best = null, bestKey = null;
    for (let i = 0; i < N; i++) {
      if (v[i] >= c[i]) continue;
      const up = [...v]; up[i]++;
      const w = applyLinks(up);
      if (!within(w, c) || !fits(body, w)) continue;
      const key = [v[i] >= 89 ? 1 : 0, -want[i], spendOf(w) - now, v[i]];
      const d = bestKey ? key.map((k, j) => k - bestKey[j]).find(x => Math.abs(x) > 1e-9) ?? 0 : -1;
      if (d < 0) { best = w; bestKey = key; }
    }
    if (!best) return v;
    v = best;
  }
}

const pushesFor = q => q.likes.flatMap((p, i) => p ? STAT_LEVELS.map(n => moveTo([[i, n]])) : []);

function levelsBelow(floors) {
  const sets = ATTRS.map(() => new Set([MIN]));
  for (const v of [...MOVES.map(m => m.v), ...floors]) v.forEach((n, i) => sets[i].add(n));
  return sets.map(s => { const down = new Uint8Array(100); let last = MIN; for (let n = MIN; n < 100; n++) { if (s.has(n)) last = n; down[n] = last; } return down; });
}

// Only bodies that no other body matches on both useful caps and budget need searching.
function frontier(bodies, floors, down) {
  const seen = new Map();
  for (const b of bodies) {
    const c = b.caps.map((n, i) => down[i][n]), limits = limitsOf(b.body), key = [...c, ...limits].join(), sum = list => list.reduce((s, n) => s + n, 0);
    const spare = sum(b.caps) + (isMeasured(b.body) ? .5 : 0), old = seen.get(key);
    if (!old || spare > old.spare) seen.set(key, { body: b.body, caps: c, room: b.room, spare, sum: sum(c), limits });
  }
  const out = [];
  for (const u of [...seen.values()].sort((a, b) => b.sum - a.sum || b.spare - a.spare)) {
    if (out.some(o => o.room >= u.room && within(u.caps, o.caps) && u.limits.every((n, i) => n <= o.limits[i]))) continue;
    const own = floors.filter(f => within(f, u.caps) && spendOf(f) <= u.room);
    if (own.length) out.push({ ...u, floors: own });
  }
  return out;
}

function makeSearch(q, down, pushes, seed) {
  const rand = rng(seed), pick = n => Math.floor(rand() * n);
  const cost = ATTRS.map((_, i) => Float64Array.from({ length: 100 }, (_, n) => attrCost(Math.max(n, MIN))));
  let room = 0, limits = null;
  const levels = [...new Set(q.value)].sort((a, b) => b - a), top = Math.max(levels[0], ...q.likes) || 1, prio = levels.map(p => p / top), LEVEL = q.value.map(p => levels.indexOf(p));
  const held = levels.map(() => 0);
  q.must.forEach((t, i) => { held[LEVEL[i]] += TIER_POINTS[t]; });
  const heldAll = held.reduce((a, b) => a + b), share = POINT_SHARE[q.position];
  // A state is the badge tiers, then the points unlocked per level, then the cost, so nothing has to be added up again.
  const L = levels.length, COST = NB + L, SIZE = COST + 1;
  const liked = q.likes.flatMap((p, i) => p ? [[i, Float64Array.from({ length: 100 }, (_, n) => statWorth(n, p / top))]] : []);
  const spend = v => { let s = 0; for (let i = 0; i < N; i++) s += cost[i][v[i]]; return s; };
  const pack = v => { const s = new Int16Array(SIZE); badgeTiers(v).forEach((n, k) => { const t = Math.min(n, limits[k]); s[k] = t; s[NB + LEVEL[k]] += TIER_POINTS[t]; }); s[COST] = spend(v); return s; };
  function worth(tiers, v, whole) {
    let total = 0;
    for (let g = NB; g < COST; g++) total += tiers[g];
    let left = (whole ? Math.floor(total * share + 1e-9) : total * share) - heldAll;
    if (left < 0) return -1000 + 10 * left;
    let s = total * .001 / top;
    for (let g = 0; g < L; g++) { const take = Math.min(left, tiers[NB + g] - held[g]); s += prio[g] * (held[g] + take); left -= take; }
    for (let k = 0; k < liked.length; k++) s += liked[k][1][v[liked[k][0]]];
    return s;
  }
  function crowding(tiers, avoid) { let s = 0; for (const a of avoid) { const d = distance(a, tiers); if (d < 1) s += 1 - d; } return s; }
  function put(v, tiers, stat, n) {
    const old = v[stat], up = n > old;
    v[stat] = n; tiers[COST] += cost[stat][n] - cost[stat][old];
    if (BAND[stat][n] === BAND[stat][old]) return;
    const touched = STAT_BADGES[stat];
    for (let j = 0; j < touched.length; j++) {
      const k = touched[j], all = BADGES[k].tiers, was = tiers[k], least = up ? was : 0;
      let t = up ? limits[k] : was;
      search: for (; t > least; t--) for (let r = 0, routes = all[t - 1]; r < routes.length; r++) if (meets(v, routes[r])) break search;
      if (t !== was) { tiers[k] = t; tiers[NB + LEVEL[k]] += TIER_POINTS[t] - TIER_POINTS[was]; }
    }
  }
  function lower(v, tiers, stat, to, floor) {
    if (to < floor[stat]) return false;
    for (const [a, g] of HOLDS[stat]) if (v[a] > to + g && to + g < floor[a]) return false;
    put(v, tiers, stat, to);
    for (const [a, g] of HOLDS[stat]) if (v[a] > to + g) put(v, tiers, a, to + g);
    return true;
  }

  const tv = new Uint8Array(N), tt = new Int16Array(SIZE), bv = new Uint8Array(N), bt = new Int16Array(SIZE), guard = new Uint8Array(N);
  function repair(v, tiers) {
    let used = tiers[COST];
    while (used > room) {
      const now = worth(tiers, v, false);
      let bestKey = Infinity, tries = 0, found = 0;
      while (found < 4 && tries++ < 40) {
        const i = pick(N);
        if (v[i] <= guard[i]) continue;
        tv.set(v); tt.set(tiers);
        if (!lower(tv, tt, i, Math.max(guard[i], down[i][v[i] - 1]), guard)) continue;
        found++;
        const saved = used - tt[COST], key = (now - worth(tt, tv, false)) / Math.max(1e-9, Math.min(saved, used - room));
        if (key < bestKey) { bestKey = key; bv.set(tv); bt.set(tt); }
      }
      if (!found) return false;
      v.set(bv); tiers.set(bt); used = tiers[COST];
    }
    return true;
  }

  // Single steps cannot leave a build whose points sit in one filler stat, so this empties the stat and spends them elsewhere.
  function respend(v, tiers, stat, floor, moves, climbs) {
    if (v[stat] <= floor[stat] || !lower(v, tiers, stat, floor[stat], floor)) return false;
    let used = tiers[COST];
    for (let t = 0; t < 12 && used < room; t++) {
      const m = climbs.length && rand() < .2 ? climbs[pick(climbs.length)] : moves[pick(moves.length)];
      if (m.v[stat] > floor[stat]) continue;
      let extra = 0;
      for (const i of m.raised) if (m.v[i] > v[i]) extra += cost[i][m.v[i]] - cost[i][v[i]];
      if (!extra || used + extra > room + 6) continue;
      for (const i of m.raised) if (m.v[i] > v[i]) put(v, tiers, i, m.v[i]);
      used += extra;
    }
    return true;
  }

  // Anneals one body from a starting point; returns the best state seen.
  return function anneal(unit, start, steps, { hot = 2.5, cold = .15, avoid = [] } = {}) {
    room = unit.room; limits = unit.limits;
    const moves = unit.moves ??= MOVES.filter(m => m.tier <= limits[m.badge] && within(m.v, unit.caps)), climbs = unit.climbs ??= pushes.filter(m => within(m.v, unit.caps));
    let floor = start?.floor ?? unit.floors.reduce((a, b) => spend(b) < spend(a) ? b : a);
    const v = Uint8Array.from(start?.values ?? floor), tiers = pack(v);
    const nv = new Uint8Array(N), nt = new Int16Array(SIZE);
    const rate = (t, x, whole) => worth(t, x, whole) - (avoid.length ? 60 * crowding(t, avoid) : 0);
    let now = rate(tiers, v, false), best = { score: rate(tiers, v, true), values: [...v], tiers: [...tiers.subarray(0, NB)], floor };
    for (let k = 0; k < steps; k++) {
      const heat = hot * (cold / hot) ** (k / steps), r = rand();
      let nf = floor;
      nv.set(v); nt.set(tiers); guard.set(floor);
      if (r > .95 && moves.length) {
        if (!respend(nv, nt, pick(N), floor, moves, climbs)) continue;
      } else if (r < .1 || !moves.length) {
        const i = pick(N);
        if (v[i] <= floor[i] || !lower(nv, nt, i, Math.max(floor[i], down[i][v[i] - 1]), floor)) continue;
      } else if (r < .13 && unit.floors.length > 1) {
        nf = unit.floors[pick(unit.floors.length)];
        if (nf === floor) continue;
        guard.set(nf);
        for (let i = 0; i < N; i++) nv[i] = Math.max(nf[i], v[i]);
        nt.set(pack(nv));
        for (let i = 0; i < N; i++) if (nv[i] === floor[i] && nv[i] > nf[i]) lower(nv, nt, i, nf[i], nf);
      } else {
        const climb = climbs.length && rand() < .2, m = climb ? climbs[pick(climbs.length)] : moves[pick(moves.length)], gap = climb ? 1 : m.tier - tiers[m.badge];
        if (gap < 1 || gap > 2) continue;
        for (const i of m.raised) {
          if (m.v[i] > guard[i]) guard[i] = m.v[i];
          if (m.v[i] > nv[i]) put(nv, nt, i, m.v[i]);
        }
      }
      if (!repair(nv, nt)) continue;
      const score = rate(nt, nv, false);
      if (score < now && rand() >= Math.exp((score - now) / heat)) continue;
      v.set(nv); tiers.set(nt); now = score; floor = nf;
      const real = rate(tiers, v, true);
      if (real > best.score + 1e-12) best = { score: real, values: [...v], tiers: [...tiers.subarray(0, NB)], floor };
    }
    return best;
  };
}

const STAGES = [[Infinity, 400], [250, 1500], [40, 8000], [10, 70000]], VARIETY_STEPS = 12000;

const TABLES = new Map();
// Every search at a position starts from the same bodies, so their caps are worked out once.
function* bodiesAt(q, pos) {
  const id = `${q.position}|${q.anomalies.join()}`;
  let table = TABLES.get(id);
  if (!table) TABLES.set(id, table = [...legalBodies(q.position, { weightStep: pos.weightStep, anomalies: q.anomalies })].map(body => ({ body })));
  const inside = (n, [lo, hi]) => n >= lo && n <= hi;
  for (const t of table) {
    const b = t.body;
    if (!q.bodies.includes(b.body) || !inside(b.height, q.height) || !inside(b.wingspan, q.wingspan) || !inside(b.weight, q.weight)) continue;
    const barred = limitsOf(b).flatMap((n, i) => q.must[i] > n ? [`${BADGES[i].name} at ${TIERS[n]}`] : []);
    if (barred.length) { q.barred = barred; continue; }
    if (!t.caps) { t.caps = caps(b); t.safe = safeCaps(b); t.room = budgetFrom(b.position, t.caps); }
    yield { ...t };
  }
}
// `effort` scales the number of search steps; the same query, seed and effort always give the same answer.
export function optimize(query, { onProgress = null, effort = 1, seed = 1, probe = false } = {}) {
  const q = normalize(query), fail = reason => ({ results: [], reason }), pos = POSITIONS[q.position];
  const closed = q.wanted.find(t => !t.positions.includes(q.position));
  if (closed) return fail(`The ${closed.name} takeover is not available at ${pos.name} (only ${list(closed.positions)}).`);
  const bodies = [...bodiesAt(q, pos)], limited = q.max.some(n => n < 99);
  if (!bodies.length && q.barred) return fail(`The game stops ${list(q.barred)} on ${pos.name} bodies with the anomaly you allowed.`);
  if (!bodies.length) return fail(`No legal ${pos.name} body matches those ranges: height is ${fmtHeight(pos.height[0])}-${fmtHeight(pos.height[1])}, wingspan is height to height +${pos.wingspanMax}", weight is ${pos.weight[0]}-${pos.weight[1]} lb in ${pos.weightStep} lb steps.`);
  const items = demands(q), whole = bodies.map(b => ({ ...b }));
  if (limited) {
    // The game only accepts a full bar, so a body that cannot spend its budget under the maximums is out.
    const roomy = bodies.flatMap(b => spendOf(reach(under(b.safe, q.max))) >= b.room ? [{ ...b, caps: under(b.caps, q.max) }] : []);
    if (!roomy.length) return fail('Your maximums are too low: no body you allowed could fill the bar to 99. Raise or drop one.');
    bodies.splice(0, bodies.length, ...roomy);
  }
  const careful = bodies.map(b => ({ ...b, caps: under(b.safe, q.max) }));
  // Must-haves that need a predicted cap to the point are still searched, and atCap names those stats.
  const tight = !!explain(q, careful, items), reason = tight ? explain(q, bodies, items) : null;
  if (reason && limited && !explain(q, whole, items)) return fail(`Your maximums rule this out: without them it is possible. ${reason}`);
  if (reason) return fail(reason);

  const floors = floorsFor(items), most = floors.reduce(maxOf);
  const usable = b => { const safe = safeCaps(b), top = caps(b); return under(tight ? safe.map((n, i) => Math.max(n, Math.min(top[i], most[i]))) : safe, q.max); };
  const pushes = pushesFor(q), down = levelsBelow([...floors, ...pushes.map(m => m.v)]);
  const units = frontier(tight ? bodies.map(b => ({ ...b, caps: usable(b.body) })) : careful, floors, down), anneal = makeSearch(q, down, pushes, seed);
  const better = (a, b) => b.score - a.score, boost = Math.min(6, Math.max(1, 30 / units.length)), steps = n => Math.ceil(n * effort * boost);
  const finish = f => entryFor({ ...f.unit.body, values: fillBar(q, f.unit.body, f.values, usable(f.unit.body)) }, q);
  const planned = STAGES.reduce((s, [keep, n]) => s + Math.min(keep, units.length) * n, 0) + (q.count - 1) * 3 * VARIETY_STEPS;
  let done = 0, shown = null;
  const run = (f, n, options) => {
    const s = anneal(f.unit, f.values ? f : null, steps(n), options);
    done += n;
    onProgress?.(Math.min(.99, done / planned), shown);
    return { unit: f.unit, ...s };
  };

  let field = units.map(unit => ({ unit }));
  for (const [keep, n] of STAGES) {
    field = [...field.slice(0, keep).map(f => { const s = run(f, n); return f.score >= s.score ? f : s; }), ...field.slice(keep)].sort(better);
    if (probe && field[0].score > -500) return { results: [true], reason: null };
    if (onProgress) shown = finish(field[0]);
  }
  if (field[0].score < -500) return fail(`Those must-haves fit the caps and the bar, but the search found no build that unlocks enough badges to equip them all: they cost ${q.must.reduce((s, t) => s + TIER_POINTS[t], 0)} badge points, and a build gets only ${POINT_SHARE[q.position] * 100}% of its unlocked total. Ask for fewer or lower badges.`);

  const picked = [];
  while (picked.length < q.count) {
    const avoid = picked.map(p => p.tiers);
    const open = field.filter(f => f.score > -500 && isRoom(picked, f.tiers));
    const tries = picked.length ? [...new Set([open[0], open[1], field[0]].filter(Boolean))].map(f => run(f, VARIETY_STEPS, { avoid })) : [];
    const best = [...open.slice(0, 1), ...tries.filter(s => s.score > -500 && isRoom(picked, s.tiers))].sort(better)[0];
    if (!best) break;
    const entry = finish(best);
    // Spending the leftover bar can unlock one more badge and land on a build already picked.
    if (!entry || !isRoom(picked, entry.tiers)) {
      field = field.filter(f => f.tiers.join() !== best.tiers.join());
      if (!field.length) break;
      continue;
    }
    picked.push(entry);
  }
  picked.sort(better);
  for (const p of picked) p.versusBest = diffTiers(picked[0].tiers, p.tiers);
  onProgress?.(1, picked[0]);
  return { results: picked, reason: null };
}
