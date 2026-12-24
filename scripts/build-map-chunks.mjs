// Splits the offline map into the chunks the website downloads (src/mapstore.js), for the geoformation-map site.
// Usage: node scripts/build-map-chunks.mjs <outDir> [build/map/israel.pmtiles]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const [outDir, mapFile = 'build/map/israel.pmtiles'] = process.argv.slice(2);
if (!outDir) throw new Error('usage: build-map-chunks.mjs <outDir> [mapFile]');
const CHUNK = 4 * 1024 * 1024;
const map = fs.readFileSync(mapFile);
if (map.toString('latin1', 0, 7) !== 'PMTiles') throw new Error(`${mapFile} is not a PMTiles file`);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const version = sha(map).slice(0, 12);
fs.mkdirSync(path.join(outDir, version), { recursive: true });
const chunks = [];
for (let at = 0; at < map.length; at += CHUNK) {
  const part = map.subarray(at, at + CHUNK);
  fs.writeFileSync(path.join(outDir, version, `${String(chunks.length).padStart(3, '0')}.bin`), part);
  chunks.push(sha(part));
}
fs.writeFileSync(path.join(outDir, 'map.json'), JSON.stringify({ version, size: map.length, chunkSize: CHUNK, chunks }));
console.log(`[map-chunks] ${chunks.length} chunks, ${map.length} bytes, version ${version} -> ${outDir}`);
