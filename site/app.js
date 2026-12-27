import { ATTRS, BADGES, BADGE_GROUPS, BODIES, IDX, POSITIONS, TAKEOVERS, TIERS } from '../engine/data.js';
import { MIN, encode, fmtHeight, meets } from '../engine/build.js';
import { isMeasured } from '../engine/caps.js';
import { GROUPS, changeBody, clampToCaps, derive, diff, nextStep, open, plan, planBadge, setStat } from './logic.js';
import { $, bodyText, h, heights, join, ratingMark, reqText, segmented, signed, takeoverName, tierTag, weightsOf } from './ui.js';
import { initOptimizer } from './optimizer.js';
import { initCompare } from './compare.js';
import { initLoadout } from './loadout.js';

const P = () => POSITIONS[build.position];
const FRESH = { position: 'SG', ...POSITIONS.SG.default, values: Array(22).fill(MIN) };
const COALESCE_MS = 800;
const REST = 'Hover or focus a badge, stat step or body option to see what it would change.';
const TOUCH_REST = 'Tap a badge tier to raise its stats. What changed shows here.';

let build = FRESH, past = [], future = [], session = null, dragging = false, compare, optimizer, loadout;

// ---------- state ----------
function commit(next, { key = null, label, notes = [], bad = false, live = false } = {}) {
  const joined = session && session.key === key && key && Date.now() < session.until;
  const base = joined ? session.base : build;
  if (!joined && encode(next) !== encode(build)) { past.push(build); future = []; }
  session = key ? { key, base, until: live ? Infinity : Date.now() + COALESCE_MS } : null;
  show(next, { from: base, label, notes, bad });
}
const baseFor = key => session?.key === key && Date.now() < session.until ? session.base : build;

// Browsers throttle replaceState, so a drag may not write the address on every step.
let hashTimer;
const TUNING = 'pblab.tuning';
const writeHash = () => { history.replaceState(null, '', `#${encode(build)}`); handOver({ now: encode(build) }); };
function show(next, { from = next, label, notes = [], bad } = {}) {
  build = next;
  clearTimeout(hashTimer);
  hashTimer = setTimeout(writeHash, dragging ? 400 : 150);
  render();
  const d = diff(from, build);
  paint(d, false);
  strip({ d, label, notes, bad });
  $('live').textContent = $('strip').textContent;
  compare?.render();
  optimizer?.setPosition(build.position);
}
function step(from, to, label) {
  while (from.length) {
    const next = from.pop();
    if (encode(next) === encode(build)) continue;
    const old = build;
    to.push(build);
    session = null;
    return show(next, { from: old, label });
  }
  render();
}
const undo = () => step(past, future, 'Undid'), redo = () => step(future, past, 'Redid');

function load(code, label, { quiet } = {}) {
  try {
    const { build: next, lowered } = open(code);
    if (!quiet) leaveTuning();
    if (quiet) build = next;
    commit(next, { label, notes: lowered.length ? [`Lowered to this body's caps: ${lowered.join(', ')}.`] : [] });
    return true;
  } catch (err) {
    message(`Couldn't open that build. ${err.message}.`);
    return false;
  }
}
function message(text, bad = true) {
  paint(null);
  strip({ notes: [text], bad });
  $('live').textContent = text;
}

// ---------- previews ----------
const previews = new WeakMap();
let hovered = null;
const preview = (el, fn) => { previews.set(el, fn); el.dataset.pv = ''; return el; };
function showPreview(el) {
  if (el === hovered || session?.until === Infinity) return;
  hovered = el;
  const p = el && previews.get(el)();
  if (!p) return clearPreview();
  if (p.why) { paint(null); return strip({ kind: 'No route', notes: [p.why], bad: true }); }
  const d = diff(build, p.build);
  paint(d, true);
  strip({ kind: 'Preview', d, label: p.label, notes: p.notes });
}
function clearPreview() { hovered = null; paint(null); strip({}); }
document.addEventListener('pointerover', e => {
  if (e.pointerType === 'touch') return;
  const el = e.target.closest?.('[data-pv]');
  if (el) showPreview(el); else if (hovered) clearPreview();
});
document.addEventListener('focusin', e => {
  const el = e.target.closest('[data-pv]');
  if (el && e.target.matches(':focus-visible')) showPreview(el); else if (hovered) clearPreview();
});

// ---------- header ----------
const segs = GROUPS.map(g => h('i', { class: g }));
$('segs').append(...segs);

function renderHead() {
  const d = derive(build), left = d.budget - d.spent;
  segs.forEach((s, i) => { s.style.width = `${d.spend[i] / Math.max(d.budget, d.spent) * 100}%`; });
  $('bar').classList.toggle('over', !d.fits);
  const state = !d.fits ? `${-left} points over, can't be created` : left <= 0 ? 'full' : `${left} points left`;
  $('bar').setAttribute('aria-label', `Bar ${d.bar} of 99, ${state}. ${GROUPS.map((g, i) => `${g} ${d.spend[i]}`).join(', ')}`);
  $('bar-text').replaceChildren(h('b', {}, String(d.bar)), ' / 99 ', h('span', { class: !d.fits ? 'loss' : 'dim' }, state.split(',')[0], !d.fits && h('span', { class: 'wide' }, ", can't be created")));
  $('points-text').replaceChildren(h('b', {}, String(d.points)), h('span', { class: 'wide' }, ' badge'), ' points');
  $('points-note').textContent = `Badges unlocked here are worth ${d.total} points, but a finished ${P().name} can only equip ${d.points} of them.`;
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
}
function paintHead(d) {
  const { spent, budget } = derive(build), g = $('ghost'), x = n => Math.max(0, Math.min(100, n / budget * 100));
  const a = x(spent), b = x(spent + (d?.bar ?? 0));
  g.style.left = `${Math.min(a, b)}%`;
  g.style.width = `${Math.abs(a - b)}%`;
  g.className = b < a ? 'less' : '';
}
const change = (n, digits, unit) => h('span', { class: n < 0 ? 'loss' : 'gain' }, `${unit} ${signed(n, digits)}`);
function strip({ kind = 'Changed', d, label, notes = [], bad }) {
  const parts = notes.map(n => h('span', { class: bad ? 'loss' : 'warn' }, n));
  if (d) {
    if (d.bar) parts.push(h('span', {}, `Cost ${signed(d.bar)}`));
    if (d.budget) parts.push(change(d.budget, 0, 'Budget'));
    if (d.points) parts.push(change(d.points, 0, 'Points'));
    const moves = (up, word) => {
      const list = d.badges.filter(b => (b.to > b.from) === up).map(b => h('span', {}, `${BADGES[b.k].name} `, up || b.to ? tierTag(b.to) : '(now locked)'));
      const t = (up ? d.gainedTakeovers : d.lostTakeovers).map(takeoverName);
      if (list.length + t.length) parts.push(h('span', {}, h('b', { class: up ? 'gain' : 'loss' }, `${word} `), join([...list, ...t], ', ')));
    };
    moves(false, 'Lost');
    moves(true, 'Gained');
    if (d.loadout.length > 4) parts.push(`${d.loadout.length} equipped badges change`);
    else if (d.loadout.length) parts.push(h('span', {}, 'Equipped ', join(d.loadout.map(b => h('span', {}, `${BADGES[b.k].name} `, b.to ? tierTag(b.to) : 'off')), ', ')));
    const up = d.caps.filter(n => n > 0).length, down = d.caps.filter(n => n < 0).length;
    if (up + down) parts.push(h('span', {}, `${up} caps up, ${down} down`));
    const stats = d.stats.flatMap((n, i) => n ? [`${ATTRS[i].name} ${signed(n)}`] : []);
    if (stats.length) parts.push(h('span', { class: 'dim' }, stats.length > 6 ? `${stats.length} stats move` : stats.join(', ')));
    if (!parts.length) parts.push(label.startsWith('Opened') ? bodyText(build) : 'No stat or badge changes.');
  }
  if (!parts.length && !label) return $('strip').replaceChildren(h('span', { class: 'dim' }, matchMedia('(hover: hover)').matches ? REST : TOUCH_REST));
  const lead = label || d || kind !== 'Changed';
  $('strip').replaceChildren(lead ? h('b', {}, `${label ? kind === 'Preview' ? `Preview, ${label}` : label : kind}: `) : '', ...join(parts, '  ·  '));
}

// ---------- body ----------
function setBody(change, label, key) {
  const base = key ? baseFor(key) : build, next = changeBody(base, change), notes = [];
  const moved = [['height', 'Height', fmtHeight], ['wingspan', 'Wingspan', fmtHeight], ['weight', 'Weight', n => `${n} lb`]].filter(([id]) => change[id] == null && next[id] !== base[id]);
  notes.push(...moved.map(([id, name, show]) => `${name} moved to ${show(next[id])}.`));
  const low = next.values.flatMap((n, i) => n < base.values[i] ? [`${ATTRS[i].name} ${base.values[i]} to ${n}`] : []);
  if (low.length) notes.push(`Lowered to the new caps: ${low.join(', ')}.`);
  return { build: next, label, notes };
}
const applyBody = (change, label, key, live) => { const r = setBody(change, label, key); commit(r.build, { ...r, key, live }); };

const BODY_FIELDS = [
  ['position', 'Position', () => Object.entries(POSITIONS).map(([id, p]) => [id, p.name])],
  ['height', 'Height', () => heights(P()).map(n => [n, fmtHeight(n)])],
  ['wingspan', 'Wingspan', () => Array.from({ length: P().wingspanMax + 1 }, (_, i) => [build.height + i, fmtHeight(build.height + i)])],
  ['weight', 'Weight (lb)', () => weightsOf(P()).map(n => [n, String(n)])],
  ['body', 'Body type', () => BODIES.map(b => [b, b])],
  ['anomaly', 'Anomaly', () => P().anomalies.map(a => [a, a])],
];
const fieldHost = {};
for (const [id] of BODY_FIELDS) $('body-controls').append(fieldHost[id] = h('div'));
$('body-controls').append(h('p', { class: 'note', id: 'caps-note' }));
let bodyKey = {};
function renderBody() {
  for (const [id, legend, options] of BODY_FIELDS) {
    const opts = options(), key = opts.join();
    if (bodyKey[id] !== key) {
      bodyKey[id] = key;
      const word = v => id === 'position' ? POSITIONS[v].name : typeof v === 'string' ? v : id === 'weight' ? `${v} lb` : fmtHeight(v);
      const seg = segmented(`body-${id}`, legend, opts, build[id], v => applyBody({ [id]: v }, `${legend.replace(' (lb)', '')} ${word(v)}`));
      seg.classList.add(`seg-${id}`);
      seg.querySelectorAll('label').forEach((l, i) => preview(l, () => opts[i][0] === build[id] ? null : setBody({ [id]: opts[i][0] }, word(opts[i][0]))));
      fieldHost[id].replaceChildren(seg);
    }
    fieldHost[id].querySelectorAll('input').forEach(r => { r.checked = r.value === String(build[id]); });
  }
  $('caps-note').textContent = isMeasured(build) ? 'Caps read from the game for this body.' : 'Caps predicted for this body, usually within a point.';
}

// ---------- stats ----------
const rows = [];
function changeStat(i, target, { key = `stat-${i}`, live, force } = {}) {
  const { values, why } = setStat(baseFor(key).values, i, target, derive(build).caps);
  commit({ ...build, values }, { key, live, label: `${ATTRS[i].name} ${values[i]}`, notes: why ? [why] : [] });
  if (force) rows[i].num.value = values[i];
}
const previewStat = (i, target) => () => {
  const { values, why } = setStat(build.values, i, target(), derive(build).caps);
  return why && values[i] === build.values[i] ? { why } : { build: { ...build, values }, label: `${ATTRS[i].name} ${values[i]}`, notes: why ? [why] : [] };
};
const groupCost = {};
for (const g of GROUPS) {
  $('stat-rows').append(h('h3', { class: `band ${g}` }, h('span', {}, g), groupCost[g] = h('span', { class: 'cost' }), h('span', { class: 'c-value' }, 'Value'), h('span', { class: 'c-cap' }, 'Cap'), h('span', { class: 'c-next' }, 'Next')));
  ATTRS.forEach((a, i) => {
    if (a.group !== g) return;
    const r = rows[i] = {
      range: h('input', { type: 'range', min: MIN, max: 99, 'aria-label': a.name, oninput: () => changeStat(i, +r.range.value, { live: dragging }), onchange: () => { if (session?.until === Infinity) session.until = 0; } }),
      num: h('input', { class: 'num', inputmode: 'numeric', maxlength: 2, 'aria-label': `${a.name} value`, onfocus: () => r.num.select(),
        onchange: () => { const n = parseInt(r.num.value, 10); if (n) changeStat(i, n, { key: null, force: true }); else r.num.value = build.values[i]; },
        onkeydown: e => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); changeStat(i, build.values[i] + d, { force: true }); } else if (e.key === 'Escape') { r.num.value = build.values[i]; r.num.select(); } } }),
      cap: h('span', { class: 'cap' }), delta: h('span', { class: 'delta' }),
      next: h('button', { class: 'next', onclick: () => r.step && changeStat(i, r.step.n, { key: null }) }),
    };
    const nudge = (d, sign, word) => preview(h('button', { class: 'nudge', tabindex: -1, 'aria-label': `${word} ${a.name}`, onclick: () => changeStat(i, build.values[i] + d) }, sign), previewStat(i, () => build.values[i] + d));
    preview(r.next, () => r.step ? { build: { ...build, values: r.step.values }, label: `${a.name} ${r.step.n}` } : null);
    r.el = h('div', { class: `stat ${g}` }, h('span', { class: 'name' }, a.name), nudge(-1, '−', 'Lower'), r.range, nudge(1, '+', 'Raise'), r.delta, r.num, r.cap, r.next);
    $('stat-rows').append(r.el);
  });
}
addEventListener('pointerdown', e => { dragging = e.target.type === 'range'; }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { dragging = false; if (session?.until === Infinity) session.until = 0; });

const frac = n => (n - MIN) / (99 - MIN);
function renderStats() {
  const d = derive(build);
  GROUPS.forEach((g, i) => { groupCost[g].textContent = `${d.spend[i]} points`; });
  rows.forEach((r, i) => {
    const v = build.values[i];
    r.range.value = v;
    r.range.setAttribute('aria-valuetext', `${v}, cap ${d.caps[i]}`);
    r.el.style.setProperty('--v', frac(v));
    r.el.style.setProperty('--c', frac(d.caps[i]));
    if (document.activeElement !== r.num || r.num.value === String(+r.num.defaultValue)) r.num.value = v;
    r.num.defaultValue = v;
    r.cap.textContent = `/ ${d.caps[i]}`;
    r.step = nextStep(build, i);
    r.next.textContent = r.step ? r.step.n : v >= d.caps[i] ? 'at cap' : '';
    r.next.disabled = !r.step;
    r.next.setAttribute('aria-label', r.step ? `Raise ${ATTRS[i].name} to ${r.step.n}, the next value that unlocks something` : 'No further unlock from this stat alone');
  });
}

// ---------- badges ----------
const cells = BADGES.map((b, k) => {
  const pips = [1, 2, 3, 4, 5].map(t => preview(h('button', { class: `pip t${t}`, onclick: () => raiseTo(k, t) }, TIERS[t][0]), () => {
    if (derive(build).tiers[k] >= t) return null;
    const p = planBadge(build, b, t);
    return p.why ? { why: outOfReach(b, t, p) } : { build: { ...build, values: p.values }, label: `${b.name} ${TIERS[t]}` };
  }));
  const c = { pips, move: h('span', { class: 'move' }), req: h('p', { class: 'req' }) };
  c.el = h('div', { class: 'badge', role: 'group', 'aria-label': b.name, onkeydown: e => badgeKey(e, k) }, h('span', { class: 'name' }, b.name, ' ', ratingMark(b.id), c.move), h('span', { class: 'pips' }, pips), c.req);
  return c;
});
const outOfReach = (b, t, p) => `${b.name} ${TIERS[t]} is out of reach on this body: needs ${p.why}.`;
function raiseTo(k, t) {
  const b = BADGES[k], label = `${b.name} ${TIERS[t]}`;
  if (derive(build).tiers[k] >= t) return message(`${label} is already unlocked.`, false);
  const p = planBadge(build, b, t);
  if (p.why) return message(outOfReach(b, t, p));
  commit({ ...build, values: p.values }, { label });
}
function badgeKey(e, k) {
  const at = cells[k].pips.indexOf(e.target), [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [];
  if (dx == null) return;
  e.preventDefault();
  const to = cells[k + dy]?.pips[at + dx];
  if (to) { setTab(k + dy, at + dx); to.focus(); }
}
const setTab = (k, at) => cells[k].pips.forEach((p, j) => { p.tabIndex = j === at ? 0 : -1; });
for (const g of BADGE_GROUPS) $('badge-rows').append(h('h3', { class: `band ${g}` }, g), h('div', { class: 'badge-grid' }, cells.filter((_, k) => BADGES[k].group === g).map(c => c.el)));

const reqNodes = routes => join(routes.map(r => h('span', {}, join(r.map(([i, n]) => h('span', { class: build.values[i] >= n ? 'met' : 'unmet' }, `${ATTRS[i].name} ${n}`)), ' + '))), ' or ');
function renderBadges() {
  const { tiers } = derive(build);
  BADGES.forEach((b, k) => {
    const c = cells[k], now = tiers[k];
    let next = null;
    c.pips.forEach((p, j) => {
      const t = j + 1, r = t > now ? planBadge(build, b, t) : null;
      if (t === now + 1) next = r;
      p.classList.toggle('on', t <= now);
      p.classList.toggle('no', !!r?.why);
      p.setAttribute('aria-disabled', !!r?.why);
      p.setAttribute('aria-label', `${TIERS[t]}, ${t <= now ? 'unlocked' : r.why ? `out of reach, needs ${r.why}` : b.tiers[j].map(reqText).join(' or ')}`);
    });
    if (!c.el.contains(document.activeElement)) setTab(k, Math.min(now, 4));
    c.req.replaceChildren(...(now ? [tierTag(now), now < 5 ? '. ' : ', maxed'] : []),
      ...(now === 5 ? [] : next.why ? [`${TIERS[now + 1]} out of reach: needs ${next.why}`] : [`${TIERS[now + 1]}: `, ...reqNodes(b.tiers[now])]));
  });
}

// ---------- takeovers ----------
const takes = TAKEOVERS.map(t => {
  const always = !t.routes[0].length, c = { t, always, req: h('span', { class: 'req' }) };
  c.el = h('button', { class: 'takeover', onclick: () => {
    if (derive(build).takeovers.includes(t.id)) return message(`${t.name} is already unlocked.`, false);
    const p = plan(build, t.routes);
    if (p.why) message(`${t.name} is out of reach on this body: needs ${p.why}.`); else commit({ ...build, values: p.values }, { label: t.name });
  } }, h('span', { class: 'name' }, t.name), c.req);
  return preview(c.el, () => {
    if (derive(build).takeovers.includes(t.id)) return null;
    const p = plan(build, t.routes);
    return p.why ? { why: `${t.name} is out of reach on this body: needs ${p.why}.` } : { build: { ...build, values: p.values }, label: t.name };
  }), c;
});
$('takeover-rows').append(...takes.map(c => c.el));
function renderTakeovers() {
  const have = derive(build).takeovers;
  for (const c of takes) {
    const on = have.includes(c.t.id), p = on ? null : plan(build, c.t.routes);
    c.el.hidden = !c.t.positions.includes(build.position);
    c.el.classList.toggle('on', on);
    c.el.classList.toggle('no', !!p?.why);
    c.el.setAttribute('aria-disabled', !!p?.why);
    c.req.replaceChildren(...(c.always ? ['Always available'] : on ? [h('b', {}, 'Unlocked. '), c.t.routes.map(reqText).join(' or ')] : p.why ? [`Out of reach: needs ${p.why}`] : reqNodes(c.t.routes)));
  }
}

function render() { renderHead(); renderBody(); renderStats(); renderBadges(); loadout.render(); renderTakeovers(); }

function paint(d, isPreview) {
  document.body.classList.toggle('previewing', !!isPreview);
  paintHead(isPreview ? d : null);
  rows.forEach((r, i) => {
    const s = d?.stats[i] ?? 0, c = d?.caps[i] ?? 0;
    r.delta.textContent = s ? signed(s) : '';
    r.delta.className = `delta ${s < 0 ? 'loss' : 'gain'}`;
    r.cap.dataset.move = c ? signed(c) : '';
    r.cap.classList.toggle('down', c < 0);
    r.el.style.setProperty('--g', frac(build.values[i] + (isPreview ? s : 0)));
    r.el.classList.toggle('moved', !!s);
  });
  const moves = new Map(d?.badges.map(b => [b.k, b]));
  cells.forEach((c, k) => {
    const m = moves.get(k), up = !!m && m.to > m.from;
    c.move.textContent = m ? up ? '▲' : '▼' : '';
    c.move.className = `move ${up ? 'gain' : 'loss'}`;
    c.pips.forEach((p, j) => {
      p.classList.toggle('will', !!isPreview && up && j + 1 > m.from && j + 1 <= m.to);
      p.classList.toggle('wont', !!isPreview && !!m && !up && j + 1 <= m.from && j + 1 > m.to);
    });
  });
  for (const c of takes) {
    c.el.classList.toggle('will', !!isPreview && !!d?.gainedTakeovers.includes(c.t.id));
    c.el.classList.toggle('wont', !!isPreview && !!d?.lostTakeovers.includes(c.t.id));
  }
}

// ---------- wiring ----------
const leaveTuning = () => { try { sessionStorage.removeItem(TUNING); } catch { /* Storage is off, so nothing was handed over. */ } };
const handedOver = () => { try { return JSON.parse(sessionStorage.getItem(TUNING)); } catch { return null; } };
function handOver(change) { const sent = handedOver(); if (sent) try { sessionStorage.setItem(TUNING, JSON.stringify({ ...sent, ...change })); } catch { /* Same. */ } }
$('finish').onclick = () => { handOver({ done: encode(build) }); location.href = `./#${encode(build)}`; };
$('undo').onclick = undo;
$('redo').onclick = redo;
const cleared = () => ({ ...build, values: FRESH.values, equipped: undefined });
$('reset').onclick = () => commit(cleared(), { label: 'Reset' });
preview($('reset'), () => ({ build: cleared(), label: 'reset' }));
$('pin').onclick = () => { const note = compare.pin(encode(build)); message(note.text, !note.ok); };
$('share').onclick = async () => {
  writeHash();
  try { await navigator.clipboard.writeText(location.href); message('Link copied.', false); }
  catch { message('The browser blocked copying. The address bar already holds the link.'); }
};
const goTo = id => $(id).scrollIntoView();
$('nav').onclick = e => { const id = e.target.dataset.go; if (id) goTo(id); };
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target.matches('input:not([type=range],[type=radio],[type=checkbox])')) return;
  const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  e.preventDefault();
  if (k === 'y' || e.shiftKey) redo(); else undo();
});
const fromHash = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return 'unreadable'; } };
addEventListener('hashchange', () => {
  const code = fromHash();
  if (code && code !== encode(build) && !load(code, 'Opened link')) writeHash();
});
new ResizeObserver(() => document.documentElement.style.setProperty('--head', `${$('head').offsetHeight}px`)).observe($('head'));

const openBuild = (code, label) => { if (load(code, label)) goTo('editor'); };
const pin = code => { const note = compare.pin(code); message(note.text, !note.ok); };
compare = initCompare({ current: () => build, openBuild, pin });
loadout = initLoadout({ current: () => build, change: (equipped, label) => commit({ ...build, equipped }, { label }), preview });
optimizer = initOptimizer({ current: () => build, openBuild, pin });
$('estimate-note').textContent = "Where a body's caps are predicted, the bar can be a point or two off. Check it in game before you spend anything.";

render();
paint(null);
strip({});
const code = fromHash(), sent = handedOver();
if (sent && code !== sent.code && code !== sent.now) leaveTuning();
if (code && load(code, 'Opened link', { quiet: true })) { past = []; renderHead(); }
