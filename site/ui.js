import { ATTRS, BADGES, POSITIONS, TAKEOVERS, TIERS } from '../engine/data.js';
import { fmtHeight } from '../engine/build.js';
import { isMeasured } from '../engine/caps.js';
import { BADGE_RATINGS } from '../engine/ratings.js';

export const $ = id => document.getElementById(id);
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x != null && x !== false));
  return el;
}
export const signed = (n, digits = 0) => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(digits)}`;
export const join = (nodes, sep) => nodes.flatMap((n, i) => i ? [sep, n] : [n]);

export const tierTag = t => h('span', { class: `tier t${t}` }, TIERS[t]);
export const ratingMark = id => { const r = BADGE_RATINGS[id]; return r ? h('span', { class: 'est light', title: r.why }, `rated ${r.rating}`) : null; };
export const badgeById = Object.fromEntries(BADGES.map((b, k) => [b.id, { ...b, k }]));
export const takeoverName = id => TAKEOVERS.find(t => t.id === id).name;
export const statList = values => ATTRS.map((a, i) => `${a.name} ${values[i]}`).join(', ');
export const reqText = route => route.map(([i, n]) => `${ATTRS[i].name} ${n}`).join(' + ');
export const bodyText = b => [POSITIONS[b.position].name, fmtHeight(b.height), `${fmtHeight(b.wingspan)} wingspan`, `${b.weight} lb`, b.body, b.anomaly !== 'None' && `${b.anomaly} anomaly`].filter(Boolean).join(', ');
export const capsMark = b => isMeasured(b) ? null : h('span', { class: 'est light', title: 'Caps for this body come from a formula, usually within a point of the game' }, 'predicted caps');

export function select(label, options, value, onchange, extra = {}) {
  const el = h('select', { 'aria-label': label, onchange: () => onchange(el.value), ...extra }, options.map(o =>
    o.options ? h('optgroup', { label: o.label }, o.options.map(([v, t]) => h('option', { value: v }, t))) : h('option', { value: o[0], disabled: !!o[2] }, o[1])));
  el.value = value;
  return el;
}
export function segmented(name, legend, options, value, onchange) {
  return h('fieldset', { class: 'seg' }, h('legend', {}, legend), h('div', {}, options.map(([v, text]) =>
    h('label', { 'data-value': v }, h('input', { type: 'radio', name, value: String(v), checked: v === value, onchange: () => onchange(v) }), h('span', {}, text)))));
}
export const heights = p => Array.from({ length: p.height[1] - p.height[0] + 1 }, (_, i) => p.height[0] + i);
export const weightsOf = p => Array.from({ length: (p.weight[1] - p.weight[0]) / p.weightStep + 1 }, (_, i) => p.weight[0] + i * p.weightStep);
