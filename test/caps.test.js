import test from 'node:test';
import assert from 'node:assert/strict';
import { MEASURED } from '../engine/caps-data.js';
import { IDX } from '../engine/data.js';
import { caps, predictCaps } from '../engine/caps.js';
import { decode } from '../engine/build.js';
import { PRESETS } from './presets.js';

test('the formula alone reproduces every measured body', () => {
  for (const [position, rows] of Object.entries(MEASURED)) for (const [height, wingspan, weight, body, anomaly, expected] of rows) {
    const got = predictCaps({ position, height, wingspan, weight, body, anomaly });
    assert.deepEqual(got, expected, `${position} ${height}/${wingspan}/${weight} ${body} ${anomaly}`);
  }
});
test('the formula reproduces two published bodies', () => {
  for (const [height, wingspan, weight, want] of [[77, 77, 185, { tp: 99, bh: 89, dd: 74, pd: 85, bl: 61 }], [80, 85, 180, { tp: 89, bh: 76, dd: 88, pd: 95, bl: 75 }]]) {
    const c = predictCaps({ position: 'SG', height, wingspan, weight, body: 'Slim', anomaly: 'None' });
    for (const [id, v] of Object.entries(want)) assert.equal(c[IDX[id]], v, id);
  }
});
test('presets fit under predicted caps', () => {
  for (const [name, , code] of PRESETS.filter(p => /^(SG|PG|SF|PF|C) /.test(p[0]))) {
    const b = decode(code), c = caps(b);
    b.values.forEach((v, i) => assert.ok(v <= c[i], `${name} stat ${i}: ${v} > ${c[i]}`));
  }
});
