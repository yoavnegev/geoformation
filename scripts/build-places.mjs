// Builds data/places.json, the offline place-name search index, from the offline map (build/map/israel.pmtiles).
// Keeps what matters outdoors: towns, peaks, wadis, reserves, sites, trails. Skips shops and streets.
// Output rows: [hebrew, english, group, lat, lon, rank, nearHebrew, nearEnglish]; lower rank = more prominent;
// near = the closest town, to tell apart places with the same name.
// Usage: node scripts/build-places.mjs [build/map/israel.pmtiles] [data/places.json]
import fs from 'node:fs';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

const [mapFile = 'build/map/israel.pmtiles', outFile = 'data/places.json'] = process.argv.slice(2);
const Z = 14;
const BBOX = [34.15, 29.4, 36.0, 33.45];

// layer/kind -> [group, rank]. Groups are what the search list shows as an icon.
const KEEP = {
  'places/locality': ['town', 1], 'places/macrohood': ['town', 2], 'places/neighbourhood': ['town', 3],
  'pois/peak': ['peak', 2], 'earth/cliff': ['peak', 3],
  'water/river': ['water', 2], 'water/stream': ['water', 3], 'water/canal': ['water', 4], 'water/water': ['water', 3], 'pois/water': ['water', 3],
  'pois/protected_area': ['nature', 2], 'pois/nature_reserve': ['nature', 2], 'pois/national_park': ['nature', 2],
  'pois/forest': ['nature', 3], 'pois/wood': ['nature', 3], 'pois/park': ['nature', 4], 'pois/meadow': ['nature', 4], 'pois/beach': ['nature', 3],
  'pois/archaeological_site': ['site', 2], 'pois/ruins': ['site', 3], 'pois/attraction': ['site', 3], 'pois/museum': ['site', 4],
  'pois/monastery': ['site', 3], 'pois/memorial': ['site', 4],
  'roads/path': ['trail', 4], 'pois/camp_site': ['site', 4],
};
// Same name within this distance is one place (km); lines (a wadi crosses many tiles) get a wider radius.
const MERGE_KM = { point: 2, line: 8 };
// Most named paths are town streets called after a place (Masada St.); keep those named as trails.
const TRAIL_NAME = /(^|\s)(מעלה|שביל|מסלול|דרך הנוף)|trail|ascent|path\b|shvil/i;

const fd = fs.openSync(mapFile);
const archive = new PMTiles({
  getKey: () => mapFile,
  getBytes: async (offset, length) => {
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, offset);
    return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + length) };
  },
});

const n = 2 ** Z;
const tileX = (lon) => Math.floor(((lon + 180) / 360) * n);
const tileY = (lat) => Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
const km = (a, b) => Math.hypot((a[1] - b[1]) * 111.3 * Math.cos((a[0] * Math.PI) / 180), (a[0] - b[0]) * 111.3);

// key -> clusters of { pts: [[lat, lon]...], he, en, group, rank, line }
const found = new Map();
let tiles = 0;
for (let x = tileX(BBOX[0]); x <= tileX(BBOX[2]); x++) {
  for (let y = tileY(BBOX[3]); y <= tileY(BBOX[1]); y++) {
    const tile = await archive.getZxy(Z, x, y);
    if (!tile) continue;
    tiles++;
    const vt = new VectorTile(new Pbf(new Uint8Array(tile.data)));
    for (const [layerName, layer] of Object.entries(vt.layers)) {
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        const p = f.properties;
        const keep = KEEP[`${layerName}/${p.kind}`];
        if (!keep || !p.name) continue;
        if (keep[0] === 'trail' && !TRAIL_NAME.test(`${p.name} ${p['name:en'] ?? ''}`)) continue;
        const he = p['name:he'] || (/[֐-׿]/.test(p.name) ? p.name : '');
        const en = p['name:en'] || (/^[\x20-\x7E]+$/.test(p.name) ? p.name : '');
        if (!he && !en) continue;
        const geom = f.toGeoJSON(x, y, Z).geometry;
        const coords = geom.type === 'Point' ? [geom.coordinates] : geom.type === 'MultiPoint' || geom.type === 'LineString' ? geom.coordinates : geom.coordinates.flat(1);
        const pts = coords.map(([lon, lat]) => [lat, lon]);
        const line = f.type === 2;
        const key = `${keep[0]}|${he || en}`;
        const clusters = found.get(key) ?? [];
        const near = clusters.find((c) => km(c.pts[0], pts[0]) < MERGE_KM[line ? 'line' : 'point'] || c.pts.some((q) => km(q, pts[0]) < 0.5));
        if (near) near.pts.push(...pts);
        else clusters.push({ pts, he, en, group: keep[0], rank: keep[1] });
        found.set(key, clusters);
      }
    }
  }
}

const rows = [];
for (const clusters of found.values()) {
  for (const c of clusters) {
    // A line's search point is its middle vertex, so it lands on the wadi itself rather than beside it.
    const pts = c.pts.length > 2 ? [...c.pts].sort((a, b) => a[0] - b[0]) : c.pts;
    const [lat, lon] = pts[Math.floor(pts.length / 2)];
    if (lon < BBOX[0] || lon > BBOX[2] || lat < BBOX[1] || lat > BBOX[3]) continue; // edge tiles reach past the area
    rows.push([c.he, c.en, c.group, +lat.toFixed(5), +lon.toFixed(5), c.rank]);
  }
}
// Closest town for every non-town row, within 15 km.
const towns = rows.filter((r) => r[2] === 'town' && r[5] === 1);
for (const r of rows) {
  if (r[2] === 'town') { r.push('', ''); continue; }
  let best = null, bestKm = 15;
  for (const t of towns) {
    const d = km([r[3], r[4]], [t[3], t[4]]);
    if (d < bestKm) { bestKm = d; best = t; }
  }
  r.push(best?.[0] ?? '', best?.[1] ?? '');
}
rows.sort((a, b) => a[5] - b[5] || (a[0] || a[1]).localeCompare(b[0] || b[1], 'he'));
fs.writeFileSync(outFile, JSON.stringify(rows));
const byGroup = rows.reduce((m, r) => ({ ...m, [r[2]]: (m[r[2]] ?? 0) + 1 }), {});
console.log(`[places] ${rows.length} places from ${tiles} tiles -> ${outFile} (${(fs.statSync(outFile).size / 1024).toFixed(0)} KB)`, byGroup);
