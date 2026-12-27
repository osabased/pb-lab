import { ATTRS, BADGES, TIERS } from '../engine/data.js';
import { encode, fmtHeight } from '../engine/build.js';
import { derive, open, GROUPS } from './logic.js';
import { $, bodyText, capsMark, h, signed, takeoverName, tierTag } from './ui.js';

const KEY = 'pb-lab-pins', MAX = 5;

export function initCompare({ current, openBuild, pin: pinBuild }) {
  let pins = [];
  try { pins = JSON.parse(localStorage.getItem(KEY)).filter(readable).slice(0, MAX); } catch { /* storage can be blocked or empty */ }
  let onlyDifferent = true;

  function save() { try { localStorage.setItem(KEY, JSON.stringify(pins)); } catch { /* pins then last for this visit */ } render(); }
  function pin(code) {
    if (pins.includes(code)) return { ok: false, text: 'This build is already pinned.' };
    if (pins.length >= MAX) return { ok: false, text: `You can pin ${MAX} builds. Remove one under Compare first.` };
    pins.push(code);
    save();
    return { ok: true, text: `Pinned. ${pins.length === 1 ? '1 build' : `${pins.length} builds`} under Compare.` };
  }

  function render() {
    if (!pins.length) return $('compare-body').replaceChildren(h('p', { class: 'note' }, 'Nothing pinned. Pin a build to see it next to the one you are editing.'));
    const all = [current(), ...pins.map(c => open(c).build)], ds = all.map(derive);
    const row = (name, vals, show = v => String(v), delta = 0, cls = '') => {
      if (onlyDifferent && vals.every(v => v === vals[0])) return null;
      return h('tr', { class: cls }, h('th', { scope: 'row' }, name), vals.map((v, i) => {
        const n = i && delta ? +(v - vals[0]).toFixed(1) : 0;
        return h('td', {}, show(v), n ? h('span', { class: cls === 'cost-row' ? 'dim' : n < 0 ? 'loss' : 'gain' }, ` ${signed(n, delta - 1)}`) : null);
      }));
    };
    const section = (g, rows) => rows.some(Boolean) ? [h('tr', { class: `band-row ${g}` }, h('th', { colspan: all.length + 1, scope: 'colgroup' }, g)), ...rows.filter(Boolean)] : [];
    const tierCell = t => t ? tierTag(t) : h('span', { class: 'dim' }, 'none');
    const badgeRows = BADGES.map((b, k) => ({ b, el: row(b.name, ds.map(d => d.tiers[k]), tierCell) }));
    const wornRows = all.some(b => b.equipped) ? BADGES.map((b, k) => row(b.name, all.map(x => x.equipped ? x.equipped[k] : 'not set'), t => t === 'not set' ? h('span', { class: 'dim' }, t) : tierCell(t))) : [];
    $('compare-body').replaceChildren(
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: onlyDifferent, onchange: e => { onlyDifferent = e.target.checked; render(); $('compare-body').querySelector('input').focus(); } }), 'Only show differences'),
      h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Build comparison' }, h('table', { class: 'cmp' },
        h('thead', {}, h('tr', {}, h('td'), all.map((b, i) => h('th', { scope: 'col' }, i ? `Pin ${i}` : 'Editing now',
          h('span', { class: 'sub' }, bodyText(b)), capsMark(b),
          i ? h('span', { class: 'row-actions' }, h('button', { onclick: () => openBuild(encode(b), `Loaded pin ${i}`) }, 'Load'), h('button', { 'aria-label': `Remove pin ${i}`, onclick: () => { pins.splice(i - 1, 1); save(); } }, 'Remove')) : null)))),
        h('tbody', {},
          row('Points spent', ds.map(d => d.spent), String, 2, 'cost-row'), row('Badge points', ds.map(d => d.points), String, 1),
          row('Takeovers', ds.map(d => d.takeovers.map(takeoverName).join(', '))),
          GROUPS.map(g => section(g, ATTRS.map((a, i) => a.group === g ? row(a.name, all.map(b => b.values[i]), String, 1) : null))),
          badgeRows.some(r => r.el) ? [h('tr', { class: 'band-row' }, h('th', { colspan: all.length + 1, scope: 'colgroup' }, 'Unlocked badges')), badgeRows.map(r => r.el)] : null,
          wornRows.some(Boolean) ? [h('tr', { class: 'band-row' }, h('th', { colspan: all.length + 1, scope: 'colgroup' }, 'Equipped badges')), wornRows] : null))));
  }

  async function best() {
    let list = [];
    try {
      const res = await fetch('data/curated.json');
      if (!res.ok) throw new Error(res.status);
      list = await res.json();
    } catch { return $('best-body').replaceChildren(h('p', { class: 'loss' }, "Couldn't load the best builds list. Reload to try again.")); }
    if (!list.length) return $('best-body').replaceChildren(h('p', { class: 'note' }, 'No builds listed yet.'));
    $('best-body').replaceChildren(h('ul', { class: 'best' }, list.map(({ title, note, code }) => {
      if (!readable(code)) return h('li', {}, h('b', {}, title), h('span', { class: 'loss' }, 'This entry has a broken build code.'));
      const { build } = open(code), d = derive(build);
      return h('li', {}, h('b', {}, title), h('span', {}, note), h('span', { class: 'dim' }, `${bodyText(build)}. ${d.points} badge points.`),
        h('span', { class: 'row-actions' }, h('button', { onclick: () => openBuild(code, `Loaded ${title}`) }, 'Load'), h('button', { onclick: () => pinBuild(encode(build)) }, 'Pin')));
    })));
  }
  best();
  render();
  return { pin, render };
}
function readable(code) { try { open(code); return true; } catch { return false; } }
