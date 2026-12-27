import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLinks, badgePoints, badgeTiers, decode, encode } from '../engine/build.js';
import { ATTRS, BADGES, TAKEOVERS } from '../engine/data.js';
import { BADGE_EFFECTS, STAT_ROLES, TAKEOVER_EFFECTS } from '../engine/effects.js';
import { BADGE_RATINGS, RATING_WEIGHT } from '../engine/ratings.js';
import { optimize } from '../engine/optimize.js';
import { PRESETS } from './presets.js';

test('badge tiers and points reproduce every published preset total', () => {
  for (const [name, points, code] of PRESETS) {
    if (name === 'C Post Scorer') continue; // source lists 117, one above what its own stats give
    const b = decode(code);
    assert.equal(badgePoints(b.position, badgeTiers(b.values)), points, name);
  }
});
test('no game preset breaks a linked-attribute rule', () => {
  for (const [name, , code] of PRESETS) { const { values } = decode(code); assert.deepEqual(applyLinks(values), values, name); }
});
test('every badge, takeover and stat has a description entry', () => {
  for (const [set, text] of [[BADGES, BADGE_EFFECTS], [TAKEOVERS, TAKEOVER_EFFECTS], [ATTRS, STAT_ROLES]]) assert.deepEqual(Object.keys(text).sort(), set.map(x => x.id).sort());
});
test('codes carry equipped badges, and reject a broken badge part', () => {
  const [, , code] = PRESETS[0], worn = BADGES.map((_, i) => i % 6).join('');
  assert.equal(decode(code).equipped, undefined);
  assert.equal(encode(decode(`${code}.${worn}`)), `${code}.${worn}`);
  for (const bad of ['', '123', worn.replace('5', '6')]) assert.throws(() => decode(`${code}.${bad}`), /badge part/);
});
test('every rating names a real badge and a known rating', () => {
  for (const [id, { rating, why }] of Object.entries(BADGE_RATINGS)) assert.ok(BADGES.some(b => b.id === id) && rating in RATING_WEIGHT && why, id);
});
test('build codes round-trip', () => { for (const [, , code] of PRESETS) assert.equal(encode(decode(code)), code); });

test('a Defense Shooting Guard stops at Diamond Navigator and Gold Trampoline', () => {
  const guard = decode('SG.80.85.180.Slim.Defense.72-84-78-25-25-25-25-90-71-25-25-78-97-91-90-85-26-95-65-71-81-92'), tier = (b, id) => badgeTiers(b.values, b)[BADGES.findIndex(x => x.id === id)];
  assert.deepEqual([tier(guard, 'navigator'), tier(guard, 'trampoline')], [4, 3]);
  assert.equal(tier({ ...guard, anomaly: 'None' }, 'navigator'), 5);
  const ask = badges => optimize({ position: 'SG', anomalies: ['Defense'], badges, count: 1 }, { effort: .05 });
  assert.match(ask({ navigator: 5, locks: 3 }).reason, /stops Navigator at Diamond on/);
  const { results: [r] } = ask({ navigator: 4 });
  assert.deepEqual(r.tiers, badgeTiers(r.build.values, r.build));
});
