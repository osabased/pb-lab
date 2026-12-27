import { optimize } from '../engine/optimize.js';

onmessage = async ({ data }) => {
  try {
    postMessage({ out: await optimize(data, { onProgress: progress => postMessage({ progress }) }) });
  } catch (err) {
    postMessage({ error: err.message });
  }
};
