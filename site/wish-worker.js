import { anomalySets, candidates } from '../engine/plays.js';

// Bodies without an anomaly come first: they are most of the answers, and the others take longer.
onmessage = ({ data: { wish, effort } }) => {
  const sets = anomalySets(wish);
  try { sets.forEach((anomalies, i) => postMessage({ outs: candidates({ ...wish, anomalies }, { effort }), done: i === sets.length - 1 })); }
  catch (err) { postMessage({ error: err.message, done: true }); }
};
