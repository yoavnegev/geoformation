import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeDem, decodeDem, elevationAt, lonLatToPixel, NODATA } from '../src/dem.js';

function demAround(lat, lon, z, fill) {
  const [px, py] = lonLatToPixel(lon, lat, z);
  const x0 = Math.floor(px) - 2, y0 = Math.floor(py) - 2, w = 5, h = 5;
  const grid = new Int16Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) grid[r * w + c] = fill(c, r);
  return { z, x0, y0, w, h, grid };
}

test('encode/decode round-trips, including NODATA next to high values (int16 delta wrap)', () => {
  const dem = demAround(31.5, 35, 12, (c, r) => (c === 2 ? NODATA : c === 3 ? 2814 : -430 + r));
  const back = decodeDem(encodeDem(dem));
  assert.deepEqual([back.z, back.x0, back.y0, back.w, back.h], [dem.z, dem.x0, dem.y0, dem.w, dem.h]);
  assert.deepEqual([...back.grid], [...dem.grid]);
});

test('bilinear sample: flat grid returns the value; slope interpolates', () => {
  const flat = demAround(31.5, 35, 12, () => 800);
  assert.equal(elevationAt(flat, 31.5, 35), 800);
  const slope = demAround(31.5, 35, 12, (c) => c * 100); // 100 m per pixel eastward
  const v = elevationAt(slope, 31.5, 35);
  assert.ok(v > 0 && v < 400, `got ${v}`);
});

test('null outside the grid or touching NODATA', () => {
  const dem = demAround(31.5, 35, 12, () => NODATA);
  assert.equal(elevationAt(dem, 31.5, 35), null);
  const ok = demAround(31.5, 35, 12, () => 5);
  assert.equal(elevationAt(ok, 40, 40), null);
});

test('rejects non-DEM bytes', () => {
  assert.throws(() => decodeDem(new Uint8Array(32)));
});
