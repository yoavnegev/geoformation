#!/usr/bin/env node
// Merges build/guide-out/*.json batches into data/formations.json + data/symbol-map.json.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const IN = join(ROOT, 'build', 'guide-out');
const RANK = { high: 3, medium: 2, low: 1 };
// Batch that owns a key when two batches wrote it (the stratigraphic group it belongs to).
const OWNER = { moza: 'D_judea_uppercret.json', gerofit: 'D_judea_uppercret.json', landslide: 'A_quaternary_surficial_misc.json' };

// 1:50k polygons whose code is missing from GSI's legend renderer (one polygon each, Ma'ale Efrayim / Atlit sheets).
const EXTRA_50K = { 601: ['loess'], 615: ['ein-el-assad', 'kefira'], 620: ['givat-yearim', 'kefira'], 640: ['amminadav', 'kefar-shaul'] };

const formations = {};
const owner = {};
const symbolMap = { geo50k: {}, geo200k: {} };
const conflicts = [];

for (const file of (await readdir(IN)).filter((f) => f.endsWith('.json')).sort()) {
  const batch = JSON.parse(await readFile(join(IN, file), 'utf8'));
  for (const [key, entry] of Object.entries(batch.formations)) {
    const prev = formations[key];
    // Duplicate key across batches: the OWNER batch wins, else the higher-confidence entry.
    const keepPrev = OWNER[key] ? OWNER[key] !== file : (RANK[prev?.confidence] ?? 0) >= (RANK[entry.confidence] ?? 0);
    if (prev && keepPrev) {
      conflicts.push(`${key}: kept ${owner[key]}, dropped ${file}`);
      continue;
    }
    if (prev) conflicts.push(`${key}: kept ${file}, dropped ${owner[key]}`);
    formations[key] = { ...entry, verified: false };
    owner[key] = file;
  }
  for (const [layer, src] of [['geo50k', batch.map50k], ['geo200k', batch.map200k]]) {
    for (const [code, keys] of Object.entries(src ?? {})) {
      if (symbolMap[layer][code]) conflicts.push(`${layer} ${code}: mapped in two batches, kept first`);
      else symbolMap[layer][code] = keys;
    }
  }
}

for (const [code, keys] of Object.entries(EXTRA_50K)) symbolMap.geo50k[code] ??= keys;

const referenced = new Set(Object.values(symbolMap.geo50k).concat(Object.values(symbolMap.geo200k)).flat());
const dangling = [...referenced].filter((k) => !formations[k]).sort();

await writeFile(join(ROOT, 'data', 'formations.json'), JSON.stringify(formations, null, 1));
await writeFile(join(ROOT, 'data', 'symbol-map.json'), JSON.stringify(symbolMap, null, 1));
console.info(`formations: ${Object.keys(formations).length}, 50k codes: ${Object.keys(symbolMap.geo50k).length}, 200k codes: ${Object.keys(symbolMap.geo200k).length}`);
if (conflicts.length) console.warn(`conflicts (${conflicts.length}):\n  ${conflicts.join('\n  ')}`);
if (dangling.length) console.warn(`referenced but undefined keys (${dangling.length}): ${dangling.join(', ')}`);
