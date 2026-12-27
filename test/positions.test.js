import test from 'node:test';
import assert from 'node:assert/strict';
import { IDX } from '../engine/data.js';
import { findBuild } from '../engine/plays.js';

// In its own file so these five-position searches run next to the other tests.
test('the playstyle alone decides the position', () => {
  const at = wish => findBuild(wish, { effort: .1 }).results[0].build.position;
  assert.equal(at({ does: ['catch', 'mid'], star: ['catch'] }), 'SG');
  assert.equal(at({ does: ['post', 'boards', 'bigs'], star: ['post'] }) === 'PG', false);
  assert.equal(at({ does: ['pass', 'ankles'], star: ['pass'] }), 'PG');
});

test('a big who shoots gets an anomaly instead of a guard who cannot block', () => {
  const { build } = findBuild({ does: ['catch', 'block', 'bigs', 'boards'], star: ['catch', 'block'] }, { effort: .05 }).results[0];
  assert.notEqual(build.anomaly, 'None');
  assert.ok(build.values[IDX.bl] >= 89 && build.values[IDX.tp] >= 89);
});
