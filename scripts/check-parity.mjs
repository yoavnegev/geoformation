#!/usr/bin/env node
// Verifies the shipped (simplified) data against (a) raw full-res data and (b) the live GSI API.
// Usage: node scripts/check-parity.mjs [localN=2000] [liveN=30]
import { readFileSync } from 'node:fs';
import { buildIndex, featuresAt, distanceToEdgeM } from '../src/lookup.js';
import { decode } from '../src/compact.js';
import { ISRAEL_BBOX } from '../src/geo.js';

const localN = Number(process.argv[2] ?? 2000);
const liveN = Number(process.argv[3] ?? 30);
const LIVE = 'https://egozi.gsi.gov.il/arcgis/rest/services/Hosted/Map50000toc/FeatureServer/13/query';

const raw = buildIndex(JSON.parse(readFileSync('build/raw/geo50k.geojson', 'utf8')));
const shipped = buildIndex(decode(JSON.parse(readFileSync('data/geo50k.json', 'utf8'))));

// Seeded PRNG so runs are reproducible.
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const randomPointOnMap = () => {
  for (;;) {
    const lon = ISRAEL_BBOX.minLon + rand() * (ISRAEL_BBOX.maxLon - ISRAEL_BBOX.minLon);
    const lat = ISRAEL_BBOX.minLat + rand() * (ISRAEL_BBOX.maxLat - ISRAEL_BBOX.minLat);
    const hit = featuresAt(raw, lon, lat);
    if (hit.length) return { lon, lat, rawUnit: hit[0] };
  }
};
const unitKey = (f) => (f ? `${f.properties.code_geo50}` : 'none');

// (a) simplified vs raw
let same = 0;
const diffs = [];
for (let i = 0; i < localN; i++) {
  const { lon, lat, rawUnit } = randomPointOnMap();
  const s = featuresAt(shipped, lon, lat)[0];
  if (unitKey(s) === unitKey(rawUnit)) same++;
  else diffs.push(Math.round(distanceToEdgeM(lon, lat, rawUnit.geometry)));
}
console.info(`simplified vs raw: ${same}/${localN} identical (${((100 * same) / localN).toFixed(2)}%)`);
if (diffs.length) console.info(`  mismatches are this close to a contact in the raw data (m): max ${Math.max(...diffs)}, all: ${diffs.sort((a, b) => a - b).join(', ')}`);

// (b) shipped vs live GSI
if (liveN > 0) {
  let ok = 0;
  const bad = [];
  for (let i = 0; i < liveN; i++) {
    const { lon, lat } = randomPointOnMap();
    const q = new URLSearchParams({ geometry: `${lon},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'code_geo50,symbol', returnGeometry: 'false', f: 'json' });
    const live = await (await fetch(`${LIVE}?${q}`)).json();
    const liveCodes = new Set((live.features ?? []).map((f) => `${f.attributes.code_geo50}`));
    const s = featuresAt(shipped, lon, lat)[0];
    if (liveCodes.has(unitKey(s))) ok++;
    else bad.push({ lat: lat.toFixed(5), lon: lon.toFixed(5), ours: s?.properties.symbol, live: (live.features ?? []).map((f) => f.attributes.symbol) });
  }
  console.info(`shipped vs live GSI API: ${ok}/${liveN} identical`);
  if (bad.length) console.info('  mismatches:', bad);
}
