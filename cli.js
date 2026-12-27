#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ATTRS, BADGES, BADGE_GROUPS, BODIES, LINKS, POSITIONS, TAKEOVERS, TIERS } from './engine/data.js';
import { loadout } from './engine/loadout.js';
import { BADGE_RATINGS } from './engine/ratings.js';
import { BADGE_EFFECTS, STAT_ROLES, TAKEOVER_EFFECTS } from './engine/effects.js';
import { applyLinks, decode, encode, fmtHeight } from './engine/build.js';
import { caps, isMeasured } from './engine/caps.js';
import { BAR_MAX, fits } from './engine/cost.js';
import { describe, diffTiers, optimize } from './engine/optimize.js';

const ANOMALY_SETS = [...new Set(Object.values(POSITIONS).map(p => p.anomalies.join(', ')))];
const ANOMALIES = ANOMALY_SETS.map(s => `${' '.repeat(25)}${Object.keys(POSITIONS).filter(k => POSITIONS[k].anomalies.join(', ') === s).join(', ').padEnd(8)}${s}`).join('\n');
const HELP = `Practical Basketball build optimizer

  node cli.js optimize [flags]        find the best finished builds
  node cli.js evaluate <code>         badges, takeovers, bar and rule problems of one build
  node cli.js compare <code> <code>   what changes from the first build to the second
  node cli.js swap <code> <badge:tier>...  change equipped badges, see the points left and what they buy, e.g. swap <code> hustler:0
  node cli.js caps <body> --position  stat caps, e.g. caps 6'5 6'7 200 Normal --position SG  (height wingspan weight body [anomaly])
  node cli.js badges [filter]         what badges do, ids and tier requirements; filter by name, group, stat id or effect (screens, contact)
  node cli.js takeovers               what takeovers do, ids and requirements
  node cli.js stats [filter]          what each stat is for and what needs it; filter by name, group (physicals) or stat id

optimize flags
  --badge id:tier        must-have badge, 1-5 or a tier name; repeatable     --badge limitless-shooter:5
  --takeover id          must-have takeover; repeatable                     --takeover paint-controller --takeover rim-rocker
  --stat id=min          minimum stat; repeatable                           --stat pd=80
  --max id=max           maximum stat, for ones you will never use; repeatable   --max pa=25
  --finishing 0-3, --shooting 0-3, --playmaking 0-3, --defense 0-3
                         how much each badge group matters (default 0; all 0 means equal)
  --prefer id=0-3        how much one badge or stat matters; repeatable    --prefer hustler=3 --prefer corner-spot-up=0 --prefer rb=2
                         a badge's number replaces its group's, and 0 means never equip it; badges with no known
                         effect count 0 until you name them. Players' ratings (engine/ratings.js) scale the group's
                         number for badges you do not name. A stat counts 0 until you name it, and at 99 is worth
                         an Amethyst badge with the same number
  --height, --wingspan   one value or min-max: 6'5, 6ft5, 77, 6'3-6'6
  --weight               pounds, one value or min-max: 190-205
  --body a,b             ${BODIES.join(', ')} (default any)
  --anomaly a,b          default None; the choices depend on position:
${ANOMALIES}
  --position             ${Object.keys(POSITIONS).join(', ')} (default SG)
  --count n              how many clearly different builds, 1-100 (default 10)
  --query file|-         read a JSON query (see CONTRACT.md) from a file or stdin; other flags override it
  --effort n             scale the search time (default 1; 5 is slower and slightly better)

A code from optimize or swap ends with its equipped badges. Older codes without them still work, and evaluate then
suggests a loadout. Group flags, --prefer and --badge id:tier make evaluate suggest a new loadout for any code.
Every command takes --json for exact output and --help.
`;

const fail = message => { throw new Error(message); };
const ATTR = Object.fromEntries(ATTRS.map(a => [a.id, a]));
const nameOf = Object.fromEntries([...BADGES, ...TAKEOVERS].map(x => [x.id, x.name]));
const num = (s, what) => /^\d*\.?\d+$/.test(s) ? Number(s) : fail(`${what} must be a number, got "${s}"`);

function inches(s) {
  const m = /^(\d)(?:'|ft)(\d{1,2})?(?:"|in)?$/i.exec(s);
  if (m && +(m[2] ?? 0) < 12) return m[1] * 12 + +(m[2] ?? 0);
  return /^\d{2}$/.test(s) ? +s : fail(`Cannot read the length "${s}". Use 6'5, 6ft5 or 77.`);
}
const span = (s, read) => { const p = s.split('-').map(x => read(x.trim())); return p.length > 2 ? fail(`Use one value or min-max, got "${s}"`) : [p[0], p.at(-1)]; };
const oneOf = (s, all, what) => all.find(x => x.toLowerCase() === s.trim().toLowerCase()) ?? fail(`Unknown ${what} "${s}". Available: ${all.join(', ')}`);

function idOf(s, set, what) {
  const id = s.trim().toLowerCase().replace('&', 'and').replace(/[^a-z]+/g, '-'), hit = set.find(x => x.id === id);
  if (hit) return id;
  const near = set.filter(x => id.split('-').some(w => w.length > 2 && x.id.includes(w))).map(x => x.id);
  return fail(`Unknown ${what} "${s}". ${near.length ? `Did you mean ${near.join(', ')}?` : `List them with: node cli.js ${what}s`}`);
}
function tierOrOff(s) { return ['0', 'none', 'off'].includes(s?.toLowerCase()) ? 0 : tierOf(s); }
function tierOf(s) {
  const n = /^[1-5]$/.test(s) ? +s : TIERS.findIndex(t => t.toLowerCase() === s?.toLowerCase());
  return n > 0 ? n : fail(`Badge tier must be 1-5 or ${TIERS.slice(1).join('/')}, got "${s ?? ''}". Example: --badge locks:4`);
}

const OPTIONS = {
  json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, query: { type: 'string' }, badge: { type: 'string', multiple: true }, prefer: { type: 'string', multiple: true }, stat: { type: 'string', multiple: true }, max: { type: 'string', multiple: true }, takeover: { type: 'string', multiple: true },
  ...Object.fromEntries(['height', 'wingspan', 'weight', 'body', 'anomaly', 'position', 'count', 'effort', ...BADGE_GROUPS.map(g => g.toLowerCase())].map(k => [k, { type: 'string' }])),
};

function priorities(o, base = {}) {
  const p = { ...base };
  for (const g of BADGE_GROUPS) if (o[g.toLowerCase()] != null) p[g] = num(o[g.toLowerCase()], `--${g.toLowerCase()}`);
  return p;
}
function prefer(o, base = {}) {
  const p = { ...base };
  for (const s of o.prefer ?? []) { const [id, n] = s.split(/[=:]/); p[ATTR[id] ? id : idOf(id, BADGES, 'badge')] = num(n ?? '', `--prefer ${id}`); }
  return p;
}
function badges(o, base = {}) {
  const p = { ...base };
  for (const b of o.badge ?? []) { const [id, tier] = b.split(':'); p[idOf(id, BADGES, 'badge')] = tierOf(tier); }
  return p;
}
function buildQuery(o) {
  let q = {};
  if (o.query != null) {
    let text;
    try { text = readFileSync(o.query === '-' ? 0 : o.query, 'utf8'); } catch (e) { fail(`Cannot read the query: ${e.message}`); }
    try { q = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { fail(`The query is not valid JSON: ${e.message}`); }
    if (!q || typeof q !== 'object' || Array.isArray(q)) fail('The query must be a JSON object');
    const known = ['position', 'anomalies', 'height', 'wingspan', 'weight', 'bodies', 'badges', 'takeovers', 'stats', 'max', 'priorities', 'prefer', 'noBronze', 'count'];
    const odd = Object.keys(q).filter(k => !known.includes(k));
    if (odd.length) fail(`Unknown query field ${odd.join(', ')}. Available: ${known.join(', ')}`);
  }
  q = { ...q, badges: badges(o, q.badges), stats: { ...q.stats }, max: { ...q.max }, priorities: priorities(o, q.priorities), prefer: prefer(o, q.prefer) };
  for (const [flag, end, into] of [['stat', 'min', q.stats], ['max', 'max', q.max]]) for (const s of o[flag] ?? []) {
    const [id, n] = s.split(/[=:]/);
    if (!ATTR[id] || !n) fail(`Cannot read --${flag} "${s}". Use id=${end}, with id one of: ${ATTRS.map(a => `${a.id} (${a.name})`).join(', ')}`);
    into[id] = num(n, `--${flag} ${id}`);
  }
  if (o.takeover) q.takeovers = [].concat(q.takeovers ?? [], o.takeover.map(t => idOf(t, TAKEOVERS, 'takeover')));
  if (o.position) q.position = o.position.toUpperCase();
  if (o.height) q.height = span(o.height, inches);
  if (o.wingspan) q.wingspan = span(o.wingspan, inches);
  if (o.weight) q.weight = span(o.weight, s => num(s, '--weight'));
  if (o.body) q.bodies = o.body.split(',').map(b => oneOf(b, BODIES, 'body'));
  if (o.anomaly) { const p = POSITIONS[q.position ?? 'SG'] ?? fail(`Unknown position "${q.position}"`); q.anomalies = o.anomaly.split(',').map(a => oneOf(a, p.anomalies, `${p.name} anomaly`)); }
  if (o.count) q.count = num(o.count, '--count');
  return q;
}

function load(code) {
  const b = decode(code), p = POSITIONS[b.position];
  if (!p) fail(`Only ${Object.keys(POSITIONS).join(', ')} builds are supported so far, got "${b.position}"`);
  if (!b.values.every(Number.isInteger)) fail('Attribute values must be whole numbers');
  checkBody(b);
  return b;
}
function bodyProblem(b) {
  const p = POSITIONS[b.position], wrong = [], bad = (ok, text) => { if (!ok) wrong.push(text); };
  bad(b.height >= p.height[0] && b.height <= p.height[1], `height must be ${fmtHeight(p.height[0])} to ${fmtHeight(p.height[1])}`);
  bad(b.wingspan >= b.height && b.wingspan <= b.height + p.wingspanMax, `wingspan must be ${fmtHeight(b.height)} to ${fmtHeight(b.height + p.wingspanMax)} at that height`);
  bad(b.weight >= p.weight[0] && b.weight <= p.weight[1] && b.weight % p.weightStep === 0, `weight must be ${p.weight[0]}-${p.weight[1]} lb in ${p.weightStep} lb steps`);
  bad(BODIES.includes(b.body), `body must be one of ${BODIES.join(', ')}`);
  bad(p.anomalies.includes(b.anomaly), `anomaly must be one of ${p.anomalies.join(', ')}`);
  return wrong[0];
}
function checkBody(b) {
  const wrong = bodyProblem(b);
  if (!wrong) return;
  const fits = Object.keys(POSITIONS).filter(position => !bodyProblem({ ...b, position }));
  fail(`Not a legal ${POSITIONS[b.position].name} body: ${wrong}${fits.length ? `. It is legal at ${fits.join(', ')}` : ''}`);
}
function problems(b, r) {
  const c = caps(b), linked = applyLinks(b.values), out = [];
  b.values.forEach((n, i) => { if (n > c[i]) out.push(`${ATTRS[i].name} ${n} is over its cap of ${c[i]}${isMeasured(b) ? '' : ' (predicted cap)'}`); });
  b.values.forEach((n, i) => { if (n < linked[i]) out.push(`${ATTRS[i].name} ${n} must be at least ${linked[i]} because of a linked stat`); });
  if (b.equipped) out.push(...loadout(b).problems);
  if (!fits(b, b.values)) out.push(`costs ${r.spent} points, but this body has ${r.budget}`);
  else if (r.slack > 0) out.push(`unfinished: ${r.slack} points left, and the bar must read ${BAR_MAX}`);
  return out;
}

const bodyText = b => `${b.position} ${fmtHeight(b.height)}, ${fmtHeight(b.wingspan)} wingspan, ${b.weight} lb, ${b.body}${b.anomaly === 'None' ? '' : `, ${b.anomaly} anomaly`}`;
const groups = [...new Set(ATTRS.map(a => a.group))];
const statLines = v => groups.map(g => `  ${g.padEnd(11)}${ATTRS.flatMap((a, i) => a.group === g ? [`${a.name} ${v[i]}`] : []).join(', ')}`);
const badgeLines = tiers => BADGE_GROUPS.flatMap(g => { const on = BADGES.flatMap((b, i) => b.group === g && tiers[i] ? [[tiers[i], `${b.name} ${TIERS[tiers[i]]}`]] : []).sort((a, b) => b[0] - a[0]); return on.length ? [`  ${g.padEnd(11)}${on.map(x => x[1]).join(', ')}`] : []; });
const changes = d => [...d.gained.map(c => `+ ${nameOf[c.id]} ${TIERS[c.from]} -> ${TIERS[c.to]}`), ...d.lost.map(c => `- ${nameOf[c.id]} ${TIERS[c.from]} -> ${TIERS[c.to]}`)];
const routeText = routes => routes.map(r => r.map(([i, n]) => `${ATTRS[i].id} ${n}`).join(' + ') || 'no requirement').join('  or  ');
const caveat = builds => [
  ...(builds.every(isMeasured) ? [] : ['Estimate: caps marked "predicted" come from a formula, not from the game.']),
];
const show = (r, title, equipped = 'Equipped') => [
  `${title}  score ${r.score}`, `  ${bodyText(r.build)}  [caps ${isMeasured(r.build) ? 'measured' : 'predicted'}]`, `  ${r.code}`,
  `  Badge points ${r.points} (from ${r.total} unlocked)  Bar ${r.bar} of ${BAR_MAX}, ${r.spent} of ${r.budget} points spent`,
  ...(r.spent > r.budget && fits(r.build, r.build.values) ? ['  Finish with a stat above 89, or the bar fills before the last point.'] : []),
  ...(r.atCap.length ? [`  Check in game first: ${r.atCap.map(a => `${ATTR[a].name} ${r.build.values[ATTRS.indexOf(ATTR[a])]}`).join(', ')} only ${r.atCap.length > 1 ? 'fit' : 'fits'} if the predicted cap is exactly right`] : []),
  `  Takeovers  ${r.takeovers.map(t => nameOf[t]).join(', ')}`, ...statLines(r.build.values),
  ...(r.leftLow.length ? [`  Left low   ${r.leftLow.map(a => `${ATTR[a].name} ${r.build.values[ATTRS.indexOf(ATTR[a])]}`).join(', ')}  (these only score through badges; raise one with --stat or --prefer)`] : []),
  ...(r.budgetOnly.length ? ['  Raised only for badge budget (hold one down with --max)', ...r.budgetOnly.map(x => `    ${ATTR[x.id].name} ${r.build.values[ATTRS.indexOf(ATTR[x.id])]}: the equipped badges need ${x.enough}, the rest brings ${x.points} badge points${x.takeovers.length ? ` and offers ${x.takeovers.map(t => nameOf[t]).join(', ')}` : ''}`)] : []),
  ` ${equipped}`, ...badgeLines(r.equipped),
  ...(r.benched.length ? [' Unlocked but not equipped, with a cheapest swap (dropping another badge of equal worth works too)', ...r.benched.map(x => `  ${nameOf[x.id]} ${TIERS[x.tier]}: ${x.drop.length ? x.drop.map(d => d.to ? `lower ${nameOf[d.id]} to ${TIERS[d.to]}` : `drop ${nameOf[d.id]} ${TIERS[d.from]}`).join(', ') : 'fits as is'}  (swap <code> ${[`${x.id}:${x.tier}`, ...x.drop.map(d => `${d.id}:${d.to}`)].join(' ')})${BADGE_EFFECTS[x.id] ? '' : '  no known effect'}`)] : []),
  ...(r.nextUp.length ? [' Next up', ...r.nextUp.map(n => `  ${nameOf[n.id]} ${TIERS[n.tier]}: ${Object.entries(n.needs).map(([a, v]) => `${ATTR[a].name} ${v}`).join(', ')}`)] : []),
];
const ratingText = id => BADGE_RATINGS[id] ? `, rated ${BADGE_RATINGS[id].rating}: ${BADGE_RATINGS[id].why}` : '';
const flagged = r => ({ ...r, capsMeasured: isMeasured(r.build) });

const COMMANDS = {
  optimize(args, o) {
    if (args.length) fail(`optimize takes flags only, got "${args.join(' ')}"`);
    const effort = o.effort ? num(o.effort, '--effort') : 1;
    if (!(effort > 0)) fail('--effort must be above 0');
    const live = process.stderr.isTTY && !o.json;
    const q = buildQuery(o), out = optimize(q, { effort, onProgress: f => { if (live) process.stderr.write(`\rSearching ${Math.round(f * 100)}%`); } });
    if (live) process.stderr.write('\r\x1b[K');
    if (out.reason) process.exitCode = 2;
    const lines = out.reason ? [`No build possible. ${out.reason}${q.position ? '' : ' (Searched Shooting Guard; pick another with --position.)'}`] : [
      ...out.results.flatMap((r, i) => [...show(r, `#${i + 1}`), ...(i ? [' Unlocked badges versus #1', ...changes(r.versusBest).map(c => `  ${c}`)] : []), '']),
      'Stats only count here through badges, must-haves and --prefer: node cli.js stats', 'Each code includes the equipped badges. Trade them with: node cli.js swap <code> <badge:tier>', ...caveat(out.results.map(r => r.build))];
    return [{ ...out, results: out.results.map(flagged) }, lines];
  },
  evaluate(args, o) {
    if (args.length !== 1) fail('Usage: node cli.js evaluate <code>');
    const b = load(args[0]), r = describe(b, { badges: badges(o), priorities: priorities(o), prefer: prefer(o) }) ?? fail('This build cannot equip all of those badges: a tier is not unlocked, or together they cost more than its badge points'), bad = problems(b, r);
    return [{ ...flagged(r), problems: bad }, [...show(r, 'Build', b.equipped && r.equipped === b.equipped ? 'Equipped (saved in the code)' : 'Suggested loadout (choose with --badge, --prefer or the group flags; the code above includes it)'), ' Unlocked', ...badgeLines(r.tiers), ...(bad.length ? [' Problems', ...bad.map(p => `  ${p}`)] : [' No rule problems found']), ...caveat([b])]];
  },
  compare(args, o) {
    if (args.length !== 2) fail('Usage: node cli.js compare <code> <code>');
    const builds = args.map(load), [a, b] = builds.map(x => describe(x, { priorities: priorities(o), prefer: prefer(o) }));
    const stats = ATTRS.flatMap((s, i) => a.build.values[i] === b.build.values[i] ? [] : [{ id: s.id, from: a.build.values[i], to: b.build.values[i] }]);
    const tiers = diffTiers(a.tiers, b.tiers), bad = [problems(a.build, a), problems(b.build, b)];
    const take = { gained: b.takeovers.filter(t => !a.takeovers.includes(t)), lost: a.takeovers.filter(t => !b.takeovers.includes(t)) };
    const worn = builds.every(x => x.equipped) ? diffTiers(...builds.map(x => x.equipped)) : null;
    return [{ a: { ...flagged(a), problems: bad[0] }, b: { ...flagged(b), problems: bad[1] }, stats, badges: tiers, equipped: worn, takeovers: take }, [
      `From ${bodyText(a.build)}`, `  to ${bodyText(b.build)}`, `Badge points ${a.points} -> ${b.points}   Points spent ${a.spent} of ${a.budget} -> ${b.spent} of ${b.budget}`,
      'Stats', ...stats.map(s => `  ${ATTR[s.id].name} ${s.from} -> ${s.to} (${s.to > s.from ? '+' : ''}${s.to - s.from})`), 'Unlocked badges', ...changes(tiers).map(c => `  ${c}`), ...(worn ? ['Equipped badges', ...changes(worn).map(c => `  ${c}`)] : []),
      ...(take.gained.length + take.lost.length ? ['Takeovers', ...take.gained.map(t => `  + ${nameOf[t]}`), ...take.lost.map(t => `  - ${nameOf[t]}`)] : []),
      ...bad.flatMap((list, i) => list.map(p => `Problem in the ${i ? 'second' : 'first'} build: ${p}`)), ...caveat(builds)]];
  },
  swap(args) {
    if (args.length < 2) fail('Usage: node cli.js swap <code> <badge:tier>..., e.g. swap <code> hustler:0 lurker:5');
    const b = load(args[0]), start = b.equipped ?? describe(b).equipped, equipped = [...start];
    for (const s of args.slice(1)) { const [id, tier] = s.split(':'), known = idOf(id, BADGES, 'badge'); equipped[BADGES.findIndex(x => x.id === known)] = tierOrOff(tier); }
    const next = { ...b, equipped }, { points, used, free, problems: bad, buys } = loadout(next), changed = diffTiers(start, equipped);
    if (bad.length) fail(`That loadout does not work: ${bad.join('; ')}`);
    return [{ code: encode(next), equipped, changed, points, used, free, buys }, [
      ...(b.equipped ? [] : ['This code had no badges saved, so the swap starts from the suggested loadout.']), ...changes(changed), `${used} of ${points} badge points used, ${free} left`,
      ...(buys.length ? ['They buy any one of', ...buys.map(x => `  ${nameOf[x.id]} ${TIERS[x.to]} (${x.cost})${ratingText(x.id)}`)] : []), 'Equipped', ...badgeLines(equipped), encode(next)]];
  },
  caps(args, o) {
    if (args.length < 3 || args.length > 5) fail(`Usage: node cli.js caps <height> <wingspan> <weight> [body] [anomaly] --position <position>, e.g. caps 6'5 6'7 200 Normal --position SG`);
    if (!o.position) fail(`caps needs --position, because each position has its own caps: ${Object.keys(POSITIONS).join(', ')}`);
    const position = o.position.toUpperCase(), p = POSITIONS[position] ?? fail(`Unknown position "${position}". Available: ${Object.keys(POSITIONS).join(', ')}`);
    const b = { position, height: inches(args[0]), wingspan: inches(args[1]), weight: num(args[2], 'weight'), body: oneOf(args[3] ?? 'Normal', BODIES, 'body'), anomaly: oneOf(args[4] ?? 'None', p.anomalies, 'anomaly') };
    checkBody(b);
    const c = caps(b), measured = isMeasured(b);
    return [{ body: b, measured, caps: Object.fromEntries(ATTRS.map((a, i) => [a.id, c[i]])) }, [bodyText(b), measured ? 'Read from the game' : 'Estimate: predicted by a formula, not read from the game', ...statLines(c)]];
  },
  badges(args) {
    const f = args.join(' ').toLowerCase(), hit = b => !f || b.id.includes(f) || b.name.toLowerCase().includes(f) || b.group.toLowerCase() === f || b.tiers.flat(2).some(([i]) => ATTRS[i].id === f);
    const byEffect = b => ` ${BADGE_EFFECTS[b.id] ?? ''}`.toLowerCase().includes(` ${f}`), named = BADGES.filter(hit), found = named.length ? named : BADGES.filter(byEffect);
    if (!found.length) fail(`No badge matches "${f}". Filter by badge name, a word from its effect, group (${BADGE_GROUPS.join(', ')}) or stat id (${ATTRS.map(a => a.id).join(', ')})`);
    return [found.map(b => ({ id: b.id, name: b.name, group: b.group, effect: BADGE_EFFECTS[b.id], rating: BADGE_RATINGS[b.id] ?? null, tiers: b.tiers.map((r, t) => ({ tier: t + 1, name: TIERS[t + 1], routes: r.map(x => Object.fromEntries(x.map(([i, n]) => [ATTRS[i].id, n]))) })) })),
      found.flatMap(b => [`${b.id}  (${b.name}, ${b.group})`, `  ${BADGE_EFFECTS[b.id] ?? 'No description found, so do not guess what it does'}`, ...(BADGE_RATINGS[b.id] ? [`  Players: ${BADGE_RATINGS[b.id].rating}. ${BADGE_RATINGS[b.id].why}`] : []), ...b.tiers.map((r, t) => `  ${t + 1} ${TIERS[t + 1].padEnd(9)}${routeText(r)}`)])];
  },
  takeovers(args) {
    if (args.length) fail('takeovers takes no arguments');
    return [TAKEOVERS.map(t => ({ id: t.id, name: t.name, effect: TAKEOVER_EFFECTS[t.id], positions: t.positions, routes: t.routes.map(x => Object.fromEntries(x.map(([i, n]) => [ATTRS[i].id, n]))) })),
      TAKEOVERS.flatMap(t => [`${t.id.padEnd(20)}${t.positions.join(' ').padEnd(16)}${routeText(t.routes)}`, `  ${TAKEOVER_EFFECTS[t.id]}`])];
  },
  stats(args) {
    const f = args.join(' ').toLowerCase(), exact = ATTRS.filter(a => a.id === f), found = exact.length ? exact : ATTRS.filter(a => a.group.toLowerCase() === f || a.name.toLowerCase().includes(f));
    if (!found.length) fail(`No stat matches "${f}". Filter by name, group (${groups.join(', ')}) or id (${ATTRS.map(a => a.id).join(', ')})`);
    const data = found.map(a => {
      const i = ATTRS.indexOf(a), lowest = routes => Math.min(...routes.flat().filter(([k]) => k === i).map(([, n]) => n));
      const need = (x, routes) => Number.isFinite(lowest(routes)) ? [{ id: x.id, from: lowest(routes) }] : [];
      return { id: a.id, name: a.name, group: a.group, role: STAT_ROLES[a.id], badges: BADGES.flatMap(b => need(b, b.tiers.flat())), takeovers: TAKEOVERS.flatMap(t => need(t, t.routes)),
        raises: LINKS.filter(l => l[0] === i).map(([, k, within]) => ({ id: ATTRS[k].id, within })) };
    });
    const list = l => l.map(x => `${nameOf[x.id]} from ${x.from}`).join(', ') || 'none';
    return [data, data.flatMap(s => [`${s.id}  (${s.name}, ${s.group})`, `  ${s.role}`, `  Badges     ${list(s.badges)}`, `  Takeovers  ${list(s.takeovers)}`, ...(s.raises.length ? [`  Pulls up   ${s.raises.map(r => `${ATTR[r.id].name} to within ${r.within}`).join(', ')}`] : [])])];
  },
};

try {
  const { values: o, positionals: [command, ...args], tokens } = parseArgs({ options: OPTIONS, allowPositionals: true, tokens: true });
  const flags = tokens.filter(t => t.kind === 'option').map(t => t.name), twice = flags.find((f, i) => OPTIONS[f].type === 'string' && !OPTIONS[f].multiple && flags.indexOf(f) !== i);
  if (twice) fail(`--${twice} was given more than once, but takes one value`);
  if (o.help || !command) { process.stdout.write(HELP); if (!o.help) process.exitCode = 1; } else {
    if (!Object.hasOwn(COMMANDS, command)) fail(`Unknown command "${command}". Commands: ${Object.keys(COMMANDS).join(', ')}`);
    const [data, lines] = COMMANDS[command](args, o);
    process.stdout.write(`${o.json ? JSON.stringify(data, null, 2) : lines.join('\n')}\n`);
  }
} catch (e) {
  process.stderr.write(`Error: ${e.message}\nRun "node cli.js --help" for usage.\n`);
  process.exitCode = 1;
}
