import { ATTRS, BADGES, TAKEOVERS, LINKS, POINT_SHARE, TIER_POINTS, badgeLimits } from './data.js';

export const MIN = 25;
export const attrCost = v => Math.min(v, 89) - MIN + 3 * Math.max(0, v - 89);
export const meets = (v, route) => { for (const [i, n] of route) if (v[i] < n) return false; return true; };

export function badgeTiers(v, body) {
  const limits = badgeLimits(body);
  return BADGES.map(b => { for (let t = limits?.[b.id] ?? 5; t > 0; t--) if (b.tiers[t - 1].some(r => meets(v, r))) return t; return 0; });
}
export const badgeTotal = tiers => tiers.reduce((s, t) => s + TIER_POINTS[t], 0);
export const badgePoints = (position, tiers) => Math.floor(badgeTotal(tiers) * POINT_SHARE[position] + 1e-9);
export const takeovers = (position, v) => TAKEOVERS.filter(t => t.positions.includes(position) && t.routes.some(r => meets(v, r)));

export function applyLinks(values) {
  const v = [...values];
  for (let again = true; again;) {
    again = false;
    for (const [a, b, gap] of LINKS) if (v[b] < v[a] - gap) { v[b] = v[a] - gap; again = true; }
  }
  return v;
}

export const fmtHeight = n => `${Math.floor(n / 12)}'${n % 12}"`;
export const encode = b => [b.position, b.height, b.wingspan, b.weight, b.body, b.anomaly, b.values.join('-'), ...(b.equipped?.some(Boolean) ? [b.equipped.join('')] : [])].join('.');
export function decode(code) {
  const [position, height, wingspan, weight, body, anomaly, vals = '', worn] = code.split('.');
  const values = vals.split('-').map(Number);
  if (values.length !== ATTRS.length || values.some(n => !(n >= MIN && n <= 99))) throw new Error('Build code needs 22 attribute values from 25 to 99');
  if (worn != null && !(/^[0-5]+$/.test(worn) && worn.length === BADGES.length)) throw new Error(`The badge part of a build code needs ${BADGES.length} tiers from 0 to 5`);
  return { position, height: +height, wingspan: +wingspan, weight: +weight, body, anomaly, values, ...(worn && { equipped: [...worn].map(Number) }) };
}
