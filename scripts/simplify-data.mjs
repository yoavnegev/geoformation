#!/usr/bin/env node
// Simplifies raw GSI GeoJSON (build/raw/) into shippable data/ files.
// Douglas-Peucker per ring in metres. 1:50k maps are ~25 m accurate, so 5 m tolerance loses nothing real.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { encode } from '../src/compact.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOLERANCE_M = { geo50k: 5, sheets: 10, geo200k: 10, groups: 25, litho: 25, hydro: 25, faults50k: 5, faults200k: 10, activeFaults: 5, dips: 0 };
const DECIMALS = 5; // ~1.1 m

const M_LAT = 111_320;

function simplifyRing(ring, tolM, minPts = 4) {
  if (ring.length <= minPts) return ring;
  const kx = M_LAT * Math.cos((ring[0][1] * Math.PI) / 180);
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = ring[a][0] * kx, ay = ring[a][1] * M_LAT;
    const bx = ring[b][0] * kx, by = ring[b][1] * M_LAT;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let maxD = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const px = ring[i][0] * kx - ax, py = ring[i][1] * M_LAT - ay;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tolM) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  const out = ring.filter((_, i) => keep[i]);
  // A closed ring needs >= 4 points (a line >= 2); keep the original if simplification collapses it.
  return out.length >= minPts ? out : ring;
}

const round = (p) => [+p[0].toFixed(DECIMALS), +p[1].toFixed(DECIMALS)];
// Drop consecutive duplicates created by rounding.
const dedupe = (r) => r.filter((p, i) => i === 0 || p[0] !== r[i - 1][0] || p[1] !== r[i - 1][1]);

export function simplifyGeometry(g, tolM) {
  const ring = (r) => dedupe(simplifyRing(r, tolM).map(round));
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates.map(ring) };
  if (g.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: g.coordinates.map((p) => p.map(ring)) };
  const line = (l) => dedupe(simplifyRing(l, tolM, 2).map(round));
  if (g.type === 'LineString') return { type: 'LineString', coordinates: line(g.coordinates) };
  if (g.type === 'MultiLineString') return { type: 'MultiLineString', coordinates: g.coordinates.map(line) };
  if (g.type === 'Point') return { type: 'Point', coordinates: round(g.coordinates) };
  return g;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [id, tol] of Object.entries(TOLERANCE_M)) {
    const src = join(ROOT, 'build', 'raw', `${id}.geojson`);
    const fc = JSON.parse(await readFile(src, 'utf8'));
    let before = 0, after = 0;
    for (const f of fc.features) {
      const count = (g) => JSON.stringify(g.coordinates).split('],[').length;
      before += count(f.geometry);
      f.geometry = simplifyGeometry(f.geometry, tol);
      after += count(f.geometry);
    }
    const json = JSON.stringify(encode(fc));
    await writeFile(join(ROOT, 'data', `${id}.json`), json);
    console.info(`${id}: tolerance ${tol} m, vertices ${before} -> ${after} (${Math.round((100 * after) / before)}%), ${(json.length / 1e6).toFixed(1)} MB, ${(gzipSync(json).length / 1e6).toFixed(1)} MB gzip`);
  }
}
