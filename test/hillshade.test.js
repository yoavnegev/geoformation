import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadeGrid, renderTile } from '../src/hillshade.js';
import { NODATA } from '../src/dem.js';

// A small grid at zoom 11 near Israel (y0 ~ 31.5°N); fill(c, r) gives the height.
const grid = (fill, w = 9, h = 9) => {
  const g = new Int16Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) g[r * w + c] = fill(c, r);
  return { z: 11, x0: 311951 + 1000, y0: 213400, w, h, grid: g };
};
const mid = (dem, s) => s[4 * dem.w + 4];

test('flat ground is white (255), so multiply blending leaves the base map unchanged', () => {
  const dem = grid(() => 500);
  assert.equal(mid(dem, shadeGrid(dem)), 255);
});

test('light from the north-west: a slope facing north-west is lit, one facing south-east is in shadow', () => {
  const towardsNW = grid((c, r) => (c + r) * 40); // rises to the south-east, so it faces north-west
  const towardsSE = grid((c, r) => -(c + r) * 40);
  assert.equal(mid(towardsNW, shadeGrid(towardsNW)), 255);
  assert.ok(mid(towardsSE, shadeGrid(towardsSE)) < 120, `SE ${mid(towardsSE, shadeGrid(towardsSE))}`);
});

test('steeper means darker on the shadow side; no data stays empty and does not darken its neighbours', () => {
  const gentle = grid((c) => -c * 10), steep = grid((c) => -c * 60);
  assert.ok(mid(steep, shadeGrid(steep)) < mid(gentle, shadeGrid(gentle)));
  const holes = grid((c) => (c === 5 ? NODATA : 300));
  const s = shadeGrid(holes);
  assert.equal(s[4 * holes.w + 5], 0);
  assert.equal(s[4 * holes.w + 4], 255, 'a level cell next to a hole stays level');
});

test('a tile at the grid zoom maps one pixel to one cell; outside the grid it is transparent', () => {
  const dem = grid((c, r) => -(c + r) * 10, 300, 300);
  dem.x0 = 256 * 1000; dem.y0 = 256 * 800; // aligned to tile 1000/800 at zoom 11
  const s = shadeGrid(dem);
  const px = renderTile(s, dem, 11, 1000, 800);
  const pixel = [...px.subarray((100 * 256 + 100) * 4, (100 * 256 + 100) * 4 + 4)];
  const shade = s[100 * dem.w + 100];
  assert.ok(shade > 1 && shade < 250, `a real slope, got ${shade}`);
  assert.deepEqual(pixel.slice(0, 3), [0, 0, 0], 'black: only the opacity carries the shade');
  assert.ok(Math.abs(pixel[3] - (255 - shade) * 0.55) <= 1);
  const outside = renderTile(s, dem, 11, 990, 800);
  assert.ok(outside.every((v) => v === 0));
  const zoomedOut = renderTile(s, dem, 10, 500, 400); // grid covers the top-left quarter-ish of this tile
  assert.ok(zoomedOut[(10 * 256 + 10) * 4 + 3] > 0);
  assert.equal(zoomedOut[(250 * 256 + 250) * 4 + 3], 0);
});
