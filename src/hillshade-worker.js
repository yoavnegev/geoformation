// Computes the hillshade grid off the main thread (about a second on a phone).
import { shadeGrid } from './hillshade.js';

self.onmessage = (e) => {
  const t0 = performance.now();
  const shade = shadeGrid(e.data);
  self.postMessage({ shade, ms: Math.round(performance.now() - t0) }, [shade.buffer]);
};
