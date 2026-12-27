import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGES, IDX, TAKEOVERS } from '../engine/data.js';
import { decode } from '../engine/build.js';
import { EMPTY, GAPS, PLAYS, findBuild, gapsFor, neverStats, nextLevel, playFits, starFits, swapsFor, toQuery, unserved } from '../engine/plays.js';
import { AXES, buildName, profile, rankTakeovers } from '../engine/profile.js';

const badge = id => BADGES.findIndex(b => b.id === id), at = (build, changes) => ({ ...build, values: build.values.map((n, i) => changes[Object.keys(IDX).find(k => IDX[k] === i)] ?? n) });
const POLICE = decode('SF.82.87.200.Narrow.None.83-96-97-25-25-25-25-25-25-70-25-84-97-91-72-94-90-88-80-71-95-95.0000553500000000000000000000000005035424425');

test('plays, questions and radar parts only use real badges and stats', () => {
  for (const x of [...PLAYS, ...GAPS, ...AXES]) {
    for (const id of x.badges) assert.ok(badge(id) >= 0, id);
    for (const id of [...x.stats, ...x.never ?? []]) assert.ok(id in IDX, id);
  }
});

test('a specialty gets its badge at Amethyst and nothing is spent on what the player never does', () => {
  const { results: [r] } = findBuild({ position: 'SF', does: ['dunk', 'lock', 'block'], star: ['dunk', 'lock'], gaps: { shoot: 'never', pass: 'never', post: 'never', screens: 'never' } }, { effort: .15 });
  assert.equal(r.bar, 99);
  for (const id of ['high-flyer', 'locks']) assert.equal(r.equipped[badge(id)], 5);
  for (const id of ['mr', 'tp', 'mv', 'ft', 'pa', 'pc']) assert.equal(r.build.values[IDX[id]], 25);
  assert.equal(r.equipped[badge('navigator')], 0);
});

test('a specialty out of reach settles for the best tier the body allows', () => {
  const { results: [r] } = findBuild({ position: 'SG', anomalies: ['None'], does: ['dunk', 'lock'], star: ['dunk'] }, { effort: .15 });
  assert.equal(r.equipped[badge('high-flyer')], 3);
});

test('point guards and centers are not shrunk for a few points', () => {
  assert.ok(findBuild({ position: 'C', does: ['boards', 'post'], star: ['boards'] }, { effort: .1 }).results[0].build.height >= 83);
  assert.ok(findBuild({ position: 'PG', does: ['pass', 'ankles'], star: ['pass'] }, { effort: .1 }).results[0].build.height >= 73);
});

test('questions skip what the player already said', () => {
  assert.deepEqual(gapsFor(['catch', 'lock']).map(g => g.id), ['pass', 'post', 'screens']);
  assert.ok(!gapsFor(['dunk']).some(g => g.id === 'screens'));
});

test('asking for more aims at the next badge tier when it is close', () => {
  assert.equal(nextLevel('st', 72), 84);
  assert.equal(nextLevel('st', 25), 61);
  assert.equal(nextLevel('ac', 70), 80);
  assert.equal(nextLevel('sp', 99), null);
});

test('names come from how the build plays', () => {
  assert.equal(buildName(POLICE).name, 'No-Fun Lockdown Rim Runner');
  const taker = at(POLICE, { st: 90, tp: 90, mr: 90, bh: 80 });
  assert.equal(buildName(taker).prefix, 'Egoist');
  assert.notEqual(buildName(at(taker, { pa: 80 })).prefix, 'Egoist');
  assert.notEqual(buildName(at(taker, { st: 60 })).prefix, 'Egoist');
  assert.equal(buildName({ ...POLICE, values: Array(22).fill(25) }).name, 'Unfinished Build');
});

test('a specialty decides the name over stats raised for badge points', () => {
  const { results: [r] } = findBuild({ position: 'C', does: ['block', 'boards', 'lobs'], star: ['block'], gaps: { shoot: 'never', pass: 'never', post: 'never' } }, { effort: .15 });
  assert.doesNotMatch(buildName({ ...r.build, equipped: r.equipped }, { does: ['block', 'boards', 'lobs'], star: ['block'] }).name, /Slash/);
});

test('radar parts are the average, or the better of the two dunks', () => {
  const value = id => profile(POLICE).find(a => a.id === id).value;
  assert.deepEqual(['dunking', 'perimeter', 'steals'].map(value), [97, 94, 72]);
});

test('every build is offered a takeover it can use, best fit first', () => {
  assert.equal(rankTakeovers(POLICE)[0].id, 'highlight-reel');
  assert.ok(rankTakeovers({ ...POLICE, values: Array(22).fill(25) }).every(t => TAKEOVERS.includes(t) && !t.routes[0].length));
});

test('the order of two specialties does not change the build', () => {
  const code = star => findBuild({ position: 'SF', anomalies: ['None'], does: ['dunk', 'ankles'], star }, { effort: .05 }).results[0].code;
  assert.equal(code(['dunk', 'ankles']), code(['ankles', 'dunk']));
});

test('a full bar gives up one never at a time, not all of them', () => {
  const { results: [r] } = findBuild({ position: 'PG', anomalies: ['None'], does: ['ankles', 'layup'], star: ['ankles'], gaps: { shoot: 'never', pass: 'never', post: 'never' } }, { effort: .1 }), at = id => r.build.values[IDX[id]];
  assert.equal(r.equipped[badge('soul-snatcher')], 5);
  assert.ok([['tp', 'mr'], ['pa'], ['pc']].filter(ids => ids.some(id => at(id) > 25)).length <= 1);
});

test('drawing fouls keeps free throws even for someone who never shoots', () => {
  const wish = { does: ['fouls', 'layup'], gaps: { shoot: 'never' } };
  assert.ok(!neverStats(wish).some(g => g.stats.includes('ft')));
  assert.deepEqual([toQuery(wish).max.ft, toQuery(wish).max.tp], [undefined, 25]);
});

test('plays without a Diamond badge are named, whichever of their badges carries them', () => {
  const worn = tiers => BADGES.map(b => tiers[b.id] ?? 0);
  assert.deepEqual(unserved({ does: ['steal', 'lock', 'floor'] }, worn({ thief: 3, intimidator: 4 })), ['steal']);
});

test('filler is never Bronze', () => {
  const { results: [r] } = findBuild({ position: 'SG', anomalies: ['None'], does: ['catch', 'lock', 'steal'], star: ['catch', 'lock'] }, { effort: .1 });
  assert.ok(!r.equipped.includes(1));
});

test('a name only claims what a play or a worn badge backs up', () => {
  const bare = { ...at(POLICE, { st: 95 }), equipped: BADGES.map(b => b.id === 'high-flyer' ? 5 : 0) };
  assert.doesNotMatch(buildName(bare).name, /Hawking|Lockdown|Thief/);
});

test('an impossible wish names the real blocker, not limits the player never set', () => {
  const { reason } = findBuild({ position: 'PG', anomalies: ['None'], does: ['floor', 'steal'], gaps: { shoot: 'never', pass: 'never', post: 'never' }, more: { bl: 99 } }, { effort: .05 });
  assert.match(reason, /Block 99/);
});

const MINE = { ...EMPTY, does: ['dunk', 'lobs', 'floor', 'putbacks', 'lock', 'block', 'chase', 'boards'], star: ['dunk', 'lock'] };

test('plays that would break the promise do not fit, and dropping the offered swap makes room', () => {
  assert.ok(playFits({ ...EMPTY, does: ['dunk'] }, 'lobs'));
  assert.ok(!playFits(MINE, 'post'));
  const small = { ...EMPTY, does: ['catch', 'pullup', 'bigs'] }, id = PLAYS.map(p => p.id).find(x => !small.does.includes(x) && !playFits(small, x)), [out] = swapsFor(small, id);
  assert.ok(out.length && playFits({ ...small, does: small.does.filter(x => !out.includes(x)) }, id));
});

test('a swap drops as few picks as it can', () => {
  assert.deepEqual(swapsFor({ ...EMPTY, does: ['dunk', 'lock', 'block', 'chase', 'boards'] }, 'catch'), [['dunk', 'lock']]);
});

test('two specialties only pair up when both reach Amethyst', () => {
  assert.ok(!starFits({ ...EMPTY, does: ['ankles', 'block'], star: ['ankles'] }, 'block'));
  assert.ok(starFits({ ...EMPTY, does: ['dunk', 'lock'], star: ['dunk'] }, 'lock'));
});

test('every play that fits gets Diamond, and specialties Amethyst', () => {
  const { results: [r] } = findBuild({ ...MINE, position: 'SF', anomalies: ['None'] }, { effort: .08 });
  assert.deepEqual(unserved(MINE, r.equipped), []);
  for (const id of ['high-flyer', 'locks']) assert.equal(r.equipped[badge(id)], 5);
});
