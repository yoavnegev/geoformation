import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, pointInGeometry, featuresAt, featuresNear, distanceToEdgeM, identify, resolveFormationKeys } from '../src/lookup.js';

const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const poly = (rings, properties) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: rings } });
const fc = (...features) => ({ type: 'FeatureCollection', features });

test('point in simple polygon', () => {
  const g = { type: 'Polygon', coordinates: [square(0, 0, 1, 1)] };
  assert.ok(pointInGeometry(0.5, 0.5, g));
  assert.ok(!pointInGeometry(1.5, 0.5, g));
  assert.ok(!pointInGeometry(-0.1, 0.5, g));
});

test('polygon hole excludes point', () => {
  const g = { type: 'Polygon', coordinates: [square(0, 0, 4, 4), square(1, 1, 3, 3)] };
  assert.ok(!pointInGeometry(2, 2, g));
  assert.ok(pointInGeometry(0.5, 0.5, g));
});

test('multipolygon matches either part', () => {
  const g = { type: 'MultiPolygon', coordinates: [[square(0, 0, 1, 1)], [square(5, 5, 6, 6)]] };
  assert.ok(pointInGeometry(5.5, 5.5, g));
  assert.ok(pointInGeometry(0.5, 0.5, g));
  assert.ok(!pointInGeometry(3, 3, g));
});

test('concave polygon', () => {
  // U shape: notch between x=1..2 above y=1
  const g = { type: 'Polygon', coordinates: [[[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]]] };
  assert.ok(!pointInGeometry(1.5, 2, g));
  assert.ok(pointInGeometry(0.5, 2, g));
  assert.ok(pointInGeometry(1.5, 0.5, g));
});

test('point exactly on shared edge lands in exactly one of two adjacent polygons', () => {
  const idx = buildIndex(fc(poly([square(0, 0, 1, 1)], { symbol: 'A' }), poly([square(1, 0, 2, 1)], { symbol: 'B' })));
  assert.equal(featuresAt(idx, 1, 0.5).length, 1);
});

test('featuresAt uses bbox prefilter and returns all containing features', () => {
  const idx = buildIndex(fc(poly([square(0, 0, 1, 1)], { symbol: 'A' }), poly([square(0, 0, 2, 2)], { symbol: 'B' }), poly([square(5, 5, 6, 6)], { symbol: 'C' })));
  assert.deepEqual(featuresAt(idx, 0.5, 0.5).map((f) => f.properties.symbol), ['A', 'B']);
  assert.deepEqual(featuresAt(idx, 9, 9), []);
});

test('distanceToEdgeM ~ metres', () => {
  // Edge at lon=35.0; point 0.001 deg east at lat 31.5 ≈ 94.9 m
  const g = { type: 'Polygon', coordinates: [square(34.9, 31.4, 35.0, 31.6)] };
  const d = distanceToEdgeM(35.001, 31.5, g);
  assert.ok(Math.abs(d - 94.9) < 1, `got ${d}`);
});

test('featuresNear finds neighbours within radius, excludes the containing one', () => {
  const idx = buildIndex(fc(poly([square(34.9, 31.4, 35.0, 31.6)], { symbol: 'W' }), poly([square(35.0, 31.4, 35.1, 31.6)], { symbol: 'E' })));
  // 50 m west of the contact, inside W
  const lon = 35.0 - 50 / (111320 * Math.cos((31.5 * Math.PI) / 180));
  assert.deepEqual(featuresNear(idx, lon, 31.5, 100).map((n) => n.feature.properties.symbol), ['E']);
  assert.deepEqual(featuresNear(idx, lon, 31.5, 30), []);
  assert.deepEqual(featuresNear(idx, lon, 31.5, 0), []);
});

test('resolveFormationKeys prefers 1:50k code, falls back to 1:200k code', () => {
  const map = { geo50k: { 349: ['weradim'], 77: ['mor', 'nizzana'], 5: [] }, geo200k: { 1042: ['bina', 'derorim'] } };
  assert.deepEqual(resolveFormationKeys(map, { code_geo50: 349 }, { code: 1042 }), ['weradim']);
  assert.deepEqual(resolveFormationKeys(map, { code_geo50: 77 }, null), ['mor', 'nizzana']);
  assert.deepEqual(resolveFormationKeys(map, { code_geo50: 999 }, { code: 1042 }), ['bina', 'derorim']);
  assert.deepEqual(resolveFormationKeys(map, { code_geo50: 5 }, { code: 1042 }), ['bina', 'derorim']);
  assert.deepEqual(resolveFormationKeys(map, null, null), []);
});

function fixtureLayers() {
  return {
    geo50k: buildIndex(fc(poly([square(0, 0, 1, 1)], { symbol: 'Kuw', code_geo50: 349, name_eng: 'Weradim Fm.' }), poly([square(1, 0, 2, 1)], { symbol: 'Kua', code_geo50: 350, name_eng: 'Amminadav Fm.' }))),
    geo200k: buildIndex(fc(poly([square(0, 0, 3, 3)], { symbol: 't', code: 1042, name_eng: 'Turonian' }))),
    sheets: buildIndex(fc(poly([square(0, 0, 2, 2)], { mapcode: '11-II' }))),
    groups: buildIndex(fc(poly([square(0, 0, 3, 3)], { code_gr200: 7 }))),
    litho: buildIndex(fc(poly([square(0, 0, 3, 3)], { code_litho: 3 }))),
    hydro: buildIndex(fc(poly([square(0, 0, 3, 3)], { code_hydro: 1 }))),
  };
}
const guide = { symbolMap: { geo50k: { 349: ['weradim'] }, geo200k: { 1042: ['turonian', 'ghost'] } }, formations: { weradim: { name_en: 'Weradim Formation' }, turonian: { name_en: 'Turonian undivided' } } };

test('identify on 1:50k', () => {
  const r = identify(fixtureLayers(), guide, 0.5, 0.5);
  assert.equal(r.scale, '1:50,000');
  assert.equal(r.unit50k.symbol, 'Kuw');
  assert.equal(r.sheet.mapcode, '11-II');
  assert.equal(r.group, 7);
  assert.equal(r.litho, 3);
  assert.equal(r.hydro, 1);
  assert.deepEqual(r.formations.map((f) => f.name_en), ['Weradim Formation']);
  assert.deepEqual(r.nearby, []);
});

test('identify falls back to 1:200k outside 1:50k coverage', () => {
  const r = identify(fixtureLayers(), guide, 2.5, 2.5);
  assert.equal(r.scale, '1:200,000');
  assert.equal(r.unit50k, null);
  assert.equal(r.sheet, null);
  assert.deepEqual(r.formationKeys, ['turonian', 'ghost']);
  assert.deepEqual(r.formations.map((f) => f.name_en), ['Turonian undivided']);
  assert.deepEqual(r.missingKeys, ['ghost']); // mapped key with no guide entry is reported, not crashed on
});

test('identify reports nothing outside all data', () => {
  const r = identify(fixtureLayers(), guide, 10, 10);
  assert.equal(r.scale, null);
  assert.deepEqual(r.formations, []);
});

test('identify lists nearby units within accuracy radius, capped at 200 m', () => {
  // 0.0005 deg ≈ 55 m from the Kuw/Kua contact at lon=1 (lat≈0)
  const near = identify(fixtureLayers(), guide, 0.5, 0.9995, { accuracyM: 100 });
  assert.deepEqual(near.nearby.map((n) => n.symbol), ['Kua']);
  // 0.0025 deg ≈ 278 m: beyond the 200 m cap even with 1 km accuracy
  const far = identify(fixtureLayers(), guide, 0.5, 0.9975, { accuracyM: 1000 });
  assert.deepEqual(far.nearby, []);
});

test('unmapped symbol yields null formation, not a crash', () => {
  const layers = fixtureLayers();
  const r = identify(layers, guide, 0.5, 1.5);
  assert.equal(r.unit50k.symbol, 'Kua');
  assert.deepEqual(r.formationKeys, ['turonian', 'ghost']); // falls back to 200k mapping
});

// ---- faults ----
import { nearestOnGeometry, linesNear, faultsNear } from '../src/lookup.js';
const mPerDegLon = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);
const line = (coords, properties) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: coords } });

test('nearestOnGeometry: distance and bearing to a N-S fault east of the point', () => {
  const lat = 31.5, lon = 35;
  const fault = { type: 'LineString', coordinates: [[35 + 300 / mPerDegLon(lat), 31.4], [35 + 300 / mPerDegLon(lat), 31.6]] };
  const n = nearestOnGeometry(lon, lat, fault);
  assert.ok(Math.abs(n.distanceM - 300) <= 1, `got ${n.distanceM}`);
  assert.equal(n.compass, 'E');
  assert.ok(Math.abs(n.bearing - 90) <= 1);
});

test('linesNear: radius filter, nearest first, merges split rows of one fault', () => {
  const lat = 31.5, lon = 35, dx = (m) => m / mPerDegLon(lat);
  const idx = buildIndex(fc(
    line([[35 + dx(200), 31.4], [35 + dx(200), 31.5]], { fault: 1 }), // split fault: two rows meeting near the point
    line([[35 + dx(200), 31.5], [35 + dx(200), 31.6]], { fault: 1 }),
    line([[35 - dx(700), 31.4], [35 - dx(700), 31.6]], { fault: 2 }),
    line([[35 + dx(3000), 31.4], [35 + dx(3000), 31.6]], { fault: 6 }),
  ));
  const hits = linesNear(idx, lon, lat, 1000);
  assert.deepEqual(hits.map((h) => [h.fault, h.compass]), [[1, 'E'], [2, 'W']]);
  assert.deepEqual(linesNear(idx, lon, lat, 100), []);
  assert.deepEqual(linesNear(idx, lon, lat, 0), []);
});

test('faultsNear picks 1:50k or 1:200k faults to match the map, always adds active faults', () => {
  const lat = 31.5, lon = 35, dx = (m) => m / mPerDegLon(lat);
  const near = [[35 + dx(100), 31.4], [35 + dx(100), 31.6]];
  const layers = {
    faults50k: buildIndex(fc(line(near, { fault: 1 }))),
    faults200k: buildIndex(fc(line(near, { code: 1, name_eng: 'Plain fault' }))),
    activeFaults: buildIndex(fc(line(near, { fault_name: 'Test', activity: 'Active' }))),
  };
  const a = faultsNear(layers, lat, lon, 500, { has50k: true });
  assert.equal(a.scale, '1:50,000');
  assert.equal(a.mapped[0].fault, 1);
  assert.equal(a.active[0].fault_name, 'Test');
  const b = faultsNear(layers, lat, lon, 500, { has50k: false });
  assert.equal(b.mapped[0].name_eng, 'Plain fault');
});

test('faultsNear lists each named active fault once', () => {
  const lat = 31.5, lon = 35, dx = (m) => m / mPerDegLon(lat);
  const layers = {
    faults50k: buildIndex(fc()),
    activeFaults: buildIndex(fc(
      line([[35 + dx(50), 31.4], [35 + dx(50), 31.5]], { fault_name: 'Roman Theatre', activity: 'Active' }),
      line([[35 + dx(60), 31.5], [35 + dx(60), 31.6]], { fault_name: 'Roman Theatre', activity: 'Active' }),
      line([[35 - dx(300), 31.4], [35 - dx(300), 31.6]], { fault_name: 'Other', activity: 'Potentially active' }),
    )),
  };
  assert.deepEqual(faultsNear(layers, lat, lon, 1000, { has50k: true }).active.map((h) => h.fault_name), ['Roman Theatre', 'Other']);
});
