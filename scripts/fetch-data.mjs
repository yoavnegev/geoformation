#!/usr/bin/env node
// Downloads GSI geology layers into data/ for offline use. Run: node scripts/fetch-data.mjs
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://egozi.gsi.gov.il/arcgis/rest/services/Hosted';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const RAW = join(dirname(fileURLToPath(import.meta.url)), '..', 'build', 'raw');
const PAGE = 200; // small pages: big 1:50k polygons made 1000-row pages time out

const LAYERS = [
  {
    id: 'geo50k', path: 'Map50000toc/FeatureServer/13', minCount: 1700, styleField: 'code_geo50',
    fields: ['code_geo50', 'symbol', 'name_eng', 'name_heb', 'mapcode', 'mapname_en', 'mapname_he', 'ordercode'],
  },
  {
    id: 'sheets', path: 'Map50000toc/FeatureServer/12', minCount: 80,
    fields: ['mapcode', 'mapname_en', 'mapname_he', 'publicatio', 'referencee', 'referenceh', 'legend', 'mapdown'],
  },
  {
    id: 'geo200k', path: 'Israel_200000_2014_geology/FeatureServer/5', minCount: 8400, styleField: 'code',
    fields: ['code', 'symbol', 'name_eng', 'name_heb'],
  },
  { id: 'groups', path: 'Israel_200000_2014_Derivatives/FeatureServer/1', minCount: 1, styleField: 'code_gr200', fields: ['code_gr200'] },
  { id: 'litho', path: 'Israel_200000_2014_Derivatives/FeatureServer/3', minCount: 1, styleField: 'code_litho', fields: ['code_litho'] },
  { id: 'hydro', path: 'Israel_200000_2014_Derivatives/FeatureServer/5', minCount: 1, styleField: 'code_hydro', fields: ['code_hydro'] },
  // Faults and dips: Map50000toc only holds placeholders for these; Map50000lbl_1026 is the same edition (1,820 polygons) with the full sets.
  { id: 'faults50k', path: 'Map50000lbl_1026/FeatureServer/5', minCount: 11000, styleField: 'fault', fields: ['fault'] },
  { id: 'dips', path: 'Map50000lbl_1026/FeatureServer/4', minCount: 5000, styleField: 'diptype', fields: ['diptype', 'azimuth', 'dip'] },
  { id: 'faults200k', path: 'Israel_200000_2014_geology/FeatureServer/0', minCount: 3400, fields: ['code', 'name_eng'] },
  { id: 'activeFaults', path: 'Active_Faults/FeatureServer/0', minCount: 130, styleField: 'activity', fields: ['fault_name', 'activity', 'source'] },
];
// Optional: node scripts/fetch-data.mjs faults50k dips  -> refresh only those layers (styles/meta are merged).
const ONLY = process.argv.slice(2);

async function getJson(url, tries = 4, body = null) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { method: body ? 'POST' : 'GET', body, signal: AbortSignal.timeout(180_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      // ArcGIS reports errors inside a 200 response.
      if (json.error) throw new Error(`ArcGIS error ${json.error.code}: ${json.error.message}`);
      return json;
    } catch (err) {
      if (i >= tries) throw err;
      console.warn(`  retry ${i} after: ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

const round6 = (c) => (typeof c[0] === 'number' ? [Math.round(c[0] * 1e6) / 1e6, Math.round(c[1] * 1e6) / 1e6] : c.map(round6));

async function fetchLayer(layer) {
  const url = `${BASE}/${layer.path}`;
  const meta = await getJson(`${url}?f=json`);
  // Page by object ID (not resultOffset): offsets silently dropped rows when the server truncated a page.
  const idInfo = await getJson(`${url}/query?where=1%3D1&returnIdsOnly=true&f=json`);
  const ids = idInfo.objectIds.sort((a, b) => a - b);
  const count = ids.length;
  const features = [];
  let nullGeom = 0;
  for (let i = 0; i < ids.length; i += PAGE) {
    const chunk = ids.slice(i, i + PAGE);
    const q = new URLSearchParams({
      objectIds: chunk.join(','), outFields: layer.fields.join(','), outSR: '4326', geometryPrecision: '6', f: 'geojson',
    });
    const page = await getJson(`${url}/query`, 4, q);
    if (page.features.length !== chunk.length) throw new Error(`${layer.id}: asked ${chunk.length} ids, got ${page.features.length}`);
    for (const f of page.features) {
      if (!f.geometry) { nullGeom++; continue; }
      f.geometry.coordinates = round6(f.geometry.coordinates);
      delete f.id;
      features.push(f);
    }
    console.info(`  ${layer.id}: ${features.length + nullGeom}/${count}`);
  }
  // GSI has rows with no geometry even in native Esri JSON (91 in geo50k as of 2026-11-30).
  if (nullGeom) console.warn(`  ${layer.id}: ${nullGeom} features without geometry skipped`);
  if (features.length + nullGeom !== count || features.length < layer.minCount) {
    throw new Error(`${layer.id}: got ${features.length} (+${nullGeom} empty), expected ${count} (floor ${layer.minCount})`);
  }
  const renderer = meta.drawingInfo?.renderer;
  const styles = {};
  for (const u of renderer?.uniqueValueInfos ?? []) {
    const [r, g, b] = u.symbol?.color ?? [200, 200, 200];
    styles[u.value] = { color: `rgb(${r},${g},${b})`, label: u.label.trim(), ...(u.symbol?.style ? { style: u.symbol.style } : {}) };
  }
  return { geojson: { type: 'FeatureCollection', features }, styles, lastEditDate: meta.editingInfo?.lastEditDate ?? null, count };
}

await mkdir(OUT, { recursive: true });
await mkdir(RAW, { recursive: true });
const prev = async (f, d) => (ONLY.length ? JSON.parse(await readFile(join(OUT, f), 'utf8')) : d);
const styles = await prev('styles.json', {});
const meta = await prev('meta.json', { source: BASE, layers: {} });
meta.fetchedAt = new Date().toISOString();
for (const layer of LAYERS.filter((l) => !ONLY.length || ONLY.includes(l.id))) {
  console.info(`Fetching ${layer.id} (${layer.path})`);
  const r = await fetchLayer(layer);
  // Raw full-resolution copy; scripts/simplify-data.mjs writes the shippable data/ version.
  await writeFile(join(RAW, `${layer.id}.geojson`), JSON.stringify(r.geojson));
  if (layer.styleField) styles[layer.id] = { field: layer.styleField, values: r.styles };
  meta.layers[layer.id] = { path: layer.path, count: r.count, lastEditDate: r.lastEditDate };
  console.info(`  wrote ${layer.id}.geojson (${r.count} features, ${Object.keys(r.styles).length} styles)`);
}
await writeFile(join(OUT, 'styles.json'), JSON.stringify(styles, null, 1));
await writeFile(join(OUT, 'meta.json'), JSON.stringify(meta, null, 2));
console.info('Done.');
