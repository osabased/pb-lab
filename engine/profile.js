import { ATTRS, BADGES, IDX, TAKEOVERS, TIERS, TIER_POINTS } from './data.js';
import { takeovers } from './build.js';
import { PLAY } from './plays.js';

const axis = (id, side, name, stats, badges, adjective, noun, best) => ({ id, side, name, stats, badges, adjective, noun, best });
// The three sides and their parts are this site's own grouping; the game has no such categories.
export const AXES = [
  axis('dunking', 'Offense', 'Dunking', ['dd', 'sd'], ['high-flyer', 'traffic-finisher', 'alley-oop-finisher', 'putback-finisher'], 'High-Flying', 'Rim Runner', true),
  axis('layups', 'Offense', 'Layups', ['dl', 'cs'], ['perfect-lays', 'relentless-finisher', 'gymnast', 'aerial-assault'], 'Slashing', 'Slasher'),
  axis('shooting', 'Offense', 'Shooting', ['tp', 'mr'], ['quick-draw', 'fade-artist', 'corner-spot-up', 'limitless-shooter', 'midrange-maestro', 'tunnel-vision', 'catch-and-pop', 'formless-shooter', 'relentless-shooter'], 'Sharpshooting', 'Sniper'),
  axis('handles', 'Offense', 'Handles', ['bh'], ['soul-snatcher', 'glove', 'tireless-handles', 'quick-handles', 'space-maker'], 'Ankle-Breaking', 'Shot Creator'),
  axis('post', 'Offense', 'Post game', ['pc'], ['deep-post-bag', 'paint-king', 'post-footwork'], 'Post-Up', 'Post Scorer'),
  axis('perimeter', 'Defense', 'Perimeter', ['pd', 'ls'], ['locks', 'intimidator', 'tough-ankles', 'navigator', 'relentless-lockdown'], 'Lockdown', 'Stopper'),
  axis('paint', 'Defense', 'Paint', ['id'], ['post-lockdown'], 'Bruising', 'Anchor'),
  axis('blocks', 'Defense', 'Blocks', ['bl'], ['rim-saver', 'lurker'], 'Shot-Blocking', 'Rim Protector'),
  axis('steals', 'Defense', 'Steals', ['st'], ['thief'], 'Ball-Hawking', 'Thief'),
  axis('passing', 'Team-play', 'Passing', ['pa'], ['dimer', 'quick-pass', 'dish-out'], 'Playmaking', 'Floor General'),
  axis('rebounds', 'Team-play', 'Rebounds', ['rb'], ['rebound-chaser'], 'Glass-Cleaning', 'Glass Cleaner'),
  axis('screens', 'Team-play', 'Screens', ['sr'], ['iron-screens'], 'Screen-Setting', 'Screener'),
  axis('running', 'Team-play', 'Speed + stamina', ['sp', 'sm'], ['hustler', 'fast-breaker'], 'Nonstop', 'Engine'),
];

const BADGE_LIFT = 30, PLAY_LIFT = 15, GOLD = TIERS.indexOf('Gold');
export function profile(build, { does = [], star = [] } = {}) {
  const lift = a => Math.max(0, ...does.filter(id => PLAY[id].stats.some(s => a.stats.includes(s)) || PLAY[id].badges.some(b => a.badges.includes(b))).map(id => star.includes(id) ? 2 * PLAY_LIFT : PLAY_LIFT));
  return AXES.map(a => {
    const v = a.stats.map(id => build.values[IDX[id]]), parts = a.stats.map((id, i) => `${ATTRS[IDX[id]].name} ${v[i]}`).join(' and ');
    const worn = BADGES.reduce((s, b, k) => s + (a.badges.includes(b.id) ? TIER_POINTS[build.equipped?.[k] ?? 0] : 0), 0);
    const value = Math.round(a.best ? Math.max(...v) : v.reduce((s, n) => s + n, 0) / v.length);
    // Stats raised only to unlock badge points say little about how a build plays, so worn badges lift the ones that count. Layups are the usual filler.
    return { ...a, value, backed: lift(a) > 0 || BADGES.some((b, k) => a.badges.includes(b.id) && build.equipped?.[k] >= GOLD), strength: value + Math.min(a.id === 'layups' ? BADGE_LIFT / 3 : BADGE_LIFT, worn) + lift(a), from: v.length === 1 ? parts : `${a.best ? 'Best' : 'Average'} of ${parts}` };
  });
}

// First match wins, so the rarer personalities come first.
const PREFIXES = [
  ['Egoist', 'never passes, scores every way and takes the ball', p => p.passing <= 40 && p.steals >= 80 && p.scoring >= 85],
  ['Ball-Hog', 'dribbles and scores, never passes', p => p.passing <= 40 && p.handles >= 88 && p.scoring >= 85],
  ['No-Fun', 'smothers the ball, blocks shots and never shares', p => p.passing <= 40 && p.perimeter >= 88 && p.blocks >= 85],
  ['Selfless', 'passes first and leaves the scoring to others', p => p.passing >= 88 && Math.max(p.dunking, p.shooting, p.post) < 80],
  ['Glass-Cannon', 'all scoring, no defense', p => p.scoring >= 85 && Math.max(p.perimeter, p.paint, p.blocks, p.steals) <= 60],
  ['Two-Way', 'scores and defends at a high level', p => Math.max(p.dunking, p.shooting, p.post, p.handles) >= 90 && Math.max(p.perimeter, p.paint, p.blocks) >= 85],
  ['Immovable', 'too strong to push around', p => p.screens >= 90 && p.paint >= 80],
  ['Tireless', 'fast and never out of energy', p => p.running >= 93],
];
const NAMED_FROM = 80;
export function buildName(build, wish) {
  const axes = profile(build, wish), p = Object.fromEntries(axes.map(a => [a.id, a.value]));
  p.scoring = ['dunking', 'layups', 'shooting', 'handles', 'post'].map(id => p[id]).sort((a, b) => b - a).slice(0, 3).reduce((s, n) => s + n, 0) / 3;
  const ranked = axes.filter(a => a.value >= NAMED_FROM).sort((a, b) => b.strength - a.strength), [top] = ranked;
  if (!top) return { name: 'Unfinished Build', prefix: null, why: null };
  // A stat can be high only to pay for badges, so the second word needs a play or a badge behind it.
  const rest = ranked.filter(a => a !== top && a.backed), second = rest.find(a => (a.side === 'Defense') !== (top.side === 'Defense')) ?? rest[0];
  const [prefix, why] = PREFIXES.find(([, , test]) => test(p)) ?? [null, null];
  return { name: [prefix, second?.adjective, top.noun].filter(Boolean).join(' '), prefix, why };
}

const FITS = {
  'artist': ['handles'], 'board-hunter': ['rebounds'], 'control-tower': ['passing', 'post'], 'crafty-finisher': ['layups'], 'diesel': ['post', 'dunking'], 'downhill': ['handles', 'layups'],
  'fadeaway-king': ['shooting'], 'glue-guy': ['perimeter', 'rebounds', 'paint'], 'highlight-reel': ['dunking'], 'hound': ['steals', 'perimeter'], 'knockdown-shooter': ['shooting'], 'paint-controller': ['blocks'],
  'post-general': ['post', 'shooting'], 'rim-rocker': ['dunking'], 'smooth-operator': ['shooting', 'handles'], 'team-riser': ['passing'],
};
// Takeovers this build can use, best fit first. Which one is stronger has not been measured.
export function rankTakeovers(build, wish) {
  const strength = Object.fromEntries(profile(build, wish).map(a => [a.id, a.strength]));
  const fit = t => FITS[t.id] ? FITS[t.id].reduce((s, id) => s + strength[id], 0) / FITS[t.id].length : 0;
  return takeovers(build.position, build.values).sort((a, b) => fit(b) - fit(a) || TAKEOVERS.indexOf(a) - TAKEOVERS.indexOf(b));
}
