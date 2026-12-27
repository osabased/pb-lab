import { BADGES, TIERS, TIER_POINTS } from '../engine/data.js';
import { loadout } from '../engine/loadout.js';
import { describe } from '../engine/optimize.js';
import { $, badgeById, h, ratingMark, select } from './ui.js';

const SHOWN = 8;
const pts = n => `${n} ${n === 1 ? 'pt' : 'pts'}`;

export function initLoadout({ current, change, preview }) {
  let drawn = '';
  const withTier = (id, t) => loadout(current()).equipped.map((x, k) => k === badgeById[id].k ? t : x);
  const label = (id, t) => `${badgeById[id].name} ${t ? TIERS[t] : 'off'}`;
  const suggest = () => describe({ ...current(), equipped: undefined }).equipped;

  function render() {
    const b = current(), { equipped, tiers, points, used, free, problems, buys } = loadout(b), key = [b.position, equipped, tiers].join();
    if (key === drawn) return;
    drawn = key;
    const focus = $('loadout').contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const rows = BADGES.flatMap(({ id, name, group }, k) => {
      if (!tiers[k] && !equipped[k]) return [];
      const options = [0, 1, 2, 3, 4, 5].filter(t => t <= tiers[k] || t === equipped[k]).map(t => {
        const short = TIER_POINTS[t] - TIER_POINTS[equipped[k]] - free, blocked = t > equipped[k] && short > 0;
        return [t, !t ? 'Off' : t > tiers[k] ? `${TIERS[t]}, locked` : blocked ? `${TIERS[t]}, ${short} short` : `${TIERS[t]}, ${pts(TIER_POINTS[t])}`, blocked];
      });
      return [h('li', {}, h('span', { class: `name dot ${group}` }, name, ' ', ratingMark(id)), select(`${name} equipped tier`, options, equipped[k], v => change(withTier(id, +v), label(id, +v)), { 'data-id': id }))];
    });
    $('loadout').replaceChildren(
      h('div', { class: 'title' }, h('h2', {}, 'Loadout'), h('button', { 'data-id': 'suggest', disabled: !points, onclick: () => change(suggest(), 'Suggested loadout') }, 'Suggest a loadout')),
      h('p', {}, h('b', {}, String(used)), ` of ${points} badge points used, `, h('b', { class: free < 0 ? 'loss' : '' }, free < 0 ? `${-free} over` : `${free} left`), '. ', h('span', { class: 'dim' }, 'Turn a badge down to see what its points buy. The link saves your picks.')),
      problems.length ? h('p', { class: 'loss' }, `Fix this first: ${problems.join('; ')}.`) : '',
      buys.length ? h('div', { class: 'row-actions' }, h('span', { class: 'name' }, 'You can add'), buys.slice(0, SHOWN).map(x => preview(
        h('button', { onclick: () => change(withTier(x.id, x.to), label(x.id, x.to)) }, `${label(x.id, x.to)}, ${pts(x.cost)}`), () => ({ build: { ...current(), equipped: withTier(x.id, x.to) }, label: label(x.id, x.to) }))),
        buys.length > SHOWN ? h('span', { class: 'dim' }, `and ${buys.length - SHOWN} more below`) : null) : '',
      rows.length ? h('ul', { class: 'picks' }, rows) : h('p', { class: 'note' }, 'Unlock a badge first, then equip it here.'));
    if (focus) $('loadout').querySelector(`[data-id="${focus}"]`)?.focus();
  }
  return { render };
}
