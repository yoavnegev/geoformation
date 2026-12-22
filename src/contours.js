// Contour lines from the offline elevation grid (dem.js), per map tile, by marching squares. Pure, no DOM.
// The grid is ~65 m, so lines are smooth and general: right for reading the terrain, not for a 10 m survey.
import { NODATA } from './dem.js';

/**
 * Elevation samples for tile z/x/y on a (n+1)x(n+1) lattice, `step` tile pixels apart, bilinear from the grid.
 * NaN where the grid has no data. Grid and tiles share Web Mercator pixel space (see hillshade.js).
 */
export function sampleTile(dem, z, x, y, step, size = 256) {
  const n = Math.ceil(size / step);
  const out = new Float32Array((n + 1) * (n + 1));
  const k = 2 ** (dem.z - z) * (256 / size);
  for (let j = 0; j <= n; j++) {
    const fy = (y * size + j * step) * k - dem.y0 - 0.5;
    for (let i = 0; i <= n; i++) {
      const fx = (x * size + i * step) * k - dem.x0 - 0.5;
      let v = NaN;
      if (fx >= 0 && fy >= 0 && fx <= dem.w - 1 && fy <= dem.h - 1) {
        const c = Math.min(Math.floor(fx), dem.w - 2), r = Math.min(Math.floor(fy), dem.h - 2), dx = fx - c, dy = fy - r;
        const o = r * dem.w + c, g = dem.grid;
        const a = g[o], b = g[o + 1], cc = g[o + dem.w], d = g[o + dem.w + 1];
        if (a !== NODATA && b !== NODATA && cc !== NODATA && d !== NODATA) v = (a * (1 - dx) + b * dx) * (1 - dy) + (cc * (1 - dx) + d * dx) * dy;
      }
      out[j * (n + 1) + i] = v;
    }
  }
  return { n, step, v: out };
}

/**
 * Contour segments in tile pixels: [{ level, segs: [x1, y1, x2, y2, ...] }] for every multiple of `interval`
 * crossed in the tile. Cells touching missing data are skipped.
 */
export function contourTile(dem, z, x, y, { interval = 20, step = 4, size = 256 } = {}) {
  const { n, v } = sampleTile(dem, z, x, y, step, size);
  const w = n + 1;
  // One pass over the cells: each cell adds a segment for every level that crosses it.
  const byLevel = new Map();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = v[j * w + i], b = v[j * w + i + 1], c = v[(j + 1) * w + i + 1], d = v[(j + 1) * w + i];
      if (a !== a || b !== b || c !== c || d !== d) continue;
      const cmin = Math.min(a, b, c, d), cmax = Math.max(a, b, c, d);
      const x0 = i * step, y0 = j * step;
      for (let level = Math.ceil(cmin / interval) * interval; level <= cmax; level += interval) {
        // Corners a b / d c (clockwise from top-left); a corner counts as above when >= level.
        const idx = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        let segs = byLevel.get(level);
        if (!segs) byLevel.set(level, (segs = []));
        const t = (p, q) => (level - p) / (q - p);
        const top = () => [x0 + t(a, b) * step, y0];
        const right = () => [x0 + step, y0 + t(b, c) * step];
        const bottom = () => [x0 + t(d, c) * step, y0 + step];
        const left = () => [x0, y0 + t(a, d) * step];
        const add = (p, q) => segs.push(p[0], p[1], q[0], q[1]);
        switch (idx) {
          case 1: case 14: add(left(), bottom()); break;
          case 2: case 13: add(bottom(), right()); break;
          case 3: case 12: add(left(), right()); break;
          case 4: case 11: add(top(), right()); break;
          case 6: case 9: add(top(), bottom()); break;
          case 7: case 8: add(left(), top()); break;
          case 5: case 10: {
            // Saddle: the cell centre decides which corners connect.
            const above = (a + b + c + d) / 4 >= level;
            if ((idx === 5) === above) { add(left(), top()); add(bottom(), right()); }
            else { add(top(), right()); add(left(), bottom()); }
            break;
          }
        }
      }
    }
  }
  return [...byLevel].sort((p, q) => p[0] - q[0]).map(([level, segs]) => ({ level, segs }));
}

/** Sampling step in tile pixels: about half a grid cell, between 2 and 8 px. */
export function stepFor(dem, z, size = 256) {
  const cellPx = 2 ** (z - dem.z) * (size / 256);
  return Math.max(2, Math.min(8, Math.round(cellPx / 2)));
}
