import { canHave, playFits, starFits, starred, swapsFor } from '../engine/plays.js';

let current = 0;
const breathe = () => new Promise(done => setTimeout(done)); // Lets a newer request in between checks.

// Adds the unchecked taps back one by one and returns those that did not fit.
function bounced(wish, taps) {
  const out = [], fresh = kind => taps.filter(t => t.kind === kind).map(t => t.id);
  let now = { ...wish, does: wish.does.filter(id => !fresh('play').includes(id)), star: taps.find(t => t.kind === 'star')?.was ?? wish.star };
  now.star = now.star.filter(id => now.does.includes(id));
  for (const { kind, id } of taps) {
    if (kind === 'play' ? !playFits(now, id) : !now.does.includes(id) || !starFits(now, id)) out.push({ kind, id });
    else now = kind === 'play' ? { ...now, does: [...now.does, id] } : starred(now, id);
  }
  return { out, does: now.does, star: now.star };
}

onmessage = async ({ data: { job, wish, taps = [], plays = [], stars = [], swap } }) => {
  if (swap) {
    const { kind, id } = swap;
    if (kind === 'play') return postMessage({ swap, fits: playFits(wish, id), options: swapsFor(wish, id, canHave) });
    return postMessage({ swap, fits: starFits(wish, id), alone: starFits({ ...wish, star: [] }, id) });
  }
  current = job;
  if (taps.length) postMessage({ job, bounced: bounced(wish, taps) });
  for (const [kind, ids, fits] of [['play', plays, playFits], ['star', stars, starFits]]) for (const id of ids) {
    await breathe();
    if (job !== current) return;
    postMessage({ job, kind, id, ok: fits(wish, id) });
  }
};
