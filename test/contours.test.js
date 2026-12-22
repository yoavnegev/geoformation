import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contourTile, sampleTile, stepFor } from '../src/contours.js';
import { NODATA } from '../src/dem.js';

// A grid at zoom 11 aligned with tile 1000/800, fill(c, r) in metres.
const grid = (fill, w = 300, h = 300) => {
  const g = new Int16Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) g[r * w + c] = fill(c, r);
  return { z: 11, x0: 256 * 1000, y0: 256 * 800, w, h, grid: g };
};

test('samples follow the grid: a tile at the grid zoom reads cell values', () => {
  const dem = grid((c) => c * 10);
  const s = sampleTile(dem, 11, 1000, 800, 4);
  assert.equal(s.n, 64);
  // tile pixel 40 sits at grid x 39.5 (pixel centres at +0.5): halfway between cells 39 and 40
  assert.equal(s.v[65 + 10], 395); // row 1: row 0 lies half a cell above the grid edge, so it has no data
});

test('an east-rising slope gives straight north-south lines at every 20 m, at the right place', () => {
  const dem = grid((c) => c * 10); // 10 m per cell = 10 m per tile pixel at zoom 11
  const lines = contourTile(dem, 11, 1000, 800, { interval: 20, step: 4 });
  const levels = lines.map((l) => l.level);
  assert.equal(levels[0] % 20, 0);
  assert.deepEqual(levels.slice(0, 3).map((l) => l - levels[0]), [0, 20, 40]);
  const l200 = lines.find((l) => l.level === 200);
  // 200 m is at grid x 20, i.e. tile pixel 20.5
  for (let i = 0; i < l200.segs.length; i += 2) assert.ok(Math.abs(l200.segs[i] - 20.5) < 1e-3, `x ${l200.segs[i]}`);
});

test('a cone gives closed rings: every segment end is shared by another segment', () => {
  const dem = grid((c, r) => Math.round(1000 - Math.hypot(c - 128, r - 128) * 8));
  const ring = contourTile(dem, 11, 1000, 800, { interval: 20, step: 4 }).find((l) => l.level === 600);
  const key = (x, y) => `${x.toFixed(3)},${y.toFixed(3)}`;
  const count = new Map();
  for (let i = 0; i < ring.segs.length; i += 2) count.set(key(ring.segs[i], ring.segs[i + 1]), (count.get(key(ring.segs[i], ring.segs[i + 1])) ?? 0) + 1);
  assert.ok([...count.values()].every((n) => n === 2), 'no loose ends');
});

test('missing data and flat ground give no lines', () => {
  assert.deepEqual(contourTile(grid(() => NODATA), 11, 1000, 800), []);
  assert.deepEqual(contourTile(grid(() => 513), 11, 1000, 800), []);
});

test('sampling step is about half a grid cell, 2 to 8 px', () => {
  const dem = grid(() => 0);
  assert.deepEqual([12, 13, 14, 15, 18].map((z) => stepFor(dem, z)), [2, 2, 4, 8, 8]);
});
