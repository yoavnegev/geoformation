#!/usr/bin/env node
// Builds data/dem.bin: an Int16 elevation grid (metres) over Israel, in Web Mercator pixel space at zoom Z.
// Source: AWS Terrain Tiles (terrarium PNG, open data; SRTM/other DEMs). No dependencies.
// Usage: node scripts/fetch-dem.mjs [zoom=11]   (z11 ≈ 65 m/px, 4.4 MB; z12 ≈ 33 m/px is ~13 MB)
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { inflateSync, gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ISRAEL_BBOX } from '../src/geo.js';
import { lonLatToPixel, encodeDem, NODATA } from '../src/dem.js';
import { decode } from '../src/compact.js';
import { pointInGeometry, buildIndex } from '../src/lookup.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const Z = Number(process.argv[2] ?? 11);
const CACHE = join(ROOT, 'build', 'raw', `terrarium-${Z}`);
const URL_ = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

/** Minimal PNG decoder: 8-bit RGB/RGBA, non-interlaced (what terrarium tiles use). */
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8, width, height, colorType, bitDepth, interlace;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`unsupported PNG: depth ${bitDepth} colour ${colorType} interlace ${interlace}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= bpp ? prev[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      row[i] = v & 0xff;
    }
  }
  return { width, height, bpp, pixels: out };
}

async function getTile(x, y) {
  const file = join(CACHE, `${x}_${y}.png`);
  if (existsSync(file)) return readFile(file);
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(URL_(Z, x, y), { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await writeFile(file, buf);
      return buf;
    } catch (err) {
      if (i >= 4) throw new Error(`tile ${Z}/${x}/${y}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await mkdir(CACHE, { recursive: true });
  const [px0, py0] = lonLatToPixel(ISRAEL_BBOX.minLon, ISRAEL_BBOX.maxLat, Z).map(Math.floor);
  const [px1, py1] = lonLatToPixel(ISRAEL_BBOX.maxLon, ISRAEL_BBOX.minLat, Z).map(Math.ceil);
  const w = px1 - px0, h = py1 - py0;
  const grid = new Int16Array(w * h);
  const tx0 = Math.floor(px0 / 256), tx1 = Math.floor((px1 - 1) / 256);
  const ty0 = Math.floor(py0 / 256), ty1 = Math.floor((py1 - 1) / 256);
  const total = (tx1 - tx0 + 1) * (ty1 - ty0 + 1);
  console.info(`zoom ${Z}: grid ${w}x${h} px (~${(40075016 * Math.cos((31.5 * Math.PI) / 180) / (256 * 2 ** Z)).toFixed(0)} m/px), ${total} tiles`);
  let done = 0;
  for (let ty = ty0; ty <= ty1; ty++) {
    const row = await Promise.all(Array.from({ length: tx1 - tx0 + 1 }, (_, i) => getTile(tx0 + i, ty)));
    row.forEach((buf, i) => {
      const tx = tx0 + i;
      const { pixels, bpp, width } = decodePng(buf);
      for (let y = 0; y < 256; y++) {
        const gy = ty * 256 + y - py0;
        if (gy < 0 || gy >= h) continue;
        for (let x = 0; x < 256; x++) {
          const gx = tx * 256 + x - px0;
          if (gx < 0 || gx >= w) continue;
          const o = (y * width + x) * bpp;
          // Terrarium: metres = R*256 + G + B/256 - 32768
          grid[gy * w + gx] = Math.round(pixels[o] * 256 + pixels[o + 1] + pixels[o + 2] / 256 - 32768);
        }
      }
    });
    done += row.length;
    console.info(`  ${done}/${total} tiles`);
  }
  // Mask to the union of GSI 1:50k sheet outlines (+1 cell margin via neighbour check below).
  const sheets = decode(JSON.parse(await readFile(join(ROOT, 'data', 'sheets.json'), 'utf8'))).features;
  const sheetIdx = buildIndex({ features: sheets });
  const n = 256 * 2 ** Z;
  let kept = 0;
  const inside = new Uint8Array(w * h);
  for (let gy = 0; gy < h; gy++) {
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (py0 + gy + 0.5)) / n))) * 180) / Math.PI;
    const rowSheets = sheetIdx.filter(({ bbox }) => lat >= bbox[1] && lat <= bbox[3]).map(({ feature }) => feature);
    for (let gx = 0; gx < w; gx++) {
      const lon = ((px0 + gx + 0.5) / n) * 360 - 180;
      if (rowSheets.some((f) => pointInGeometry(lon, lat, f.geometry))) inside[gy * w + gx] = 1;
    }
  }
  for (let gy = 0; gy < h; gy++) {
    for (let gx = 0; gx < w; gx++) {
      // keep a 1-cell margin so bilinear sampling works right up to a sheet edge
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) {
        const yy = gy + dy, xx = gx + dx;
        near = yy >= 0 && yy < h && xx >= 0 && xx < w && inside[yy * w + xx] === 1;
      }
      if (near) kept++;
      else grid[gy * w + gx] = NODATA;
    }
  }
  console.info(`  masked to GSI sheets: kept ${kept}/${w * h} cells (${Math.round((100 * kept) / (w * h))}%)`);
  const bin = encodeDem({ z: Z, x0: px0, y0: py0, w, h, grid });
  // Pre-gzipped: GitHub Pages doesn't reliably compress binary types; the app inflates with DecompressionStream.
  const gz = gzipSync(bin, { level: 9 });
  await writeFile(join(ROOT, 'data', 'dem.bin.gz'), gz);
  console.info(`wrote data/dem.bin.gz: ${(gz.length / 1e6).toFixed(1)} MB (${(bin.length / 1e6).toFixed(1)} MB inflated)`);
}
