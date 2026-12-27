import { ATTRS, BODIES, POSITIONS } from './data.js';
import { CEILING, COEF, MEASURED, ORIGIN, TALL, TERMS } from './caps-data.js';

const key = (h, w, lb, body, anomaly) => [h, w, lb, body, anomaly].join();
const measured = Object.fromEntries(Object.entries(MEASURED).map(([p, rows]) => [p, new Map(rows.map(r => [key(...r.slice(0, 5)), r[5]]))]));
const lookup = b => measured[b.position]?.get(key(b.height, b.wingspan, b.weight, b.body, b.anomaly));

export const isMeasured = b => !!lookup(b);

const FLAGS = Object.fromEntries(Object.keys(POSITIONS).map(p => [p, new Map()]));
const VARIES = Object.fromEntries(Object.entries(COEF).map(([p, rows]) => [p, rows.map(c => c.some((k, j) => j && Math.abs(k) > 1e-6))]));
// Limits and body-type terms are the same for every size, so they are worked out once per body type, anomaly and height.
function fixed(b) {
  const id = `${b.body}+${b.anomaly}+${b.height}`, seen = FLAGS[b.position].get(id);
  if (seen) return seen;
  const top = CEILING[b.position], pair = `${b.body}+${b.anomaly}`;
  const out = { on: TERMS.map(t => +[b.body, b.anomaly, pair].includes(t)), limit: ATTRS.map(({ id }) => Math.min(top[id] ?? 99, ...[b.anomaly, pair, b.height].map(k => top[k]?.[id] ?? 99))) };
  FLAGS[b.position].set(id, out);
  return out;
}
function predict(b, margin) {
  const o = ORIGIN[b.position], { on, limit } = fixed(b), varies = VARIES[b.position];
  const size = [b.height - o.height, b.wingspan - o.wingspan, (b.weight - o.weight) / 5], onDefense = +(b.anomaly === 'Defense');
  const x = [1, ...size, ...on, onDefense * size[2], onDefense * size[0], onDefense * size[1], +(b.anomaly === 'None' && b.body !== 'Narrow' && b.height >= TALL[b.position]), (b.anomaly === 'Shooting') * size[0]];
  return COEF[b.position].map((c, i) => { let s = 0; for (let j = 0; j < c.length; j++) s += c[j] * x[j]; return Math.max(25, Math.min(limit[i], Math.round(s) - (varies[i] ? margin : 0))); });
}
export const predictCaps = b => predict(b, 0);
export const caps = b => [...(lookup(b) ?? predictCaps(b))];
// Predictions are sometimes a point too high, and a stat planned right at such a cap cannot be entered in game.
export const safeCaps = b => [...(lookup(b) ?? predict(b, 1))];

export function* legalBodies(position, { weightStep = 5, anomalies = ['None'] } = {}) {
  const p = POSITIONS[position];
  for (let height = p.height[0]; height <= p.height[1]; height++)
    for (let wingspan = height; wingspan <= height + p.wingspanMax; wingspan++)
      for (let weight = p.weight[0]; weight <= p.weight[1]; weight += weightStep)
        for (const body of BODIES) for (const anomaly of anomalies) yield { position, height, wingspan, weight, body, anomaly };
}
