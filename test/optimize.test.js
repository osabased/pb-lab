import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ATTRS, BADGES, BADGE_GROUPS, IDX, POSITIONS, TIER_POINTS } from '../engine/data.js';
import { applyLinks, badgePoints, badgeTiers, badgeTotal, decode, encode } from '../engine/build.js';
import { caps, isMeasured, legalBodies, safeCaps } from '../engine/caps.js';
import { budget, fits, spend } from '../engine/cost.js';
import { describe, distance, optimize } from '../engine/optimize.js';
import { BADGE_EFFECTS } from '../engine/effects.js';
import { ratingWeight } from '../engine/ratings.js';
import { loadout } from '../engine/loadout.js';

const badge = id => BADGES.findIndex(b => b.id === id);
const worth = (b, priority) => BADGE_EFFECTS[b.id] ? priority * ratingWeight(b.id) : 0;
const points = tiers => tiers.reduce((s, t) => s + TIER_POINTS[t], 0);
const home = { position: 'SG', ...POSITIONS.SG.default };
const at = b => ({ height: [b.height, b.height], wingspan: [b.wingspan, b.wingspan], weight: [b.weight, b.weight], bodies: [b.body], anomalies: [b.anomaly] });
const QUERIES = {
  shooter: { height: [75, 78], badges: { 'limitless-shooter': 5 }, takeovers: ['smooth-operator'], priorities: { Finishing: 0, Shooting: 3, Playmaking: 2, Defense: 1 }, count: 4 },
  'two-way': { weight: [190, 200], bodies: ['Slim', 'Normal'], badges: { locks: 3, 'corner-spot-up': 3, 'whistle-wizard': 1 }, stats: { pd: 82 }, priorities: { Defense: 3, Shooting: 2 }, count: 4 },
  finisher: { anomalies: POSITIONS.SG.anomalies, badges: { 'traffic-finisher': 2, 'putback-finisher': 1, 'perfect-lays': 2 }, priorities: { Finishing: 3 }, count: 3 },
  open: { count: 3 },
  'small forward': { position: 'SF', height: [78, 80], weight: [200, 230], anomalies: ['None', 'Playmaking', 'Shooting'], badges: { locks: 3 }, priorities: { Defense: 3, Finishing: 2 }, count: 3 },
  'power forward': { position: 'PF', height: [80, 82], weight: [230, 260], anomalies: ['None', 'Shooting'], badges: { locks: 2 }, takeovers: ['paint-controller', 'rim-rocker'], priorities: { Shooting: 2, Defense: 3 }, count: 3 },
  center: { position: 'C', height: [82, 85], weight: [245, 275], anomalies: ['None', 'Agility', 'Shooting'], priorities: { Defense: 3, Finishing: 2 }, count: 3 },
  'point guard': { position: 'PG', height: [72, 76], anomalies: ['None', 'Defense'], badges: { locks: 3 }, takeovers: ['smooth-operator'], priorities: { Shooting: 3, Playmaking: 3, Defense: 1 }, count: 3 },
};

for (const [name, q] of Object.entries(QUERIES)) test(`every ${name} result meets every constraint`, () => {
  const { results, reason } = optimize(q, { effort: .1 });
  assert.equal(reason, null);
  assert.equal(results.length, q.count);
  const legal = new Set([...legalBodies(q.position ?? 'SG', { weightStep: 5, anomalies: q.anomalies })].map(b => encode({ ...b, values: [] })));
  for (const r of results) {
    const { build: b } = r, v = b.values, c = caps(b);
    assert.ok(legal.has(encode({ ...b, values: [] })));
    for (const [k, [lo, hi]] of Object.entries({ height: q.height ?? [0, 999], weight: q.weight ?? [0, 999] })) assert.ok(b[k] >= lo && b[k] <= hi);
    if (q.bodies) assert.ok(q.bodies.includes(b.body));
    assert.ok(v.every((n, i) => Number.isInteger(n) && n >= 25 && n <= c[i]));
    assert.deepEqual(applyLinks(v), v);
    assert.ok(fits(b, v));
    assert.deepEqual(r.tiers, badgeTiers(v));
    assert.equal(r.points, badgePoints(b.position, r.tiers));
    assert.equal(r.total, badgeTotal(r.tiers));
    assert.ok(r.equipped.every((t, i) => t <= r.tiers[i]));
    assert.ok(points(r.equipped) <= r.points);
    for (const [id, t] of Object.entries(q.badges ?? {})) assert.ok(r.equipped[badge(id)] >= t, id);
    for (const id of q.takeovers ?? []) assert.ok(r.takeovers.includes(id), id);
    for (const [id, n] of Object.entries(q.stats ?? {})) assert.ok(v[IDX[id]] >= n);
    assert.equal(r.bar, 99, 'the game would accept it');
    for (const n of r.nextUp) {
      const up = [...v];
      for (const [id, x] of Object.entries(n.needs)) up[IDX[id]] = x;
      assert.ok(badgeTiers(up)[badge(n.id)] >= n.tier && up.every((x, i) => x <= c[i]));
      assert.deepEqual(applyLinks(up), up);
    }
  }
  results.forEach((r, i) => {
    assert.ok(i === 0 || r.score <= results[i - 1].score);
    for (const s of results.slice(0, i)) assert.ok(distance(r.tiers, s.tiers) >= 1, 'builds are clearly different');
    const moved = [...results[0].tiers];
    for (const c of [...r.versusBest.gained, ...r.versusBest.lost]) { assert.equal(moved[badge(c.id)], c.from); moved[badge(c.id)] = c.to; }
    assert.deepEqual(moved, r.tiers);
  });
});

test('builds stay a point below predicted caps unless a must-have needs that point', () => {
  const body = { position: 'SF', height: 78, wingspan: 80, weight: 215, body: 'Slim', anomaly: 'None' }, top = caps(body), pd = IDX.pd;
  assert.ok(!isMeasured(body) && safeCaps(body)[pd] === top[pd] - 1);
  const only = { position: 'SF', height: [78, 78], wingspan: [80, 80], weight: [215, 215], bodies: ['Slim'], priorities: { Defense: 3, Finishing: 2 }, count: 1 };
  const [free] = optimize(only, { effort: .1 }).results, [forced] = optimize({ ...only, stats: { pd: top[pd] } }, { effort: .1 }).results;
  assert.ok(free.build.values.every((n, i) => n <= safeCaps(body)[i]));
  assert.deepEqual(free.atCap, []);
  assert.equal(forced.build.values[pd], top[pd]);
  assert.deepEqual(forced.atCap, ['pd']);
});

test('a preferred badge outranks its group and a zero one is never equipped', () => {
  const q = { ...at(home), priorities: { Shooting: 3 }, count: 1 }, tier = (r, id) => r.equipped[badge(id)];
  const [plain] = optimize(q, { effort: .1 }).results, [picky] = optimize({ ...q, prefer: { hustler: 3, 'corner-spot-up': 0 } }, { effort: .1 }).results;
  assert.ok(tier(plain, 'corner-spot-up') > 0);
  assert.equal(tier(picky, 'corner-spot-up'), 0);
  assert.ok(tier(picky, 'hustler') > tier(plain, 'hustler'));
  assert.throws(() => optimize({ ...q, prefer: { hustler: 4 } }), /0-3/);
});

test('a preferred stat goes up and earns its share of the score', () => {
  const q = { position: 'PF', height: [84, 84], weight: [270, 270], bodies: ['Slim'], priorities: { Defense: 3, Finishing: 2 }, count: 1 }, stat = (r, id) => r.build.values[IDX[id]];
  const [plain] = optimize(q, { effort: .2 }).results, [picky] = optimize({ ...q, prefer: { ac: 2, sd: 3 } }, { effort: .2 }).results;
  for (const id of ['ac', 'sd']) assert.ok(stat(picky, id) >= stat(plain, id) + 15, `${id} ${stat(plain, id)} -> ${stat(picky, id)}`);
  const badges = picky.equipped.reduce((s, t, i) => s + TIER_POINTS[t] * worth(BADGES[i], q.priorities[BADGES[i].group] ?? 0), 0);
  const stats = [['ac', 2], ['sd', 3]].reduce((s, [id, p]) => s + (stat(picky, id) - 25) / 74 * 15 * p, 0);
  assert.ok(Math.abs(picky.score - badges - stats - picky.total * .001) < .001);
});

test('player ratings steer the loadout, and naming a badge overrides them', () => {
  const b = decode('SF.82.87.200.Narrow.None.83-96-97-70-25-25-25-25-25-70-25-84-97-91-26-94-90-89-80-71-95-95');
  const worn = (id, query) => describe(b, query).equipped[badge(id)], evenly = { priorities: { Finishing: 2, Defense: 2 } };
  assert.equal(worn('hustler', evenly), 0);
  assert.equal(worn('hustler', { ...evenly, prefer: { hustler: 3 } }), 4);
  const { free, buys } = loadout({ ...b, equipped: BADGES.map(() => 0) });
  assert.equal(free, 137);
  const weights = buys.filter(x => BADGE_EFFECTS[x.id]).map(x => ratingWeight(x.id));
  assert.ok(weights.includes(.5));
  assert.deepEqual(weights, weights.toSorted((a, b) => b - a));
});

test('a badge with no known effect only counts when asked for by name', () => {
  const q = { ...at(home), priorities: { Defense: 3 }, count: 1 }, unknown = BADGES.filter(b => !BADGE_EFFECTS[b.id]).map(b => b.id);
  const [plain] = optimize(q, { effort: .1 }).results, [asked] = optimize({ ...q, prefer: Object.fromEntries(unknown.map(id => [id, 3])) }, { effort: .1 }).results;
  assert.ok(unknown.length);
  assert.ok(unknown.every(id => !plain.nextUp.some(n => n.id === id)));
  assert.ok(unknown.some(id => asked.equipped[badge(id)] > plain.equipped[badge(id)]));
});

test('the same query gives the same answer', () => {
  assert.deepEqual(optimize(QUERIES.shooter, { effort: .05 }), optimize(QUERIES.shooter, { effort: .05 }));
});

test('progress rises to 1 and carries the best build so far', () => {
  const seen = [];
  const { results } = optimize({ ...at(home), count: 2 }, { effort: .05, onProgress: (f, best) => seen.push([f, best]) });
  assert.ok(seen.every(([f], i) => i === 0 || f >= seen[i - 1][0]));
  assert.deepEqual(seen.at(-1), [1, results[0]]);
});

test('impossible requests say what breaks them', () => {
  const c = caps(home), low = c.findIndex(n => n < 99), own = at(home);
  const none = (q, ...patterns) => { const r = optimize(q, { effort: .05 }); assert.deepEqual(r.results, []); for (const p of patterns) assert.match(r.reason, p); };
  none({ ...own, stats: { [ATTRS[low].id]: c[low] + 1 } }, /caps/, new RegExp(`${ATTRS[low].name}.*tops out at ${c[low]}`));
  none({ ...own, stats: Object.fromEntries(ATTRS.map((a, i) => [a.id, c[i]])) }, /The bar is the limit/);
  none({ takeovers: ['smooth-operator', 'team-riser'] }, /Team Riser.*not available/);
  none({ weight: [181, 184] }, /No legal/);
});

test('a maximum holds a stat down, the bar still fills, and impossible ones say so', () => {
  const q = { position: 'PF', height: [84, 84], weight: [270, 270], bodies: ['Slim'], priorities: { Defense: 3, Finishing: 3 }, max: { pa: 25, pc: 25, mr: 40 }, count: 2 };
  const { results } = optimize(q, { effort: .1 });
  assert.equal(results.length, 2);
  for (const r of results) {
    for (const [id, n] of Object.entries(q.max)) assert.ok(r.build.values[IDX[id]] <= n, id);
    assert.equal(r.bar, 99);
    assert.ok(r.nextUp.every(x => Object.entries(x.needs).every(([id, n]) => n <= (q.max[id] ?? 99))));
  }
  const why = extra => optimize({ ...q, ...extra }, { effort: .05 }).reason;
  assert.match(why({ stats: { pa: 60 } }), /Your maximums rule this out.*Pass Accuracy/);
  assert.match(why({ max: Object.fromEntries(ATTRS.map(a => [a.id, 40])) }), /maximums are too low/);
  assert.throws(() => optimize({ ...q, max: { pa: 20 } }), /25 to 99/);
});

test('stats raised only for badge budget can drop without losing an equipped badge', () => {
  const b = decode('PF.84.89.270.Slim.None.83-96-97-85-25-25-25-25-25-25-88-89-97-74-25-96-97-80-75-85-85-86.0000344400000000000000000000003305054435503');
  const { budgetOnly, points: before } = describe(b), low = [...b.values];
  assert.deepEqual(budgetOnly.map(x => x.id).sort(), ['dl', 'pc']);
  for (const x of budgetOnly) low[IDX[x.id]] = x.enough;
  const tiers = badgeTiers(low);
  assert.ok(b.equipped.every((t, i) => t <= tiers[i]));
  assert.equal(before - badgePoints('PF', tiers), budgetOnly.reduce((s, x) => s + x.points, 0));
  assert.ok(!describe(b, { prefer: { pc: 1 } }).budgetOnly.some(x => x.id === 'pc'));
});

test('every benched badge comes with a swap that works and spares must-haves', () => {
  const b = decode('PF.84.89.270.Slim.None.83-96-99-85-25-25-25-25-25-25-28-89-97-74-72-96-97-81-78-85-85-89.0000344400000000000000000000003005054435510');
  const must = { 'tough-ankles': 5, intimidator: 5 }, r = describe(b, { badges: must, priorities: { Finishing: 3, Defense: 3 }, prefer: { gymnast: 0 } });
  assert.ok(r.benched.some(x => x.id === 'gymnast' && x.tier === 5));
  for (const x of r.benched) {
    const equipped = [...r.equipped];
    equipped[badge(x.id)] = x.tier;
    for (const d of x.drop) { assert.equal(equipped[badge(d.id)], d.from); assert.ok(d.to >= (must[d.id] ?? 0)); equipped[badge(d.id)] = d.to; }
    assert.deepEqual(loadout({ ...b, equipped }).problems, [], x.id);
  }
});

test('malformed queries throw', () => {
  for (const q of [{ badges: { nope: 3 } }, { badges: { locks: 6 } }, { stats: { zz: 50 } }, { takeovers: ['nope'] }, { takeovers: 'hound' }, { priorities: { Offense: 1 } }, { height: [80, 75] }, { position: 'XX' }, { count: 0 }])
    assert.throws(() => optimize(q), Error, JSON.stringify(q));
});

test('the search moves points out of a stat that only fills the badge budget', () => {
  const query = { ...at({ position: 'SG', height: 77, wingspan: 77, weight: 185, body: 'Slim', anomaly: 'None' }), badges: { locks: 3, 'corner-spot-up': 3 }, priorities: { Defense: 3, Shooting: 2 }, prefer: { hustler: 3 }, count: 1 }; // keeps the 364 bar independent of player ratings
  for (const seed of [1, 2, 3, 4]) assert.ok(optimize(query, { seed, effort: .5 }).results[0].score > 364, `seed ${seed}`);
});

test('no brute-forced build beats the optimizer', () => {
  const thresholds = (i, liked) => [...new Set([25, ...(liked ? [40, 55, 70, 80, 89] : []), ...BADGES.flatMap(b => b.tiers.flat(2)).filter(([a]) => a === i).map(([, n]) => n)])];
  for (const [free, given, prefer = {}] of [
    [['mr', 'mv', 'tp', 'sm'], { Shooting: 3, Playmaking: 1 }], [['pd', 'ls', 'sr', 'st'], { Defense: 3, Shooting: 2 }],
    [['dl', 'cs', 'vt', 'dd'], { Finishing: 2, Playmaking: 3 }], [['bh', 'sp', 'pa', 'sm'], {}],
    [['ac', 'rb', 'st', 'sr'], { Defense: 2 }, { ac: 2, rb: 1 }],
  ]) {
    const start = optimize({ ...at(home), priorities: given, count: 1 }, { effort: .05 }).results[0].build.values;
    const ids = free.map(id => IDX[id]), stats = Object.fromEntries(ATTRS.flatMap((a, i) => ids.includes(i) ? [] : [[a.id, start[i]]]));
    const floor = start.map((n, i) => ids.includes(i) ? 25 : n), c = caps(home);
    const p = BADGES.map(b => worth(b, Object.keys(given).length ? given[b.group] ?? 0 : 1)), order = [...new Set(p)].filter(Boolean).sort((a, b) => b - a);
    let best = 0, tried = 0;
    const walk = (k, v) => {
      if (k < ids.length) { for (const n of thresholds(ids[k], prefer[free[k]])) if (n <= c[ids[k]]) { const w = [...v]; w[ids[k]] = n; walk(k + 1, w); } return; }
      const w = applyLinks(v);
      if (w.some((n, i) => n > c[i]) || spend(w) > budget(home)) return;
      tried++;
      const tiers = badgeTiers(w), total = badgeTotal(tiers);
      let left = badgePoints('SG', tiers), value = Object.entries(prefer).reduce((s, [id, x]) => s + (w[IDX[id]] - 25) / 74 * 15 * x, 0);
      for (const g of order) { const take = Math.min(left, points(tiers.filter((_, i) => p[i] === g))); value += take * g; left -= take; }
      best = Math.max(best, value + total * .001);
    };
    walk(0, floor);
    const { results: [r] } = optimize({ ...at(home), stats, priorities: given, prefer, count: 1 }, { effort: .25 });
    assert.ok(tried > 100, `${tried} builds tried`);
    assert.ok(r.score >= best - 1e-6, `${free}: optimizer ${r.score}, brute force ${best} over ${tried} builds`);
  }
});

test('cli commands print results and fail helpfully', () => {
  const run = (args, input) => spawnSync(process.execPath, [fileURLToPath(new URL('../cli.js', import.meta.url)), ...args], { encoding: 'utf8', input });
  const lastClick = /Finish with a stat above 89/;
  assert.match(run(['evaluate', 'PF.84.89.290.Bulky.Playmaking.83-96-95-87-25-25-25-25-25-25-95-89-87-63-25-96-97-76-46-95-81-95']).stdout, lastClick);
  assert.doesNotMatch(run(['evaluate', 'PF.84.89.270.Slim.None.83-96-90-87-25-25-25-25-25-25-88-89-97-74-72-96-90-81-60-83-85-91']).stdout, lastClick);
  const found = run(['optimize', '--query', '-', '--effort', '0.05', '--json'], JSON.stringify({ ...at(home), count: 2 }));
  assert.equal(found.status, 0, found.stderr);
  const [a, b] = JSON.parse(found.stdout).results;
  assert.deepEqual(JSON.parse(run(['evaluate', a.code, '--json']).stdout).problems, []);
  assert.deepEqual(JSON.parse(run(['compare', a.code, b.code, '--json']).stdout).badges, b.versusBest);
  assert.match(run(['caps', "6'5", '6ft7', '200', '--position', 'SG']).stdout, /Three-Point Shot/);
  assert.match(run(['caps', "6'5", '6ft7', '200']).stderr, /needs --position/);
  assert.match(run(['caps', "7'0", "7'5", '270', 'Slim', '--position', 'SG']).stderr, /Not a legal Shooting Guard body.*legal at PF, C/);
  const bully = run(['optimize', '--position', 'PF', '--finishing', '2', '--defense', '3', '--badge', 'rim-saver:3', '--prefer', 'aerial-assault=0', '--prefer', 'rb=2', '--count', '1', '--effort', '0.05', '--json']);
  const { results: [big] } = JSON.parse(bully.stdout), bare = big.code.split('.').slice(0, 7).join('.');
  const saved = JSON.parse(run(['evaluate', big.code, '--json']).stdout);
  assert.deepEqual([saved.equipped, saved.code, saved.problems], [big.equipped, big.code, []]);
  assert.match(run(['evaluate', bare]).stdout, /Suggested loadout/);
  assert.match(run(['evaluate', `${bare}.${'5'.repeat(BADGES.length)}`]).stdout, /Problems[^]*equipped badges cost/);
  const off = JSON.parse(run(['swap', big.code, 'rim-saver:0', '--json']).stdout), freed = TIER_POINTS[big.equipped[badge('rim-saver')]];
  assert.equal(off.free, big.points - points(big.equipped) + freed);
  assert.ok(off.buys.length && off.buys.every(x => x.cost <= off.free));
  assert.equal(JSON.parse(run(['swap', off.code, `rim-saver:${big.equipped[badge('rim-saver')]}`, '--json']).stdout).code, big.code);
  assert.match(run(['swap', big.code, 'limitless-shooter:5']).stderr, /not unlocked/);
  assert.match(run(['evaluate', big.code, '--badge', 'limitless-shooter:5']).stderr, /cannot equip all/);
  const dunker = 'PF.84.89.270.Slim.None.66-96-87-25-25-25-25-25-88-25-87-89-97-74-72-96-97-80-50-83-85-95';
  const low = flags => JSON.parse(run(['evaluate', dunker, '--finishing', '2', '--json', ...flags]).stdout).leftLow;
  assert.deepEqual(low([]), ['sd', 'ac']);
  assert.deepEqual(low(['--prefer', 'sd=1']), ['ac']);
  const held = run(['optimize', '--position', 'PF', '--defense', '3', '--max', 'pa=25', '--count', '1', '--effort', '0.05', '--json']);
  assert.equal(JSON.parse(held.stdout).results[0].build.values[IDX.pa], 25);
  assert.match(run(['optimize', '--max', 'zz=25']).stderr, /Cannot read --max "zz=25"/);
  assert.match(run(['badges', 'locks']).stdout, /pd 64/);
  assert.match(run(['takeovers']).stdout, /smooth-operator/);
  const typo = run(['optimize', '--badge', 'limitles-shooter:5']);
  assert.equal(typo.status, 1);
  assert.match(typo.stderr, /limitless-shooter/);
  const both = run(['optimize', '--position', 'PF', '--takeover', 'paint-controller', '--takeover', 'rim-rocker', '--count', '1', '--effort', '0.05', '--json']);
  assert.equal(both.status, 0, both.stderr);
  for (const id of ['paint-controller', 'rim-rocker']) assert.ok(JSON.parse(both.stdout).results[0].takeovers.includes(id), id);
  assert.match(run(['optimize', '--height', "6'5", '--height', "6'6"]).stderr, /--height was given more than once/);
  assert.match(run(['optimize', '--position', 'SF', '--anomaly', 'Defense']).stderr, /Small Forward anomaly.*Available: None, Shooting, Playmaking/);
  const quick = run(['optimize', '--query', '-', '--effort', '0.05', '--prefer', 'ac=3', '--json'], JSON.stringify({ ...at(home), count: 1 }));
  assert.ok(JSON.parse(quick.stdout).results[0].build.values[IDX.ac] > a.build.values[IDX.ac]);
  const impossible = run(['optimize', '--stat', 'id=99']);
  assert.equal(impossible.status, 2);
  assert.match(impossible.stdout, /caps/);
});
