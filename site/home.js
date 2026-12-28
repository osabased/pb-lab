import { ATTRS, BADGES, BADGE_GROUPS, IDX, POSITIONS, TIERS, TIER_POINTS, badgeLimits } from '../engine/data.js';
import { MIN, badgeTotal, encode, fmtHeight } from '../engine/build.js';
import { isMeasured } from '../engine/caps.js';
import { barFill, budget, spend } from '../engine/cost.js';
import { BADGE_EFFECTS, TAKEOVER_EFFECTS } from '../engine/effects.js';
import { NOTHING, loadout } from '../engine/loadout.js';
import { atCap, describe, diffTiers } from '../engine/optimize.js';
import { EMPTY, GAPS, MORE, PLAY, PLAYS, gapsFor, neverStats, nextLevel, pickBest, starred, unserved, positionsFor, reasons, wishFrom } from '../engine/plays.js';
import { buildName, profile, rankTakeovers } from '../engine/profile.js';
import { ratingWeight } from '../engine/ratings.js';
import { GROUPS, open } from './logic.js';
import { $, badgeById, h, reqText } from './ui.js';
import { radar } from './radar.js';

const QUICK = .08, NAME_MAX = 40;
const store = { get: (k, or) => { try { return JSON.parse(localStorage.getItem(`pblab.${k}`)) ?? or; } catch { return or; } }, set: (k, v) => { try { localStorage.setItem(`pblab.${k}`, JSON.stringify(v)); return true; } catch { return false; } } };
// `own` is false while looking at a build that is not the player's draft, and then nothing is saved over the draft.
const blank = () => ({ wish: structuredClone(EMPTY), build: null, name: null, own: true, lowered: false });
let state = blank(), view = 'play', busy = false, unfinished = false, problem = null, broken = false, trade = null, gone = null, rowNote = null;
const answers = new Map(); // Build code -> what the player said, so Back brings the answers back too.

// ---------- names and links ----------
const auto = () => state.build ? buildName(state.build, state.wish) : null;
const title = () => state.name || auto()?.name || '';
const linkOf = (build, name) => encode(build) + (name && name !== buildName(build).name ? `~${encodeURIComponent(name)}` : '');
const save = () => state.own && store.set('player', { wish: state.wish, link: state.build && linkOf(state.build, title()), named: !!state.name, pending: busy || unfinished });
function loadDraft() {
  const draft = store.get('player', null);
  state = blank(); unfinished = false;
  if (draft) try {
    const wish = { ...blank().wish, ...draft.wish }, known = id => id in PLAY;
    state.wish = { ...wish, does: wish.does.filter(known), star: wish.star.filter(known) };
    if (draft.link) { const { build, name } = read(draft.link); state.build = build; state.name = draft.named ? name ?? buildName(build).name : null; }
    unfinished = !!draft.pending && state.wish.does.length > 0;
  } catch { state = blank(); }
}
// Makes the build on screen the player's draft. The draft it replaces goes to My builds.
function adopt() {
  if (state.own) return;
  const old = store.get('player', null), all = store.get('builds', []);
  state.own = true;
  if (old?.link && old.link !== linkOf(state.build, title()) && !all.some(x => x.link === old.link)) try {
    const { build, name } = read(old.link), called = name ?? buildName(build).name;
    if (store.set('builds', [{ name: called, link: old.link }, ...all])) toast(`${called} is safe in My builds.`);
  } catch { /* An unreadable draft has nothing to keep. */ }
  save();
}

function read(link) {
  const cut = link.indexOf('~'), code = cut < 0 ? link : link.slice(0, cut), name = cut < 0 ? '' : link.slice(cut + 1), { build, lowered } = open(code);
  let suggested = false;
  if (!build.equipped?.some(Boolean)) {
    const best = describe(build, { priorities: Object.fromEntries(BADGE_GROUPS.map(g => [g, 1])) });
    if (best) { build.equipped = best.equipped; suggested = best.equipped.some(Boolean); }
  }
  build.equipped ??= NOTHING;
  return { build, lowered, suggested, name: name ? decodeURIComponent(name).slice(0, NAME_MAX) : null };
}

// ---------- searching ----------
function makeSearch() {
  let workers = [];
  const cancel = () => { workers.forEach(w => w.terminate()); workers = []; };
  const start = (wish, effort, onOut, onEnd) => {
    cancel();
    const outs = [], finished = new Set(), mine = positionsFor(wish).map((position, i) => {
      const w = new Worker(new URL('./wish-worker.js', import.meta.url), { type: 'module' });
      outs[i] = [];
      w.onerror = () => { cancel(); onEnd("The search couldn't start. Reload the page and try again."); };
      w.onmessage = ({ data }) => {
        if (data.error) { cancel(); return onEnd(`The search failed: ${data.error}`); }
        outs[i].push(data.outs);
        if (data.done) finished.add(i);
        const pass = outs[i].length;
        if (outs.every(o => o.length >= pass)) onOut(pickBest(outs.flat(2)));
        if (finished.size === mine.length) { cancel(); onEnd(null); }
      };
      w.postMessage({ wish: { ...wish, position }, effort });
      return w;
    });
    workers = mine;
  };
  return { start, cancel };
}
const main = makeSearch(), side = makeSearch();
const take = r => { state.build = { ...r.build, equipped: r.equipped }; state.lowered = false; };
const asked = () => MORE.filter(([id]) => state.wish.more[id]).map(([id, t]) => [id, `${t} ${state.wish.more[id]}`]);
const sameBody = b => ({ position: b.position, anomalies: [b.anomaly] });

let waiting;
function refresh() {
  clearTimeout(waiting); main.cancel(); side.cancel(); trade = gone = rowNote = problem = null; broken = unfinished = false;
  busy = state.wish.does.length > 0;
  if (!busy) state.build = null;
  render(); save();
  let found = false;
  const got = out => { if (out.results[0]) { found = true; take(out.results[0]); render(); save(); } };
  const end = err => {
    busy = false;
    if (err) { problem = err; broken = unfinished = true; }
    else if (!found) { problem = asked().length ? `No build does all that with ${list(asked().map(([, t]) => t))}. Remove one of those.` : 'No finished build does all that. Untap something.'; state.build = null; }
    render(); save();
  };
  // A short look at every position, then a full search at the one that won, to stay quick on phones.
  const run = loose => main.start({ ...state.wish, loose }, QUICK, got, err => err || (!found && loose) ? end(err) : !found ? run(true) : main.start({ ...state.wish, ...sameBody(state.build), loose }, 1, got, end));
  if (busy) waiting = setTimeout(run, 120, false);
}
const settle = () => { clearTimeout(waiting); main.cancel(); busy = false; };

// ---------- which plays still fit ----------
const dim = { play: new Set(), star: new Set() }; // Plays that no longer fit, and ones that cannot be a specialty.
let taps = [], clash = null, fitJob = 0, fitKey = '', fitters = null;
const askSwap = (kind, id) => { clash = { kind, id }; fitters?.[0].postMessage({ swap: { kind, id }, wish: state.wish }); render(); $('clash')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
function onFit({ data }) {
  if (data.swap) {
    if (clash?.id !== data.swap.id || clash.kind !== data.swap.kind) return;
    // Untapping something else may have made room since it went dim.
    if (data.fits) { dim[clash.kind].delete(clash.id); clash = null; render(); return document.querySelector(`[data-key="${data.swap.kind}-${data.swap.id}"]`)?.click(); }
    Object.assign(clash, data); render(); return $('clash')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  if (data.job !== fitJob) return;
  if (data.bounced) {
    const { out, does, star } = data.bounced;
    taps = [];
    if (!out.length) return;
    for (const { kind, id } of out) dim[kind].add(id);
    state.wish = { ...state.wish, does, star };
    refresh();
    return askSwap(out.at(-1).kind, out.at(-1).id);
  }
  dim[data.kind][data.ok ? 'delete' : 'add'](data.id);
  const pill = document.querySelector(`[data-key="${data.kind}-${data.id}"]`);
  if (pill && !pill.classList.contains(data.kind === 'play' ? 'on' : 'star')) shade(pill, data.kind, data.id);
}
const shade = (pill, kind, id) => {
  const no = dim[kind].has(id);
  pill.classList.toggle('no', no);
  if (no) pill.setAttribute('aria-label', kind === 'play' ? `${PLAY[id].label}, doesn't fit with your picks` : `${PLAY[id].label}, can't reach Amethyst with your picks`); else pill.removeAttribute('aria-label');
  return pill;
};
function checkFit() {
  const { does, star, more, drop } = state.wish, now = JSON.stringify([does, star, more, drop]);
  if (now === fitKey) return;
  fitKey = now; fitJob++; clash = null;
  does.forEach(id => dim.play.delete(id)); star.forEach(id => dim.star.delete(id));
  if (!does.length) { dim.play.clear(); dim.star.clear(); taps = []; }
  fitters ??= Array.from({ length: Math.max(1, Math.min(3, (navigator.hardwareConcurrency ?? 2) >> 1)) }, () => { const w = new Worker(new URL('./fit-worker.js', import.meta.url), { type: 'module' }); w.onmessage = onFit; return w; });
  // Each worker keeps the same plays, because it remembers what it already ruled out.
  const share = i => ({ plays: PLAYS.filter((p, k) => k % fitters.length === i && !does.includes(p.id)).map(p => p.id), stars: PLAYS.filter((p, k) => k % fitters.length === i && does.includes(p.id) && !star.includes(p.id)).map(p => p.id) });
  fitters.forEach((w, i) => w.postMessage({ job: fitJob, wish: state.wish, taps: i ? [] : taps, ...(does.length ? share(i) : {}) }));
}

// ---------- acting, with undo ----------
let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  $('toast').replaceChildren(text, undo ? h('button', { onclick: undo }, 'Undo') : '');
  toastTimer = setTimeout(() => $('toast').replaceChildren(), 6000);
}
function act(text, change) {
  const before = structuredClone(state), from = location.hash, wasBusy = busy, draft = store.get('player', null);
  change();
  const undo = () => { settle(); taps = []; clash = null; state = structuredClone(before); trade = gone = rowNote = problem = null; $('toast').replaceChildren(); if (draft) store.set('player', draft); save(); if (wasBusy) refresh(); if (location.hash !== from) location.hash = from || 'play'; else render(); };
  if (text) toast(text, undo);
  return undo;
}

// ---------- pieces ----------
const key = (k, props = {}) => ({ 'data-key': k, ...props });
const pick = (k, on, cls, text, onclick) => h('button', key(k, { class: `${cls}${on ? ' on' : ''}`, 'aria-pressed': String(!!on), onclick }), text);
const choice = (name, label, options, value, set) => h('div', { class: 'choice', role: 'group', 'aria-label': label }, options.map(([v, t]) => pick(`${name}-${v}`, v === value, '', t, () => set(v))));
const list = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

function chart(build, wish) {
  const axes = profile(build, wish), rest = 'Tap a part to see which attributes it comes from.', tip = h('p', { class: 'tip', 'aria-live': 'polite' }, rest), box = h('div');
  box.innerHTML = radar(axes);
  const tell = e => { const g = e.target.closest?.('[data-axis]'); if (g) { const a = axes[g.dataset.axis]; tip.textContent = `${a.name} ${a.value}: ${a.from}`; } };
  box.addEventListener('pointerover', tell); box.addEventListener('click', tell);
  return [h('div', { class: 'keys' }, [['Offense', 'offense'], ['Defense', 'defense'], ['Team-play', 'team']].map(([t, v]) => h('span', { style: `--k: var(--${v})` }, t))), box, tip];
}
function nameBox() {
  const el = h('textarea', key('name', { class: 'name', rows: 1, maxlength: NAME_MAX, 'aria-label': 'Name of your build', value: title(),
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } },
    oninput: () => { state.name = el.value.replace(/\s+/g, ' ').trim() || null; save(); },
    onblur: () => { el.value = title(); } }));
  return el;
}
const whyName = () => { const n = auto(); return n?.why && !state.name ? h('p', { class: 'why' }, h('b', {}, `${n.prefix}: `), `${n.why}.`) : null; };
const topBadges = (b, n) => { const why = reasons(state.wish), pull = ([x, t]) => t * 10 + (why[x.id]?.weight ?? 0); return BADGES.map((x, k) => [x, b.equipped[k]]).filter(([, t]) => t).sort((a, c) => pull(c) - pull(a)).slice(0, n); };
// Every unlocked badge, highest tier first, whatever the site chose to equip.
const unlocked = b => { const { tiers } = loadout(b); return [5, 4, 3, 2, 1].map(t => [t, BADGES.filter((_, k) => tiers[k] === t)]).filter(([, xs]) => xs.length); };
const room = b => { const { tiers, points } = loadout(b), all = badgeTotal(tiers); return all > points ? `Equipping them all takes ${all} badge points and you have ${points}.` : 'You have the badge points to equip them all.'; };
const go = to => () => { location.hash = to; scrollTo(0, 0); };
const show = () => { save(); answers.set(encode(state.build), structuredClone(state)); location.hash = linkOf(state.build, title()); scrollTo(0, 0); };

function panel(...rest) {
  const b = state.build;
  if (!b) return h('aside', { class: 'panel', id: 'panel' }, h('p', { class: 'name', style: 'border:0' }, busy ? 'Working it out' : broken ? "That didn't load" : problem ? 'No build fits that' : 'Your build'), h('p', { class: 'dim' }, busy ? 'This takes a second.' : problem ?? 'Tap what you do and it shows up here.'));
  return h('aside', { class: `panel${busy ? ' busy' : ''}`, id: 'panel', 'aria-label': 'Your build' }, nameBox(), whyName(), h('p', { class: 'why' }, 'Tap the name to change it.'), problem && h('p', { class: 'warn' }, problem), chart(b, state.wish), rest);
}
const dock = (label, onclick) => h('div', { class: 'dock' }, h('button', key('peek', { class: 'peek', onclick: () => $('panel').scrollIntoView({ behavior: 'smooth' }) }), h('b', {}, state.build ? title() : busy ? 'Working it out' : 'Tap what you do'), h('span', {}, state.build ? list(topBadges(state.build, 2).map(([x]) => x.name)) : 'Your build shows up here')), h('button', key('dock', { class: 'go', disabled: !state.build || (view === 'tune' && busy), onclick }), label));

// ---------- step 1: how you play ----------
function clashBox(set) {
  const { kind, id, options, alone } = clash, w = state.wish, name = PLAY[id].label, names = ids => list(ids.map(x => PLAY[x].label)), b = (k, t, onclick) => h('button', key(`clash-${k}`, { onclick }), t);
  const no = b('no', 'Never mind', () => { clash = null; render(); document.querySelector(`[data-key="${kind}-${id}"]`)?.focus({ preventScroll: true }); });
  const say = (title, text, ...buttons) => h('div', { class: 'clash', id: 'clash', role: 'status' }, h('b', {}, title), text && h('p', {}, text), h('div', { class: 'pills' }, buttons, no));
  if (kind === 'play') {
    const title = `${name} doesn't fit with everything you picked.`;
    if (!options) return say(title, 'Checking what you could swap.');
    if (!options.length) return say(title, asked().length ? `You also asked for ${list(asked().map(([, t]) => t))}. Remove that to make room.` : 'Untap something to make room.');
    return say(title, 'Swap something out to make room:', options.map(out => b(out.join('-'), `Drop ${names(out)}`, () => set({ does: [...w.does.filter(x => !out.includes(x)), id], star: w.star.filter(x => !out.includes(x)), drop: w.drop.filter(x => !PLAY[id].badges.includes(x)) }, `${name} is in, ${names(out)} ${out.length > 1 ? 'are' : 'is'} out.`))));
  }
  const pair = starred(w, id).star, other = pair.filter(x => x !== id);
  if (alone == null) return say(`${name} can't reach Amethyst with your other picks.`, 'Checking why.');
  if (alone) return say(`${names([...other, id])} can't both be Amethyst with your other picks.`, 'Pick one, or keep both and one of them stops at Diamond.', b('one', `Just ${name}`, () => set({ star: [id] })), b('both', 'Keep both', () => set({ star: pair })));
  return say(`${name} stops at Diamond with your other picks.`, 'Untap something to get it to Amethyst.', b('both', 'Make it my thing anyway', () => set({ star: pair })));
}
function playView() {
  const w = state.wish, toggle = (xs, id) => xs.includes(id) ? xs.filter(x => x !== id) : [...xs, id];
  const set = (change, said) => {
    clash = null;
    // A build that came from a link has no plays behind it, so there is nothing to search again.
    if (!w.does.length && !(change.does ?? []).length) { state.wish = { ...w, ...change }; save(); return render(); }
    const next = { ...w, ...change }, redo = () => { state.wish = next.does.length ? next : structuredClone(EMPTY); };
    if (said || state.lowered) act(said ?? 'Your build was redone, so the badges you lowered are back up.', redo); else redo();
    refresh();
  };
  // The newest answer wins: picking a play brings back badges dropped earlier, and starring it brings back its main one.
  const allow = ids => w.drop.filter(id => !ids.includes(id));
  const play = p => shade(pick(`play-${p.id}`, w.does.includes(p.id), `pill ${p.group}`, p.label, () => {
    const on = w.does.includes(p.id), does = toggle(w.does, p.id);
    if (!on && dim.play.has(p.id)) return askSwap('play', p.id);
    taps = on ? taps.filter(t => t.id !== p.id) : [...taps, { kind: 'play', id: p.id }];
    set({ does, star: w.star.filter(id => does.includes(id)), drop: does.includes(p.id) ? allow(p.badges) : w.drop });
  }), 'play', p.id);
  const star = id => { const on = w.star.includes(id), p = PLAY[id]; const el = h('button', key(`star-${id}`, { class: `pill ${p.group}${on ? ' star' : ''}`, 'aria-pressed': String(on), onclick: () => {
    if (!on && dim.star.has(id)) return askSwap('star', id);
    taps = on ? taps.filter(t => t.kind !== 'star' || t.id !== id) : [...taps, { kind: 'star', id, was: w.star }];
    set(on ? { star: w.star.filter(x => x !== id) } : { star: starred(w, id).star, drop: allow(p.badges.slice(0, 1)) });
  } }), on ? `★ ${p.label}` : p.label); return on ? el : shade(el, 'star', id); };
  const box = where => clash && (clash.kind === 'star' ? 'star' : PLAY[clash.id].side) === where && clashBox(set);
  const gaps = gapsFor(w.does), low = state.build ? profile(state.build).filter(a => a.value <= 40).map(a => a.name.toLowerCase()) : [];
  const missed = state.build && !busy ? unserved(w, state.build.equipped).map(id => PLAY[id].label) : [], forced = state.build && !busy ? overNever() : null;
  const extras = [...asked().map(([id, t]) => [`more-${id}`, t, () => { const { [id]: _, ...more } = w.more; set({ more }); }]), ...w.drop.map(id => [`dropped-${id}`, `No ${badgeById[id].name}`, () => set({ drop: allow([id]) })])];
  return [h('div', { class: 'split' }, h('div', {},
    h('h1', {}, 'What do you do out there?'), h('p', { class: 'sub' }, 'Tap what you do. Everything you tap ends up great, so plays that no longer fit go dim.'),
    h('h2', {}, 'On offense'), h('div', { class: 'pills' }, PLAYS.filter(p => p.side === 'offense').map(play)), box('offense'),
    h('h2', {}, 'On defense'), h('div', { class: 'pills' }, PLAYS.filter(p => p.side === 'defense').map(play)), box('defense'),
    w.does.length > 1 && [h('h2', {}, 'Which one or two are your thing?'), h('div', { class: 'pills' }, w.does.map(star)), box('star')],
    (w.star.length > 0 || w.does.length > 3) && gaps.length > 0 && [h('h2', {}, "You didn't mention these. Do you…"), h('ul', { class: 'gaps' }, gaps.map(g => h('li', {}, h('span', {}, `${g.label}?`), choice(`gap-${g.id}`, g.label, [['yes', 'Yes'], ['sometimes', 'Sometimes'], ['never', 'Never']], w.gaps[g.id], v => set({ gaps: { ...w.gaps, [g.id]: v } })))))],
    extras.length > 0 && [h('h2', {}, 'You also asked for'), h('div', { class: 'pills' }, extras.map(([k, t, off]) => h('button', key(k, { class: 'pill', 'aria-label': `Remove: ${t}`, onclick: off }), `${t} ×`)))]),
  panel(state.build && [
    missed.length ? h('p', { class: 'low' }, h('b', {}, "Not at Diamond: "), `${list(missed)}.`) : null, forced,
    low.length ? h('p', { class: 'low' }, h('b', {}, 'Low to pay for it: '), `${list(low)}.`) : null, h('button', key('next', { class: 'go', onclick: go('tune') }), 'Make it mine'),
    h('h3', {}, 'Every badge it unlocks'), h('p', { class: 'why' }, room(state.build)), unlocked(state.build).map(([t, xs]) => [h('h4', { class: `t${t}` }, h('span', { class: 'tier' }, TIERS[t])), h('ul', { class: 'best' }, xs.map(x => h('li', { class: `t${t}`, title: BADGE_EFFECTS[x.id] ?? '' }, x.name)))])])),
  dock('Next', go('tune'))];
}

// ---------- step 2: keep what fits ----------
const wear = (k, t) => { state.build = { ...state.build, equipped: state.build.equipped.map((x, i) => i === k ? t : x) }; trade = null; side.cancel(); };
const without = (xs, id) => xs.filter(x => x !== id);
function drop(k) {
  const b = BADGES[k];
  const at = topBadges(state.build, 99).findIndex(([x]) => x === b);
  const undo = act(null, () => { wear(k, 0); gone = { name: b.name, at }; rowNote = null; state.wish = { ...state.wish, drop: [...without(state.wish.drop, b.id), b.id], keep: without(state.wish.keep, b.id) }; });
  gone.undo = () => { const { name } = state; undo(); state.name = name; save(); render(); };
  save(); render();
  if (!document.querySelector('.refund')) toast(`${b.name} is gone.`, gone.undo);
  document.querySelector('.offers button')?.focus({ preventScroll: true });
}
function raise(k, to) {
  wear(k, to); gone = rowNote = null; $('toast').replaceChildren();
  const id = BADGES[k].id;
  state.wish = { ...state.wish, keep: [...without(state.wish.keep, id), id], drop: without(state.wish.drop, id) };
  save(); render();
}
function tryRaise(k) {
  const b = BADGES[k], now = state.build.equipped[k], { free, tiers } = loadout(state.build), cost = TIER_POINTS[now + 1] - TIER_POINTS[now];
  if (now >= (badgeLimits(state.build)?.[b.id] ?? 5)) rowNote = { k, text: `${TIERS[now]} is as high as the game allows with the ${state.build.anomaly} anomaly.` };
  else if (tiers[k] <= now) rowNote = { k, text: `${TIERS[now + 1]} needs ${b.tiers[now].map(reqText).join(', or ')}. Use "I want more" to raise it.` };
  else if (cost > free) rowNote = { k, text: `${TIERS[now + 1]} costs ${cost} badge points and you have ${free}. Lower or drop another badge first.` };
  else return raise(k, now + 1);
  render();
}
function ask(id, label) {
  side.cancel();
  if (trade?.id === id) { trade = null; return render(); }
  const b = state.build, to = nextLevel(id, b.values[IDX[id]]);
  trade = { id, label, reason: to ? null : `${label} is already as high as it goes.` };
  render();
  if (!to) return;
  const wish = { ...state.wish, more: { ...state.wish.more, [id]: to } }, mine = trade;
  // Stay at this position when it can do it, so a small ask stays a small change.
  const look = (asking, otherwise) => side.start(asking, .6, out => { if (out.results[0]) Object.assign(mine, { r: out.results[0], wish, reason: null }); else mine.reason = asked().length ? `No build gets ${label} to ${to} together with what you already asked for: ${list(asked().map(([, t]) => t))}. You can remove those on the first page.` : `No build that does what you do gets ${label} to ${to}.`; }, err => {
    if (trade !== mine) return;
    if (!err && !mine.r && otherwise) { mine.reason = null; return otherwise(); }
    if (err) mine.reason = err;
    render();
  });
  look({ ...wish, ...sameBody(b) }, () => look(wish, () => look({ ...wish, ...sameBody(b), loose: true }, () => look({ ...wish, loose: true }))));
}
function tradeBox() {
  if (!trade) return null;
  if (trade.reason) return h('div', { class: 'trade', role: 'status' }, h('b', {}, "Can't do that one. "), trade.reason);
  if (!trade.r) return h('div', { class: 'trade', role: 'status' }, 'Checking what it costs.');
  const { id } = trade, a = state.build, b = { ...trade.r.build, equipped: trade.r.equipped }, moves = ATTRS.map((x, i) => ({ name: x.name, id: x.id, from: a.values[i], to: b.values[i], d: b.values[i] - a.values[i] })).filter(m => Math.abs(m.d) >= 3 || (m.id === trade.id && m.d));
  const asked = m => m.id === trade.id ? 1000 : 0, line = (m, c) => h('p', { class: c }, `${m.name} ${m.from} to ${m.to}`);
  const already = unserved(state.wish, a.equipped), under = unserved(trade.wish, b.equipped).filter(x => !already.includes(x)).map(x => PLAY[x].label);
  const { gained, lost } = diffTiers(loadout(a).tiers, loadout(b).tiers), named = xs => xs.sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from)).slice(0, 3).map(x => `${badgeById[x.id].name} ${x.to ? TIERS[x.to] : 'gone'}`);
  const why = reasons(state.wish), mine = xs => { const own = xs.filter(x => why[x.id] || state.wish.keep.includes(x.id)); return own.length ? own : xs; };
  return h('div', { class: 'trade', role: 'status' }, h('b', {}, `Here's the trade`),
    [['Position', POSITIONS[a.position].name, POSITIONS[b.position].name], ['Height', fmtHeight(a.height), fmtHeight(b.height)], ['Wingspan', fmtHeight(a.wingspan), fmtHeight(b.wingspan)], ['Weight', `${a.weight} lb`, `${b.weight} lb`], ['Body type', a.body, b.body], ['Anomaly', a.anomaly, b.anomaly]].filter(([, from, to]) => from !== to).map(([t, from, to]) => h('p', {}, `${t} ${from} to ${to}`)),
    moves.filter(m => m.d > 0).sort((x, y) => asked(y) + y.d - asked(x) - x.d).slice(0, 4).map(m => line(m, 'gain')), gained.length ? h('p', { class: 'gain' }, `Badges: ${named(mine(gained)).join(', ')}`) : null,
    moves.filter(m => m.d < 0).sort((x, y) => x.d - y.d).slice(0, 4).map(m => line(m, 'loss')), lost.length ? h('p', { class: 'loss' }, `Badges: ${named(mine(lost)).join(', ')}`) : null,
    under.length ? h('p', { class: 'loss' }, `No longer at Diamond: ${list(under)}`) : null,
    h('div', { class: 'pair' }, h('button', key('trade-yes', { onclick: () => { act('Done.', () => { take(trade.r); state.wish = trade.wish; trade = gone = rowNote = null; }); save(); render(); document.querySelector(`[data-key="more-${id}"]`)?.focus({ preventScroll: true }); } }), 'Do it'), h('button', key('trade-no', { onclick: () => { trade = null; render(); } }), 'Keep mine')));
}
function tuneView() {
  const b = state.build, w = state.wish, { free, tiers, buys } = loadout(b), why = reasons(w), knows = w.does.length > 0;
  const offers = buys.filter(x => x.to > 1 && BADGE_EFFECTS[x.id] && ratingWeight(x.id) >= 1 && !w.drop.includes(x.id)).sort((x, y) => (why[y.id]?.weight ?? 0) - (why[x.id]?.weight ?? 0) || y.cost - x.cost).slice(0, 3);
  const row = ([x, t]) => {
    const { k } = badgeById[x.id], extra = knows && !why[x.id] && !w.keep.includes(x.id);
    return h('li', { class: `t${t}` }, h('div', {}, h('b', {}, x.name), h('em', {}, TIERS[t]), tiers[k] > t && h('span', { class: 'dim' }, `, unlocked to ${TIERS[tiers[k]]}`), extra && [' ', h('span', { class: 'tag' }, 'Extra, from leftover points')], h('p', {}, BADGE_EFFECTS[x.id] ?? 'Nobody has found what this one does.')),
      h('div', { class: 'ctl' }, h('button', key(`down-${x.id}`, { 'aria-label': `Lower ${x.name}`, disabled: busy || t < 2, onclick: () => { wear(k, t - 1); state.lowered = true; gone = rowNote = null; $('toast').replaceChildren(); save(); render(); } }), '−'), h('button', key(`up-${x.id}`, { 'aria-label': `Raise ${x.name}`, disabled: busy || t > 4, onclick: () => tryRaise(k) }), '+'), h('button', key(`drop-${x.id}`, { class: 'drop', disabled: busy, 'aria-label': extra ? `Swap ${x.name}` : `Don't need ${x.name}`, onclick: () => drop(k) }), extra ? 'Swap it' : "Don't need it")),
      rowNote?.k === k && h('p', { class: 'note', role: 'status' }, rowNote.text));
  };
  const spare = unlocked(b).flatMap(([t, xs]) => xs.map(x => ({ x, t, k: badgeById[x.id].k, buy: buys.find(y => y.id === x.id) }))).filter(({ k }) => !b.equipped[k]);
  const equip = ({ x, t, k, buy }) => {
    if (!buy) { rowNote = { k, text: `You have no badge points left. Lower or drop an equipped badge to make room for ${x.name}.` }; return render(); }
    raise(k, buy.to); toast(`${x.name} is equipped${buy.to < t ? ` at ${TIERS[buy.to]}, which is what you can afford` : ''}.`);
    document.querySelector(`[data-key="drop-${x.id}"]`)?.focus({ preventScroll: true });
  };
  const more = spare.map(s => h('li', { class: `t${s.t}` }, h('div', {}, h('b', {}, s.x.name), h('em', {}, TIERS[s.t]), h('span', { class: 'dim' }, `, ${TIER_POINTS[s.t]} point${TIER_POINTS[s.t] === 1 ? '' : 's'}`), h('p', {}, BADGE_EFFECTS[s.x.id] ?? 'Nobody has found what this one does.')),
    h('div', { class: 'ctl' }, h('button', key(`equip-${s.x.id}`, { class: 'drop', disabled: busy, 'aria-label': `Equip ${s.x.name}`, onclick: () => equip(s) }), s.buy && s.buy.to < s.t ? `Equip at ${TIERS[s.buy.to]}` : 'Equip')),
    rowNote?.k === s.k && h('p', { class: 'note', role: 'status' }, rowNote.text)));
  const rows = topBadges(b, 99).map(row), refund = free > 0 && offers.length > 0 && h('div', { class: 'refund' }, h('p', {}, gone && h('b', {}, `${gone.name} is gone. `), `You have ${free} badge point${free === 1 ? '' : 's'} to spend:`),
    h('div', { class: 'offers' }, offers.map(o => h('button', key(`offer-${o.id}`, { disabled: busy, onclick: () => { gone = null; raise(badgeById[o.id].k, o.to); } }), h('b', {}, `${badgeById[o.id].name}, ${TIERS[o.to]}`), h('span', {}, why[o.id]?.you ?? BADGE_EFFECTS[o.id]))), gone && h('button', key('undo-drop', { class: 'back', onclick: gone.undo }), `Keep ${gone.name}`)));
  return [h('div', { class: 'split' }, h('div', {},
    h('h1', {}, 'Keep what fits you'), h('p', { class: 'sub' }, "Drop badges you won't use and spend the points on ones you will."), busy && h('p', { class: 'warn', role: 'status' }, 'Finishing your build. This takes a few seconds.'),
    !gone && refund,
    h('h2', {}, 'Equipped'), h('ul', { class: 'badges' }, gone && refund ? rows.toSpliced(gone.at, 0, h('li', { class: 'slot' }, refund)) : rows),
    spare.length ? [h('h2', {}, 'Also unlocked'), h('p', { class: 'dim' }, `Equip any of these instead. You have ${free} badge point${free === 1 ? '' : 's'} left.`), h('ul', { class: 'badges rest' }, more)] : null,
    h('p', { class: 'sub' }, h('a', { href: '#play', onclick: go('play') }, 'Back to how you play'))),
  panel(h('h3', {}, 'I want more…'), h('div', { class: 'more' }, MORE.map(([id, t]) => { const b = pick(`more-${id}`, trade?.id === id, '', t, () => ask(id, t)); b.disabled = busy; return b; })), tradeBox(), h('button', key('done', { class: 'go', disabled: busy, onclick: show }), busy ? 'Finishing your build' : 'Show my build'))),
  dock('Done', show)];
}

// ---------- step 3: the build ----------
let opened = null;
const TUNING = 'pblab.tuning';
// Says so when a finished bar was only possible by raising something the player never does.
function overNever() {
  const over = neverStats(state.wish).flatMap(g => { const high = g.stats.filter(s => state.build.values[IDX[s]] > MIN + 15); return high.length ? [[GAPS.find(x => x.id === g.id).label.toLowerCase(), high]] : []; });
  return over.length ? h('p', { class: 'low' }, h('b', {}, 'Can\'t be skipped: '), `you never ${list(over.map(([t]) => t))}, but the game wants a full bar, so this has ${list(over.flatMap(([, xs]) => xs.map(s => `${ATTRS[IDX[s]].name} ${state.build.values[IDX[s]]}`)))}.`) : null;
}
function buildView() {
  const b = state.build, w = state.wish, axes = profile(b, w).sort((x, y) => y.strength - x.strength), good = axes.filter(a => a.value >= 80).slice(0, 4), weak = axes.filter(a => a.value <= 55).sort((x, y) => x.value - y.value).slice(0, 4);
  const [main, ...others] = rankTakeovers(b, w), bar = barFill(b, b.values), { problems } = loadout(b), n = auto(), link = linkOf(b, title()), saved = store.get('builds', []).some(x => x.link === link);
  const alerts = [
    overNever()?.textContent,
    bar < 99 && `This build isn't finished: the bar reads ${bar} of 99. Open Fine-tune to spend the rest.`, ...problems.map(p => `Badge problem: ${p}.`),
    spend(b.values) > budget(b) + 2 && 'These attributes cost more than this body can pay for.',
    opened?.lowered.length && `Lowered to fit this body: ${opened.lowered.join(', ')}.`, opened?.suggested && "This link didn't include badges, so these are a suggestion.",
    !isMeasured(b) && "This body's limits are predicted, not read from the game. Before you spend anything, check in game that the bar reads 99.",
    atCap(b).length && `Check first in game: ${atCap(b).map(id => `${ATTRS[IDX[id]].name} ${b.values[IDX[id]]}`).join(', ')}.`].filter(Boolean);
  const worn = x => b.equipped[badgeById[x.id].k], tiers = unlocked(b).map(([t, xs]) => [t, xs.toSorted((x, y) => worn(y) - worn(x))]);
  return [h('div', { class: 'hero' }, h('div', {}, h('h1', {}, title()), n?.why && title().startsWith(n.prefix) ? h('p', { class: 'why' }, h('b', {}, `${n.prefix}: `), `${n.why}.`) : null),
    h('div', { class: 'acts' }, h('button', key('copy', { class: 'go', onclick: copy }), 'Copy link'), h('button', key('change', { onclick: change }), 'Change it'), h('button', key('save', { disabled: saved, onclick: keep }), saved ? 'Saved' : 'Save'), h('a', { class: 'btn', href: `finetune.html#${encode(b)}`, onclick: () => { save(); try { sessionStorage.setItem(TUNING, JSON.stringify({ code: encode(b), wish: w, name: state.name, own: state.own })); } catch { /* Without it the edited build opens like any other link. */ } } }, 'Fine-tune'))),
  alerts.map(t => h('p', { class: 'alert' }, t)),
  h('div', { class: 'view' }, h('div', { class: 'panel' }, chart(b, w)),
    h('div', {}, h('div', { class: 'sum' }, h('div', {}, h('h2', { class: 'gain' }, 'Good at'), h('ul', {}, good.length ? good.map(a => h('li', {}, `${a.name} ${a.value}`)) : h('li', {}, 'Nothing stands out yet'))), h('div', {}, h('h2', { class: 'loss' }, 'Weak at'), h('ul', {}, weak.length ? weak.map(a => h('li', {}, `${a.name} ${a.value}`)) : h('li', {}, 'No big holes')))),
      h('h2', {}, 'What to pick in the game'), h('ul', { class: 'body' }, [['Position', POSITIONS[b.position].name], ['Height', fmtHeight(b.height)], ['Wingspan', fmtHeight(b.wingspan)], ['Weight', `${b.weight} lb`], ['Body type', b.body], ...(b.anomaly === 'None' ? [] : [['Anomaly', b.anomaly]])].map(([t, v]) => h('li', {}, h('span', {}, t), h('b', {}, v)))),
      h('h2', {}, 'Takeover to use'), h('p', {}, h('b', {}, main.name)), h('p', { class: 'dim' }, TAKEOVER_EFFECTS[main.id]), others.length ? h('p', { class: 'why' }, `Also open: ${list(others.map(t => t.name))}.`) : null,
      h('h2', {}, 'Every badge it unlocks'), h('p', { class: 'dim' }, `${room(b)} The marked ones are equipped here. The game doesn't read this link, so equip yours there too.`), tiers.map(([t, xs]) => [h('h3', { class: `t${t}` }, h('span', { class: 'tier' }, TIERS[t])), h('ul', { class: 'wear' }, xs.map(x => h('li', {}, h('div', {}, h('b', {}, x.name), worn(x) ? h('span', { class: 'tag worn' }, worn(x) < t ? `Equipped at ${TIERS[worn(x)]}` : 'Equipped') : null), h('span', { class: 'dim' }, BADGE_EFFECTS[x.id] ?? 'Nobody has found what this one does.'))))]),
      h('h2', {}, 'Attributes'), h('div', { class: 'stats' }, GROUPS.map(g => [h('h3', { class: g }, g), h('ul', { class: g }, ATTRS.map((a, i) => a.group === g ? h('li', {}, h('span', {}, a.name), h('i', {}, h('u', { style: `width:${b.values[i]}%` })), h('b', {}, String(b.values[i]))) : null))]))))];
}
async function copy() {
  try { await navigator.clipboard.writeText(location.href); toast('Link copied.'); }
  catch { toast('Your browser blocked copying. The link is in the address bar.'); }
}
function change() { if (!state.wish.does.length) state.wish = wishFrom(state.build); adopt(); save(); go('tune')(); }
function keep() {
  const name = title(), link = linkOf(state.build, name);
  toast(store.set('builds', [{ name, link }, ...store.get('builds', []).filter(x => x.link !== link)]) ? 'Saved to My builds on this device.' : "Your browser wouldn't save it. Copy the link instead.");
  render();
}

function buildsView() {
  const all = store.get('builds', []);
  return [h('h1', {}, 'My builds'), h('p', { class: 'sub' }, 'Saved in this browser only. Copy a link to keep one somewhere else.'),
    all.length ? h('ul', { class: 'saved' }, all.map((x, i) => h('li', {}, h('a', { href: `#${x.link}` }, x.name), h('button', key(`del-${i}`, { 'aria-label': `Delete ${x.name}`, onclick: () => { store.set('builds', all.filter(y => y !== x)); render(); toast(`${x.name} deleted.`, () => { store.set('builds', all); $('toast').replaceChildren(); render(); }); } }), 'Delete')))) : h('p', { class: 'sub' }, 'Nothing saved yet.'),
    h('p', { style: 'margin-top:24px' }, h('a', { class: 'btn go', href: '#play' }, 'Make a build'))];
}

// ---------- pages ----------
const VIEWS = { play: playView, tune: tuneView, build: buildView, builds: buildsView };
// A panel taller than the window sticks once its end is in view, so all of it can be read.
const stick = () => { const p = $('panel'); if (p) p.style.top = `${Math.min(16, innerHeight - p.offsetHeight - 16)}px`; };
function render() {
  if ((view === 'tune' || view === 'build') && !state.build) { view = 'play'; history.replaceState(null, '', '#play'); }
  const old = document.activeElement, id = old?.dataset?.key, caret = old?.matches?.('textarea') ? [old.value, old.selectionStart, old.selectionEnd] : null;
  if (view === 'play') checkFit();
  $('main').replaceChildren(...VIEWS[view]().flat(9).filter(Boolean));
  stick();
  document.title = `${view === 'build' ? title() : { play: 'How you play', tune: 'Make it yours', builds: 'My builds' }[view]}: PB Lab`;
  const again = id && document.querySelector(`[data-key="${CSS.escape(id)}"]`);
  if (again) { again.focus({ preventScroll: true }); if (caret) { again.value = caret[0]; again.setSelectionRange(caret[1], caret[2]); } }
}
// Set only when Fine-tune hands back the build that was sent there, edited or not.
function tuned(code) {
  try {
    const sent = JSON.parse(sessionStorage.getItem(TUNING));
    if (!sent || sent.done !== code) return null;
    // Kept for the way back: Fine-tune may still be one step behind in the browser's history.
    sessionStorage.setItem(TUNING, JSON.stringify({ ...sent, code, now: code, done: null, own: true }));
    return sent;
  } catch { return null; }
}
function openLink(link) {
  const got = read(link), code = encode(got.build), now = state.build && encode(state.build), sent = tuned(link);
  opened = got;
  if (!busy && !unfinished && code === now && (!got.name || got.name === title())) return;
  settle(); side.cancel(); trade = gone = rowNote = problem = null; broken = unfinished = false;
  if (sent) {
    state = { ...blank(), wish: sent.wish, name: sent.name, build: got.build, own: sent.own && store.get('player', null)?.link?.split('~')[0] === sent.code };
    if (state.own) save(); else if (sent.own || sent.code !== code) adopt();
  } else {
    const past = answers.get(code);
    state = { ...blank(), wish: structuredClone(past?.wish ?? EMPTY), name: got.name ?? past?.name ?? null, build: got.build, own: false };
  }
}
function route() {
  const link = location.hash.slice(1);
  if (!link || link === 'play' || link === 'tune' || link === 'builds') {
    if (!state.own) { settle(); side.cancel(); trade = gone = rowNote = problem = null; loadDraft(); }
    if (unfinished && link !== 'builds') refresh();
    view = !link ? 'play' : link;
  } else {
    try { openLink(link); view = 'build'; }
    catch { view = 'play'; if (!state.own) loadDraft(); toast("That build link doesn't work. Check that all of it was copied."); }
  }
  render();
}

loadDraft();
$('over').onclick = () => { act('Started over.', () => { settle(); side.cancel(); state = blank(); trade = gone = rowNote = problem = null; broken = unfinished = false; }); save(); if (view === 'play') render(); else location.hash = 'play'; };
addEventListener('hashchange', route);
addEventListener('resize', stick);
// A page brought back by the browser's Back button still remembers an older draft.
addEventListener('pageshow', e => {
  if (!e.persisted || !state.own || store.get('player', null)?.link === (state.build && linkOf(state.build, title()))) return;
  state.own = false;
  route();
});
route();
