import { ATTRS, BADGES, BADGE_GROUPS, BODIES, POSITIONS, TAKEOVERS, TIERS } from '../engine/data.js';
import { encode, fmtHeight, MIN } from '../engine/build.js';
import { isMeasured } from '../engine/caps.js';
import { GROUPS } from './logic.js';
import { $, badgeById, bodyText, capsMark, h, heights, join, segmented, select, takeoverName, tierTag, weightsOf } from './ui.js';

const ANY = 'any';

export function initOptimizer({ current, openBuild, pin }) {
  let position = current().position, P = POSITIONS[position];
  const fresh = () => ({ badges: {}, stats: {}, takeovers: {}, height: [...P.height], wingspan: [ANY, ANY], weight: [ANY, ANY], bodies: [...BODIES], anomalies: ['None'], priorities: { Finishing: 1, Shooting: 1, Playmaking: 1, Defense: 1 } });
  let q = fresh(), worker = null;

  const lists = { badges: h('ul', { class: 'picks' }), stats: h('ul', { class: 'picks' }), takeovers: h('ul', { class: 'picks' }) };
  const remove = (kind, id, name) => h('button', { type: 'button', 'aria-label': `Remove ${name}`, onclick: () => { delete q[kind][id]; renderPicks(); adders[kind].focus(); } }, 'Remove');
  function renderPicks() {
    lists.badges.replaceChildren(...Object.entries(q.badges).map(([id, t]) => {
      const { name, group } = badgeById[id];
      return h('li', {}, h('span', { class: `name dot ${group}` }, name), select(`${name} minimum tier`, [1, 2, 3, 4, 5].map(n => [n, n < 5 ? `${TIERS[n]} or better` : TIERS[n]]), t, v => { q.badges[id] = +v; }), remove('badges', id, name));
    }));
    lists.stats.replaceChildren(...Object.entries(q.stats).map(([id, n]) => {
      const { name, group } = ATTRS.find(a => a.id === id);
      const input = h('input', { class: 'num', inputmode: 'numeric', maxlength: 2, value: n, 'aria-label': `${name} minimum`, onchange: () => { input.value = q.stats[id] = Math.max(MIN, Math.min(99, parseInt(input.value, 10) || MIN)); } });
      return h('li', {}, h('span', { class: `name dot ${group}` }, name), input, remove('stats', id, name));
    }));
    lists.takeovers.replaceChildren(...Object.keys(q.takeovers).map(id => h('li', {}, h('span', { class: 'name' }, takeoverName(id)), remove('takeovers', id, takeoverName(id)))));
  }
  const adder = (label, options, kind, start) => select(label, [['', label], ...options], '', v => { if (v) { q[kind][v] ??= start(v); renderPicks(); } adders[kind].value = ''; });
  const adders = {
    badges: adder('Add a badge', BADGE_GROUPS.map(g => ({ label: g, options: BADGES.filter(b => b.group === g).map(b => [b.id, b.name]) })), 'badges', () => 3),
    stats: adder('Add a stat', GROUPS.map(g => ({ label: g, options: ATTRS.filter(a => a.group === g).map(a => [a.id, a.name]) })), 'stats', id => Math.max(70, current().values[ATTRS.findIndex(a => a.id === id)])),
  };

  const limits = h('div');
  function renderLimits() {
    const range = (key, name, opts) => {
      const set = (side, v) => {
        const r = q[key];
        r[side] = v === ANY ? ANY : +v;
        if (r[0] !== ANY && r[1] !== ANY && r[0] > r[1]) r[1 - side] = r[side];
        renderLimits();
        limits.querySelector(`[data-k="${key}${side}"]`).focus();
      };
      return h('div', { class: 'range' }, h('span', { class: 'name' }, name), select(`${name} from`, opts, q[key][0], v => set(0, v), { 'data-k': `${key}0` }), 'to', select(`${name} to`, opts, q[key][1], v => set(1, v), { 'data-k': `${key}1` }));
    };
    const checks = (key, legend, all) => h('fieldset', { class: 'checks' }, h('legend', {}, legend), all.map(o => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: q[key].includes(o), onchange: e => { q[key] = all.filter(x => x === o ? e.target.checked : q[key].includes(x)); } }), o)));
    const spans = Array.from({ length: P.height[1] + P.wingspanMax - P.height[0] + 1 }, (_, i) => P.height[0] + i);
    limits.replaceChildren(
      range('height', 'Height', heights(P).map(n => [n, fmtHeight(n)])),
      range('wingspan', 'Wingspan', [[ANY, 'Any'], ...spans.map(n => [n, fmtHeight(n)])]),
      range('weight', 'Weight', [[ANY, 'Any'], ...weightsOf(P).map(n => [n, `${n} lb`])]),
      checks('bodies', 'Body types', BODIES), checks('anomalies', 'Anomalies', P.anomalies),
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', onclick: () => { const b = current(); Object.assign(q, { height: [b.height, b.height], wingspan: [b.wingspan, b.wingspan], weight: [b.weight, b.weight], bodies: [b.body], anomalies: [b.anomaly] }); renderLimits(); } }, 'Use the body above'),
        h('button', { type: 'button', onclick: () => { const { height, wingspan, weight, bodies, anomalies } = fresh(); Object.assign(q, { height, wingspan, weight, bodies, anomalies }); renderLimits(); } }, 'Any body')));
  }

  const takeoverHost = h('div');
  function renderTakeoverAdder() {
    adders.takeovers = adder('Add a takeover', TAKEOVERS.filter(t => t.positions.includes(position) && t.routes[0].length).map(t => [t.id, t.name]), 'takeovers', () => true);
    takeoverHost.replaceChildren(adders.takeovers);
  }
  const run = h('button', { class: 'primary', type: 'submit' }, 'Find builds');
  const cancel = h('button', { type: 'button', hidden: true, onclick: () => stop('Cancelled.') }, 'Cancel');
  const progress = h('progress', { max: 1, hidden: true, 'aria-label': 'Search progress' });
  const status = h('p', { class: 'status', role: 'status' });
  $('query').append(
    h('div', {}, h('h3', {}, 'Must-have badges'), lists.badges, adders.badges, h('h3', {}, 'Must-have takeovers'), lists.takeovers, takeoverHost),
    h('div', {}, h('h3', {}, 'Minimum stats'), lists.stats, adders.stats),
    h('div', {}, h('h3', {}, 'Body limits'), limits),
    h('div', {}, h('h3', {}, 'Priorities (3 counts most)'), Object.keys(q.priorities).map(g => segmented(`pri-${g}`, g, [[0, 'Skip'], [1, '1'], [2, '2'], [3, '3']], q.priorities[g], v => { q.priorities[g] = v; })),
      h('div', { class: 'run' }, run, cancel), progress, status));
  function setPosition(next) {
    if (next === position) return;
    position = next;
    P = POSITIONS[position];
    const { height, wingspan, weight, anomalies } = fresh();
    Object.assign(q, { height, wingspan, weight, anomalies });
    for (const t of TAKEOVERS) if (!t.positions.includes(position)) delete q.takeovers[t.id];
    renderPicks();
    renderLimits();
    renderTakeoverAdder();
  }
  renderPicks();
  renderLimits();
  renderTakeoverAdder();

  function idle() { worker?.terminate(); worker = null; run.disabled = false; cancel.hidden = progress.hidden = true; }
  function stop(text, bad) { const focus = document.activeElement === cancel; idle(); if (focus) run.focus(); status.textContent = text; status.classList.toggle('loss', !!bad); }

  $('query').onsubmit = e => {
    e.preventDefault();
    if (worker) return;
    if (!q.bodies.length) return stop('Pick at least one body type.', true);
    if (!q.anomalies.length) return stop('Pick at least one anomaly option. None counts.', true);
    const span = (r, lo, hi) => r[0] === ANY && r[1] === ANY ? null : [r[0] === ANY ? lo : r[0], r[1] === ANY ? hi : r[1]];
    const query = { position, anomalies: q.anomalies, height: q.height, wingspan: span(q.wingspan, P.height[0], P.height[1] + P.wingspanMax), weight: span(q.weight, ...P.weight),
      bodies: q.bodies.length === BODIES.length ? null : q.bodies, badges: { ...q.badges }, takeovers: Object.keys(q.takeovers), stats: { ...q.stats }, priorities: { ...q.priorities }, count: 10 };
    stop('Searching');
    run.disabled = true;
    cancel.hidden = progress.hidden = false;
    progress.removeAttribute('value');
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onerror = () => stop("The optimizer couldn't start. Reload the page and try again.", true);
    worker.onmessage = ({ data }) => {
      if (data.error) return stop(`The search failed: ${data.error}`, true);
      if (!data.out) { progress.value = data.progress; return; }
      const { results, reason } = data.out;
      stop(results.length ? `${results.length} builds found.` : '');
      renderResults(results, reason, query);
    };
    worker.postMessage(query);
  };

  const moves = list => join(list.map(({ id, from, to }) => h('span', { class: 'nowrap' }, `${badgeById[id].name} `, to ? tierTag(to) : 'none', h('span', { class: 'dim' }, ` from ${from ? TIERS[from] : 'none'}`))), ', ');
  function versus(r, i) {
    if (!i) return h('span', { class: 'dim' }, 'Best match');
    const { gained, lost } = r.versusBest;
    if (!gained.length && !lost.length) return h('span', { class: 'dim' }, 'Same badges');
    return [gained.length ? h('div', {}, h('b', { class: 'gain' }, 'Gains '), moves(gained)) : null, lost.length ? h('div', {}, h('b', { class: 'loss' }, 'Loses '), moves(lost)) : null];
  }
  function keyTiers(r, query) {
    const lines = [5, 4, 3, 2, 1].map(t => [t, BADGES.filter((b, k) => r.equipped[k] === t && (t >= 3 || query.badges[b.id])).sort((a, b) => !!query.badges[b.id] - !!query.badges[a.id])]).filter(([, l]) => l.length);
    return lines.length ? lines.map(([t, l]) => h('div', {}, tierTag(t), ' ', join(l.map(b => query.badges[b.id] ? h('b', {}, b.name) : b.name), ', '))) : 'None at Gold or better';
  }
  function details(r) {
    const byTier = [5, 4, 3, 2, 1].map(t => [t, BADGES.filter((_, k) => r.equipped[k] === t).map(b => b.name)]).filter(([, l]) => l.length);
    return h('div', { class: 'details' },
      h('div', {}, h('h4', {}, 'Stats'), GROUPS.map(g => h('p', {}, h('span', { class: `dot ${g}` }, `${g}: `), ATTRS.flatMap((a, i) => a.group === g ? [`${a.name} ${r.build.values[i]}`] : []).join(', ')))),
      h('div', {}, h('h4', {}, `Loadout for ${r.points} points`), byTier.map(([t, l]) => h('p', {}, tierTag(t), ` ${l.join(', ')}`)), r.takeovers.length ? h('p', {}, `Takeovers: ${r.takeovers.map(t => takeoverName(t.id ?? t)).join(', ')}`) : null),
      r.nextUp?.length ? h('div', {}, h('h4', {}, 'Closest upgrades'), r.nextUp.map(n => h('p', {}, `${badgeById[n.id].name} `, tierTag(n.tier), ` needs ${Object.entries(n.needs).map(([a, v]) => `${ATTRS.find(x => x.id === a).name} ${v}`).join(', ')}`))) : null);
  }
  function renderResults(results, reason, query) {
    if (!results.length) return $('results').replaceChildren(h('p', { class: 'empty' }, h('b', {}, 'No build fits. '), reason ?? 'Loosen a must-have or a body limit.'));
    const cell = (label, ...kids) => h('td', { 'data-label': label }, h('div', {}, ...kids));
    $('results').replaceChildren(
      results.every(r => isMeasured(r.build)) ? '' : h('p', { class: 'note warn' }, 'Caps are predicted for some of these bodies. Builds stay a point below them, but the last few points may not fit. Check in game before you create one.'),
      h('table', { class: 'res' },
        h('thead', {}, h('tr', {}, ['#', 'Body', 'Points', 'Equipped, Gold and up', 'Unlocks against #1', ''].map(t => h('th', { scope: 'col' }, t)))),
        results.map((r, i) => {
          const more = h('tr', { class: 'more', hidden: true }, h('td', { colspan: 6 }, details(r)));
          const toggle = h('button', { 'aria-expanded': 'false', onclick: () => { more.hidden = !more.hidden; toggle.setAttribute('aria-expanded', String(!more.hidden)); } }, 'Details');
          const code = r.code ?? encode(r.build);
          return h('tbody', {}, h('tr', {}, h('th', { scope: 'row' }, String(i + 1)),
            cell('Body', bodyText(r.build), ' ', capsMark(r.build),
              r.atCap.length ? h('div', { class: 'note warn' }, `Check first: ${r.atCap.map(id => { const k = ATTRS.findIndex(a => a.id === id); return `${ATTRS[k].name} ${r.build.values[k]}`; }).join(', ')} may be a point over the real cap.`) : null),
            cell('Points', h('b', {}, String(r.points)), h('span', { class: 'dim' }, ` of ${r.total} unlocked`)),
            cell('Equipped', keyTiers(r, query)), cell('Against #1', versus(r, i)),
            h('td', { class: 'row-actions' }, h('button', { onclick: () => openBuild(code, `Loaded result ${i + 1}`) }, 'Load'), h('button', { onclick: () => pin(code) }, 'Pin'), toggle)), more);
        })));
  }
  return { setPosition };
}
