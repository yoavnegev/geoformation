// Offline elevation grid: Int16 metres in Web Mercator pixel space at one zoom. Pure, no DOM.
// File layout (little-endian): "DEM1" | u8 z | u8 pad[3] | i32 x0 | i32 y0 | i32 w | i32 h | int16 residuals[w*h]
// Residuals from a 2-D predictor (left + up - upleft) gzip ~8x better than raw heights.
// Int16 overflow wraps identically when encoding and decoding, so the round trip is exact.

const MAGIC = 0x314d4544; // "DEM1"
export const NODATA = -32768; // outside the GSI sheets: no geology there either
const HEADER = 24;

export function lonLatToPixel(lon, lat, z) {
  const n = 256 * 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  return [x, y];
}

function predict(g, i, w) {
  const c = i % w, r = (i - c) / w;
  if (r && c) return g[i - 1] + g[i - w] - g[i - w - 1];
  if (c) return g[i - 1];
  if (r) return g[i - w];
  return 0;
}

export function encodeDem({ z, x0, y0, w, h, grid }) {
  const buf = new ArrayBuffer(HEADER + w * h * 2);
  const dv = new DataView(buf);
  dv.setUint32(0, MAGIC, true);
  dv.setUint8(4, z);
  dv.setInt32(8, x0, true);
  dv.setInt32(12, y0, true);
  dv.setInt32(16, w, true);
  dv.setInt32(20, h, true);
  const out = new Int16Array(buf, HEADER);
  for (let i = 0; i < w * h; i++) out[i] = grid[i] - predict(grid, i, w);
  return new Uint8Array(buf);
}

/** Parses dem.bin (ArrayBuffer or Uint8Array) into { z, x0, y0, w, h, grid: Int16Array }. */
export function decodeDem(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const copy = bytes.slice(); // aligned copy for Int16Array view
  const dv = new DataView(copy.buffer);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('Not a DEM1 file');
  const z = dv.getUint8(4), x0 = dv.getInt32(8, true), y0 = dv.getInt32(12, true), w = dv.getInt32(16, true), h = dv.getInt32(20, true);
  const grid = new Int16Array(copy.buffer, HEADER, w * h);
  for (let i = 0; i < w * h; i++) grid[i] += predict(grid, i, w);
  return { z, x0, y0, w, h, grid };
}

/** Bilinear elevation in metres at lon/lat, or null outside the grid. */
export function elevationAt(dem, lat, lon) {
  const [px, py] = lonLatToPixel(lon, lat, dem.z);
  // Pixel centres sit at +0.5.
  const fx = px - dem.x0 - 0.5, fy = py - dem.y0 - 0.5;
  if (fx < 0 || fy < 0 || fx > dem.w - 1 || fy > dem.h - 1) return null;
  const x = Math.min(Math.floor(fx), dem.w - 2), y = Math.min(Math.floor(fy), dem.h - 2);
  const dx = fx - x, dy = fy - y;
  const g = (cx, cy) => dem.grid[cy * dem.w + cx];
  if (g(x, y) === NODATA || g(x + 1, y) === NODATA || g(x, y + 1) === NODATA || g(x + 1, y + 1) === NODATA) return null;
  const top = g(x, y) * (1 - dx) + g(x + 1, y) * dx;
  const bottom = g(x, y + 1) * (1 - dx) + g(x + 1, y + 1) * dx;
  return Math.round(top * (1 - dy) + bottom * dy);
}

/** Ground resolution of the grid in metres per pixel at a latitude. */
export function demResolutionM(dem, lat) {
  return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** dem.z);
}
