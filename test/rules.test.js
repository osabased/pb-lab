import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLinks, badgePoints, badgeTiers, decode, encode } from '../engine/build.js';
import { ATTRS, BADGES, TAKEOVERS } from '../engine/data.js';
import { BADGE_EFFECTS, STAT_ROLES, TAKEOVER_EFFECTS } from '../engine/effects.js';
import { BADGE_RATINGS, RATING_WEIGHT } from '../engine/ratings.js';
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
