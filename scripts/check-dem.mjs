#!/usr/bin/env node
// Checks data/dem.bin.gz against reference points and the Open-Meteo (Copernicus GLO-90) API.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeDem, elevationAt } from '../src/dem.js';
const dem = decodeDem(gunzipSync(readFileSync(new URL('../data/dem.bin.gz', import.meta.url))));
const known = [
  ['Har Meron summit (1,204 m)', 32.9993, 35.4108],
  ['Har Ramon summit (1,037 m)', 30.5475, 34.6267],
  ['Dead Sea, Ein Bokek shore (~ -430 m)', 31.2005, 35.3640],
  ['Jerusalem, Givat Ram (~ 790 m)', 31.7683, 35.2137],
  ['Tel Aviv beach (~ 5 m)', 32.0800, 34.7680],
  ['Mediterranean, offshore (masked → null)', 32.5, 34.5],
];
for (const [name, lat, lon] of known) console.log(`${name}: ${elevationAt(dem, lat, lon)}`);
// Independent check vs Open-Meteo (Copernicus GLO-90)
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pts = [];
while (pts.length < 40) { const lat = 29.6 + rnd() * 3.6, lon = 34.3 + rnd() * 1.5; const e = elevationAt(dem, lat, lon); if (e !== null && e > -500) pts.push({ lat, lon, e }); }
const q = `latitude=${pts.map((p) => p.lat.toFixed(5)).join(',')}&longitude=${pts.map((p) => p.lon.toFixed(5)).join(',')}`;
const api = await (await fetch(`https://api.open-meteo.com/v1/elevation?${q}`)).json();
const diffs = pts.map((p, i) => Math.abs(p.e - api.elevation[i])).sort((a, b) => a - b);
const med = diffs[Math.floor(diffs.length / 2)], p90 = diffs[Math.floor(diffs.length * 0.9)];
console.log(`vs Open-Meteo (Copernicus 90 m), ${pts.length} random points: median |diff| ${med} m, 90th pct ${p90} m, max ${diffs.at(-1)} m`);
