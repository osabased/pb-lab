import { BADGES, IDX, POSITIONS, TIERS } from './data.js';
import { MIN } from './build.js';
import { BADGE_EFFECTS } from './effects.js';
import { ratingWeight } from './ratings.js';
import { optimize } from './optimize.js';

// What a player does on the court, with the badges that help and the stats it is felt in. Read from badge descriptions, not measured.
export const PLAYS = [
  { id: 'dunk', side: 'offense', group: 'Finishing', label: 'Dunk on people', you: 'You dunk on people', badges: ['high-flyer', 'traffic-finisher'], stats: ['dd', 'vt'] },
  { id: 'lobs', side: 'offense', group: 'Finishing', label: 'Catch lobs', you: 'You catch lobs', badges: ['alley-oop-finisher'], stats: ['vt'] },
  { id: 'floor', side: 'offense', group: 'Physicals', label: 'Run the floor', you: 'You run the floor', badges: [], stats: ['sp', 'ac'], least: { sp: 85, ac: 80 } },
  { id: 'layup', side: 'offense', group: 'Finishing', label: 'Drive and lay it up', you: 'You drive for layups', badges: ['perfect-lays', 'relentless-finisher', 'gymnast', 'aerial-assault'], stats: ['dl'] },
  { id: 'putbacks', side: 'offense', group: 'Finishing', label: 'Crash for putbacks', you: 'You crash for putbacks', badges: ['putback-finisher', 'rebound-chaser'], stats: ['rb'] },
  { id: 'catch', side: 'offense', group: 'Shooting', label: 'Shoot threes off the catch', you: 'You shoot off the catch', badges: ['limitless-shooter', 'corner-spot-up', 'catch-and-pop', 'tunnel-vision'], stats: ['tp'] },
  { id: 'pullup', side: 'offense', group: 'Shooting', label: 'Pull up off the dribble', you: 'You pull up off the dribble', badges: ['formless-shooter', 'space-maker', 'limitless-shooter'], stats: ['mr', 'bh'] },
  { id: 'mid', side: 'offense', group: 'Shooting', label: 'Hit midrange shots', you: 'You shoot midrange', badges: ['midrange-maestro', 'fade-artist', 'quick-draw'], stats: ['mr'] },
  { id: 'ankles', side: 'offense', group: 'Playmaking', label: 'Break ankles', you: 'You break ankles', badges: ['soul-snatcher', 'quick-handles', 'tireless-handles', 'glove'], stats: ['bh', 'sm'] },
  { id: 'pass', side: 'offense', group: 'Playmaking', label: 'Set up teammates', you: 'You set up teammates', badges: ['dimer', 'quick-pass', 'dish-out'], stats: ['pa'] },
  { id: 'post', side: 'offense', group: 'Playmaking', label: 'Score in the post', you: 'You score in the post', badges: ['deep-post-bag', 'paint-king', 'post-footwork'], stats: ['pc', 'sr'] },
  { id: 'fouls', side: 'offense', group: 'Shooting', label: 'Draw fouls', you: 'You draw fouls', badges: ['whistle-wizard'], stats: ['ft'] },
  { id: 'picks', side: 'offense', group: 'Physicals', label: 'Set screens', you: 'You set screens', badges: ['iron-screens'], stats: ['sr'] },
  { id: 'lock', side: 'defense', group: 'Defense', label: 'Lock up ball handlers', you: 'You lock up ball handlers', badges: ['locks', 'intimidator', 'tough-ankles'], stats: ['pd', 'ls'] },
  { id: 'block', side: 'defense', group: 'Defense', label: 'Block shots', you: 'You block shots', badges: ['rim-saver', 'trampoline'], stats: ['bl', 'id'] },
  { id: 'chase', side: 'defense', group: 'Defense', label: 'Chase people down', you: 'You chase people down', badges: ['lurker'], stats: ['bl', 'sp'] },
  { id: 'steal', side: 'defense', group: 'Defense', label: 'Pick pockets', you: 'You go for steals', badges: ['thief'], stats: ['st'] },
  { id: 'bigs', side: 'defense', group: 'Defense', label: 'Guard big men', you: 'You guard big men', badges: ['post-lockdown', 'rim-saver'], stats: ['id', 'sr'] },
  { id: 'boards', side: 'defense', group: 'Defense', label: 'Grab every rebound', you: 'You grab rebounds', badges: ['rebound-chaser'], stats: ['rb'] },
];
export const PLAY = Object.fromEntries(PLAYS.map(p => [p.id, p]));

// Asked only when none of `covered` was picked. `after` limits a question to players who picked that play.
export const GAPS = [
  { id: 'shoot', label: 'Shoot jumpers', you: 'You shoot jumpers', covered: ['catch', 'pullup', 'mid'], badges: ['limitless-shooter', 'corner-spot-up', 'midrange-maestro', 'tunnel-vision'], stats: ['tp', 'mr'], never: ['mr', 'tp', 'mv', 'ft'] },
  { id: 'pass', label: 'Pass', you: 'You pass', covered: ['pass'], badges: ['dimer', 'quick-pass'], stats: ['pa'], never: ['pa'] },
  { id: 'post', label: 'Post up', you: 'You post up', covered: ['post'], badges: ['deep-post-bag', 'post-footwork'], stats: ['pc'], never: ['pc'] },
  { id: 'screens', label: 'Fight over screens', you: 'You fight over screens', covered: [], after: 'lock', badges: ['navigator'], stats: [], never: [] },
];
export const gapsFor = does => GAPS.filter(g => !g.covered.some(id => does.includes(id)) && (!g.after || does.includes(g.after)));

export const MORE = [['st', 'Steals'], ['sp', 'Speed'], ['ac', 'First step'], ['tp', 'Threes'], ['dd', 'Dunking'], ['bl', 'Blocks'], ['rb', 'Rebounds'], ['pd', 'On-ball defense'], ['bh', 'Handles'], ['pa', 'Passing'], ['sr', 'Strength']];
export const EMPTY = { does: [], star: [], gaps: {}, more: {}, drop: [], keep: [] };

// Badge id -> { weight, you } for everything the player said they do.
export function reasons({ does = [], star = [], gaps = {} }) {
  const out = {}, add = (list, weight, you) => { for (const id of list) if ((out[id]?.weight ?? 0) < weight) out[id] = { weight, you }; };
  for (const id of does) add(PLAY[id].badges, star.includes(id) ? 3 : 2, PLAY[id].you);
  for (const g of gapsFor(does)) if (gaps[g.id] === 'yes' || gaps[g.id] === 'sometimes') add(g.badges, gaps[g.id] === 'yes' ? 2 : 1, g.you);
  return out;
}

// What "never" holds down. A stat a tapped play is felt in stays free, such as free throws for someone who draws fouls.
export function neverStats({ does = [], gaps = {}, more = {} }) {
  const felt = does.flatMap(id => PLAY[id].stats);
  return gapsFor(does).filter(g => gaps[g.id] === 'never').map(g => ({ id: g.id, stats: g.never.filter(s => !more[s] && !felt.includes(s)) })).filter(g => g.stats.length);
}
// What every tapped play is promised: its main badge at Diamond, and at Amethyst for a specialty. Dropping that badge waives it.
const PROMISED = TIERS.indexOf('Diamond'), TOP = TIERS.indexOf('Amethyst');
export function needs({ does = [], star = [], more = {}, drop = [] }, tierOf = id => star.includes(id) ? TOP : PROMISED) {
  const badges = {}, stats = { ...more };
  for (const id of does) {
    const { badges: [main], least = {} } = PLAY[id];
    if (main && !drop.includes(main)) badges[main] = Math.max(badges[main] ?? 0, tierOf(id));
    for (const [s, n] of Object.entries(least)) stats[s] = Math.max(stats[s] ?? 0, n);
  }
  return { badges, stats };
}
// Tapped plays without a Diamond badge. Judged by a play's best badge, and plays without badges cannot be judged.
export const unserved = ({ does = [], drop = [] }, equipped) => does.filter(id => PLAY[id].badges.length && !drop.includes(PLAY[id].badges[0]) && !BADGES.some((b, k) => PLAY[id].badges.includes(b.id) && equipped[k] >= PROMISED));

// The score cannot see height and lands on 5'9" for about 5% more than a 6'2" body, so point guards start at 6'1".
// Centers land on 6'9" for about 1%, so they start at 6'11".
const SHORTEST = { PG: 73, C: 83 };
const heightsAt = position => SHORTEST[position] ? [SHORTEST[position], POSITIONS[position].height[1]] : null;
const SPARE = .15; // Unasked badges still count a little, so leftover points go to something useful.
const BODY_FEEL = .2; // Physicals matter on every play, and at this weight they cost next to no badges.
export function toQuery(wish) {
  const { position, anomalies = ['None'], does = [], star = [], gaps = {}, more = {}, drop = [], keep = [] } = wish, prefer = {}, max = {}, why = reasons(wish);
  for (const b of BADGES) prefer[b.id] = why[b.id]?.weight ?? (BADGE_EFFECTS[b.id] ? SPARE * ratingWeight(b.id) : 0);
  const feel = (list, n) => { for (const s of list) prefer[s] = Math.max(prefer[s] ?? 0, n); };
  feel(['sp', 'ac', 'sr', 'vt', 'sm'], BODY_FEEL);
  for (const id of does) feel(PLAY[id].stats, star.includes(id) ? 1.5 : .5);
  for (const g of gapsFor(does)) {
    if (gaps[g.id] === 'yes') feel(g.stats, .5);
    if (gaps[g.id] === 'never') for (const b of g.badges) prefer[b] = 0;
  }
  for (const g of neverStats(wish)) for (const s of g.stats) max[s] = MIN;
  for (const id of keep) prefer[id] = 3;
  for (const id of drop) prefer[id] = 0;
  return { position, anomalies, prefer, max, stats: more, height: heightsAt(position), priorities: { Finishing: 0, Shooting: 0, Playmaking: 0, Defense: 0 }, noBronze: true, count: 1 };
}

const LIFT_ORDER = ['post', 'pass', 'shoot'];
function search(wish, badges, effort, probe = false, stats = wish.more) {
  const query = { ...toQuery(wish), badges, stats }, out = optimize(query, { effort, probe });
  if (out.results.length || !Object.keys(query.max).length) return out;
  // The game only takes a full bar, so a body can need points in something the player never does. Give up one "never" before all of them.
  const free = optimize({ ...query, max: {} }, { effort, probe: true });
  if (!free.results.length) return free;
  const never = neverStats(wish).sort((a, b) => LIFT_ORDER.indexOf(a.id) - LIFT_ORDER.indexOf(b.id));
  if (never.length > 1) for (const g of never) {
    const max = Object.fromEntries(Object.entries(query.max).filter(([s]) => !g.stats.includes(s))), tried = optimize({ ...query, max }, { effort, probe });
    if (tried.results.length) return tried;
  }
  return optimize({ ...query, max: {} }, { effort, probe });
}
const sum = o => Object.values(o).reduce((s, n) => s + n, 0);
// Keeps the promise to every tapped play, with the specialties as high as they go. No results when this position cannot.
function promised(wish, effort) {
  const at = (stars, probe) => { const tierOf = id => stars.includes(id) ? TOP : PROMISED, { badges, stats } = needs(wish, tierOf); return { ...search(wish, badges, effort, probe, stats), level: sum(needs({ ...wish, does: wish.star }, tierOf).badges) }; };
  const all = at(wish.star);
  if (all.results.length || !wish.star.length) return all;
  const least = at([], true);
  if (!least.results.length) return least;
  const one = wish.star.length > 1 ? PLAYS.filter(p => wish.star.includes(p.id)).map(p => at([p.id])).filter(o => o.results.length) : [];
  return one.length ? pickBest(one) : at([]);
}
// For answers that cannot all be promised, such as an old draft: whatever scores best.
function best(wish, effort) {
  const main = PLAYS.filter(p => wish.star.includes(p.id)).map(p => p.badges[0]).filter((id, i, all) => id && all.indexOf(id) === i && !wish.drop.includes(id)), top = Object.fromEntries(main.map(id => [id, 5]));
  if (!main.length) return { ...search(wish, {}, effort), level: 0 };
  const all = search(wish, top, effort);
  if (all.results.length) return { ...all, level: sum(top) };
  // Each specialty in turn gets the highest tier it can have next to the ones before it, from both ends so the order of taps does not matter.
  const ladder = order => {
    let must = {}, out = null;
    for (const id of order) for (const tier of [5, 4, 3]) {
      const next = { ...must, [id]: tier }, last = id === order.at(-1);
      if (order.every(x => next[x] === 5)) continue;
      const tried = search(wish, next, effort, !last);
      if (tried.results.length) { must = next; out = last ? tried : null; break; }
    }
    return { ...out ?? search(wish, must, effort), level: sum(must), short: Object.keys(must).length < main.length };
  };
  if (main.length < 2) return ladder(main);
  const climbs = [ladder(main), ladder([...main].reverse())];
  // One specialty at Amethyst with nothing left for the other can be worse than both a little lower.
  if (climbs.every(o => o.short)) for (const tiers of [[4, 4], [4, 3], [3, 4]]) {
    const both = Object.fromEntries(main.map((id, i) => [id, tiers[i]])), tried = search(wish, both, effort);
    if (tried.results.length) { climbs.push({ ...tried, level: sum(both) }); if (tiers[0] === tiers[1]) break; }
  }
  return pickBest(climbs);
}
const LEVEL_WORTH = 5;
// An anomaly is one more thing to get right in the game, so it has to be clearly better.
const ANOMALY_EDGE = 1.05;
const rate = o => o.results[0] ? o.results[0].score + LEVEL_WORTH * o.level : -1;
const odd = o => o.results[0] && o.results[0].build.anomaly !== 'None';
export const pickBest = outs => outs.reduce((a, b) => rate(b) / (odd(b) ? ANOMALY_EDGE : 1) > rate(a) / (odd(a) ? ANOMALY_EDGE : 1) ? b : a);
export const positionsFor = wish => wish.position ? [wish.position] : Object.keys(POSITIONS);
export const anomalySets = ({ position, anomalies }) => anomalies ? [anomalies] : [['None'], POSITIONS[position].anomalies.filter(a => a !== 'None')];
// One answer per position, with and without an anomaly, for pickBest.
export function candidates(asked, { effort = 1 } = {}) {
  const wish = { ...EMPTY, ...asked };
  return positionsFor(wish).flatMap(position => anomalySets({ ...wish, position }).map(anomalies => (wish.loose ? best : promised)({ ...wish, position, anomalies }, effort)));
}
export function findBuild(wish, options) {
  const out = pickBest(candidates(wish, options));
  return out.results.length || wish.loose ? out : pickBest(candidates({ ...wish, loose: true }, options));
}

// The next value worth asking for: the next badge tier this stat feeds, or a visible step up. Null at the top.
export function nextLevel(id, now) {
  if (now >= 99) return null;
  const steps = BADGES.flatMap(b => b.tiers.flatMap(routes => routes.flatMap(r => r.flatMap(([i, n]) => i === IDX[id] && n > now + 1 ? [n] : []))));
  const next = Math.min(...steps, 99);
  return now < 55 ? Math.max(60, next) : next <= now + 15 ? next : now + 10;
}

// Without the player's own answers (a shared link), what the build already wears says how it plays.
export const wishFrom = build => ({ ...EMPTY, keep: BADGES.filter((_, k) => build.equipped?.[k] >= TIERS.indexOf('Gold')).map(b => b.id) });

// ---------- which plays go together ----------
const FIT_EFFORT = .03;
const within = (a, b) => ['badges', 'stats'].every(k => Object.entries(a[k]).every(([id, n]) => (b[k][id] ?? 0) >= n));
const possible = [], impossible = [];
let lucky = Object.keys(POSITIONS);
// Whether some body can have all of it at once. Anything easier than a known yes is a yes, and anything harder than a known no is a no.
export function canHave(need, effort = FIT_EFFORT) {
  if (possible.some(x => within(need, x))) return true;
  if (impossible.some(x => within(x, need))) return false;
  const at = lucky.find(position => optimize({ position, anomalies: POSITIONS[position].anomalies, height: heightsAt(position), ...need, count: 1 }, { effort, probe: true }).results.length);
  if (at) lucky = [at, ...lucky.filter(p => p !== at)];
  (at ? possible : impossible).push(need);
  return !!at;
}

// Specialties are held at Amethyst only while that is still possible.
const goal = (wish, can) => can(needs(wish)) ? id => wish.star.includes(id) ? TOP : PROMISED : () => PROMISED;
const without = (xs, id) => xs.filter(x => x !== id);
const plus = (wish, id) => ({ ...wish, does: [...without(wish.does, id), id] });
export const starred = (wish, id) => ({ ...wish, star: [...without(wish.star, id), id].slice(-2) });

export const fitsNow = (wish, can = canHave) => can(needs(wish, () => PROMISED));
export const playFits = (wish, id, can = canHave) => can(needs(plus(wish, id), goal(wish, can)));
export const starFits = (wish, id, can = canHave) => can(needs(starred(wish, id)));
const MAX_WAYS = 60; // Drafts from before plays went dim can hold every play, and trying every mix of those takes minutes.
const combos = (xs, n) => n ? xs.flatMap((x, i) => combos(xs.slice(i + 1), n - 1).map(rest => [x, ...rest])) : [[]];
// Up to three ways to make room for a play, each dropping as few picks as possible, with specialties kept where they can be.
export function swapsFor(wish, id, can = canHave) {
  const next = plus(wish, id), tierOf = goal(wish, can), old = without(wish.does, id), fits = out => can(needs({ ...next, does: next.does.filter(x => !out.includes(x)) }, tierOf));
  if (!fits(old)) return [];
  const clash = old.filter(x => !fits(without(old, x))), rest = old.filter(x => !clash.includes(x)), stars = out => out.filter(x => wish.star.includes(x)).length;
  for (let n = 0, ways = 1; n <= rest.length && ways <= MAX_WAYS; n++, ways = ways * (rest.length - n + 1) / n) {
    const found = combos(rest, n).map(more => old.filter(x => clash.includes(x) || more.includes(x))).filter(fits);
    if (found.length) return found.sort((a, b) => stars(a) - stars(b)).slice(0, 3);
  }
  const kept = [];
  for (const x of rest.sort((a, b) => stars([b]) - stars([a]))) if (fits(old.filter(y => y !== x && !kept.includes(y)))) kept.push(x);
  return [old.filter(x => !kept.includes(x))];
}
