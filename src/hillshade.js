// Hillshade from the offline elevation grid (dem.js): no network, no tiles to download. Pure, no DOM.
// Shading is computed once per grid cell (Horn's method, light from the north-west at 45°), then map tiles
// sample it bilinearly. Flat ground is white and shadows darken, so the layer is drawn with multiply blending.
import { NODATA } from './dem.js';

const AZIMUTH = 315, ALTITUDE = 45;
export const NO_SHADE = 0; // shade value for cells without elevation; real shades are 1..255

/** Uint8Array(w*h): 255 = flat or lit, darker = in shadow, NO_SHADE = no data. zFactor exaggerates relief. */
export function shadeGrid(dem, zFactor = 1.5) {
  const { w, h, grid, z, y0 } = dem;
  const out = new Uint8Array(w * h);
  const zen = ((90 - ALTITUDE) * Math.PI) / 180, az = ((360 - AZIMUTH + 90) * Math.PI) / 180;
  const flat = Math.cos(zen);
  const world = 256 * 2 ** z;
  const sinZen = Math.sin(zen);
  for (let r = 0; r < h; r++) {
    // Cell size in metres shrinks with latitude in Web Mercator.
    const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y0 + r + 0.5)) / world)));
    const k = zFactor / (8 * ((40075016.686 * Math.cos(lat)) / world));
    const up = (r > 0 ? r - 1 : 0) * w, row = r * w, down = (r < h - 1 ? r + 1 : r) * w;
    for (let c = 0; c < w; c++) {
      const i = row + c, z0 = grid[i];
      if (z0 === NODATA) continue;
      const l = c > 0 ? c - 1 : 0, rt = c < w - 1 ? c + 1 : c;
      // A missing neighbour (edge of the data) counts as level with this cell.
      let a = grid[up + l], b = grid[up + c], cc = grid[up + rt], d = grid[row + l], f = grid[row + rt], g = grid[down + l], hh = grid[down + c], q = grid[down + rt];
      if (a === NODATA) a = z0; if (b === NODATA) b = z0; if (cc === NODATA) cc = z0; if (d === NODATA) d = z0;
      if (f === NODATA) f = z0; if (g === NODATA) g = z0; if (hh === NODATA) hh = z0; if (q === NODATA) q = z0;
      const dx = ((cc + 2 * f + q) - (a + 2 * d + g)) * k;
      const dy = ((g + 2 * hh + q) - (a + 2 * b + cc)) * k;
      const s2 = dx * dx + dy * dy;
      if (s2 === 0) { out[i] = 255; continue; }
      // cos(slope) = 1/sqrt(1+s2), sin(slope) = sqrt(s2)/sqrt(1+s2); cos(az - aspect) from the gradient direction.
      const n = Math.sqrt(1 + s2), m = Math.sqrt(s2);
      const cosAsp = -dx / m, sinAsp = dy / m;
      const lit = (flat + sinZen * m * (Math.cos(az) * cosAsp + Math.sin(az) * sinAsp)) / n;
      out[i] = lit <= 0 ? 1 : Math.min(255, Math.round((255 * lit) / flat)) || 1;
    }
  }
  return out;
}

/**
 * RGBA pixels (size*size*4) for map tile z/x/y: black shadows, transparent on flat ground and where there is no data.
 * Grid and tiles share Web Mercator pixel space, so a tile pixel maps to grid cells by a power of two.
 */
// Drawn as black with varying opacity: the same result as multiplying the map by the shade at 55%, but without CSS
// blending, which Safari ignores here (the shade then hides the map under it).
const STRENGTH = 0.55;
export function renderTile(shade, dem, z, x, y, size = 256) {
  const px = new Uint8ClampedArray(size * size * 4); // all zero: black, fully transparent
  const k = 2 ** (dem.z - z) * (256 / size); // grid cells per tile pixel
  for (let j = 0; j < size; j++) {
    const fy = (y * size + j + 0.5) * k - dem.y0 - 0.5;
    if (fy < 0 || fy > dem.h - 1) continue;
    const r = Math.min(Math.floor(fy), dem.h - 2), dy = fy - r;
    for (let i = 0; i < size; i++) {
      const fx = (x * size + i + 0.5) * k - dem.x0 - 0.5;
      if (fx < 0 || fx > dem.w - 1) continue;
      const c = Math.min(Math.floor(fx), dem.w - 2), dx = fx - c;
      const o = r * dem.w + c;
      const s00 = shade[o], s10 = shade[o + 1], s01 = shade[o + dem.w], s11 = shade[o + dem.w + 1];
      if (!s00 || !s10 || !s01 || !s11) continue;
      const v = (s00 * (1 - dx) + s10 * dx) * (1 - dy) + (s01 * (1 - dx) + s11 * dx) * dy;
      const p = (j * size + i) * 4;
      px[p + 3] = (255 - v) * STRENGTH;
    }
  }
  return px;
}
