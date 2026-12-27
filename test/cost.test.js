import test from 'node:test';
import assert from 'node:assert/strict';
import { ATTRS, POSITIONS } from '../engine/data.js';
import { badgePoints, badgeTiers, decode } from '../engine/build.js';
import { barFill, budget, spend } from '../engine/cost.js';
import { PRESETS } from './presets.js';

const home = { position: 'SG', ...POSITIONS.SG.default };
const stats = given => ATTRS.map(a => given[a.id] ?? 25);
const finishing = { cs: 85, dl: 87, dd: 75, sd: 55, vt: 55 };

test('the bar matches readings from the in-game recording', () => {
  for (const [given, bar] of [
    [{ mr: 34 }, 25], [{ mr: 35 }, 26], [{ mr: 53 }, 28], [{ mr: 71, tp: 41, mv: 41, ft: 26 }, 33], [{ mr: 86, tp: 56, mv: 56, ft: 41 }, 40],
    [{ mr: 96, tp: 66, mv: 66, ft: 51 }, 45], [{ mr: 96, tp: 77, mv: 66, ft: 51 }, 47], [{ mr: 96, tp: 96, mv: 66, ft: 51 }, 50],
    [{ mr: 96, tp: 96, mv: 96, ft: 51 }, 55], [{ mr: 96, tp: 96, mv: 96, ft: 85 }, 58], [{ mr: 96, tp: 96, mv: 96, ft: 93 }, 60], [{ mr: 96, tp: 96, mv: 96, ft: 99 }, 62],
  ]) assert.equal(barFill(home, stats({ ...finishing, ...given })), bar, JSON.stringify(given));
  assert.equal(barFill(home, stats({ mr: 96, tp: 66, mv: 66, ft: 51 })), 25);
});
for (const [name, , code] of PRESETS.filter(p => /^(SG|PG|SF|PF|C) /.test(p[0])))
  test(`${name} preset lands exactly on its predicted budget`, () => {
    const b = decode(code);
    assert.equal(spend(b.values), budget(b));
  });
test('a second body fills up at exactly 933 points, as seen in game', () => {
  const b = decode('SG.79.79.180.Slim.None.77-86-78-25-97-97-86-52-86-82-25-26-90-81-26-25-25-94-64-43-75-92');
  assert.deepEqual([spend(b.values), budget(b), barFill(b, b.values)], [932, 933, 98]);
  b.values[3]++;
  assert.equal(barFill(b, b.values), 99);
});
test('a third body maxes out at 915 points with 158 badge points, as seen in game', () => {
  const b = decode('SG.77.77.185.Slim.None.77-86-25-25-98-97-89-90-88-89-30-25-81-87-25-25-25-95-65-66-25-94');
  assert.deepEqual([spend(b.values), budget(b), barFill(b, b.values), badgePoints('SG', badgeTiers(b.values))], [915, 915, 99, 158]);
  b.values[10]--;
  assert.equal(barFill(b, b.values), 98);
});
for (const [code, last, spent, points] of [
  ['PG.69.69.160.Slim.None.72-81-25-25-96-96-81-97-98-96-30-25-73-69-97-25-25-96-66-29-25-92', 'sr', 981, 165],
  ['PG.78.83.205.Bulky.Finishing.83-96-97-25-68-68-38-97-77-70-72-49-81-74-25-65-25-91-61-73-95-95', 'id', 1049, 113],
  ['PG.74.74.160.Built.None.77-86-25-25-93-93-81-97-98-96-25-25-76-74-90-25-25-96-66-44-74-92', 'sr', 1019, 163],
  ['PG.75.75.170.Built.Defense.72-80-67-25-25-44-25-97-88-81-25-70-95-91-97-65-33-95-65-71-68-92', 'rb', 987, 106],
  ['PG.78.83.160.Bulky.Post-Scoring.83-96-84-25-93-73-81-97-86-70-83-25-81-91-25-38-25-88-58-71-85-95', 'bl', 1057, 131],
]) test(`a Point Guard maxes out at ${spent} points with ${points} badge points, as seen in game`, () => {
  const b = decode(code);
  assert.deepEqual([spend(b.values), budget(b), barFill(b, b.values), badgePoints('PG', badgeTiers(b.values))], [spent, spent, 99, points]);
  b.values[ATTRS.findIndex(a => a.id === last)]--;
  assert.equal(barFill(b, b.values), 98);
});
for (const [code, last, spent, points] of [
  ['C.82.87.245.Narrow.Agility.96-25-84-25-77-75-47-99-87-25-25-85-84-90-79-91-99-85-55-25-83-25', 'dd', 976, 94],
  ['PF.83.83.250.Slim.Shooting.92-25-84-25-77-75-86-99-87-35-25-83-84-74-55-85-99-82-55-25-83-25', 'bh', 956, 75],
  ['SF.80.83.240.Bulky.None.92-64-84-25-77-75-78-99-83-35-25-83-84-74-55-84-83-80-55-90-83-25', 'dl', 1011, 68],
  ['SF.81.81.200.Slim.None.83-96-97-25-85-83-56-40-25-81-25-78-97-87-25-85-25-88-58-71-95-89', 'sm', 1002, 150],
]) test(`${code.split('.')[0]} maxes out at ${spent} points with ${points} badge points, as seen in game`, () => {
  const b = decode(code);
  assert.deepEqual([spend(b.values), budget(b), barFill(b, b.values), badgePoints(b.position, badgeTiers(b.values))], [spent, spent, 99, points]);
  b.values[ATTRS.findIndex(a => a.id === last)]--;
  assert.equal(barFill(b, b.values), 98);
});
test('a Center fills up in the steps seen in game', () => {
  const b = { position: 'C', height: 82, wingspan: 87, weight: 245, body: 'Narrow', anomaly: 'Agility' }, given = {};
  for (const [add, bar, points] of [
    [{ mr: 77, tp: 47, mv: 47, ft: 32 }, 25, 6], [{ tp: 75, ft: 99, pa: 87, pd: 84 }, 34, 33], [{ ls: 90, sp: 60, ac: 30 }, 45, 42], [{ rb: 99 }, 54, 52], [{ sp: 85, ac: 55 }, 59, 56],
    [{ id: 85 }, 65, 56], [{ st: 79 }, 71, 58], [{ vt: 83 }, 77, 58], [{ bl: 91 }, 84, 77], [{ cs: 96 }, 93, 77], [{ dd: 84 }, 99, 94],
  ]) { const v = stats(Object.assign(given, add)); assert.deepEqual([barFill(b, v), badgePoints('C', badgeTiers(v))], [bar, points]); }
});
test('a half-filled Point Guard reads 50, as seen in game', () => {
  const b = decode('PG.74.74.160.Built.None.25-25-25-25-93-93-81-97-98-96-25-25-25-25-25-25-25-25-25-25-25-75');
  assert.deepEqual([barFill(b, b.values), badgePoints('PG', badgeTiers(b.values))], [50, 90]);
});
