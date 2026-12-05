import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCoords, inIsraelBBox, coordsFromSearch } from '../src/geo.js';

const close = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('parses decimal lat, lon with comma or space', () => {
  for (const s of ['31.7683, 35.2137', '31.7683 35.2137', ' 31.7683,35.2137 ']) {
    const r = parseCoords(s);
    close(r.lat, 31.7683);
    close(r.lon, 35.2137);
  }
});

test('parses DMS with hemispheres', () => {
  const r = parseCoords(`31°46'05.9"N 35°12'49.3"E`);
  close(r.lat, 31 + 46 / 60 + 5.9 / 3600);
  close(r.lon, 35 + 12 / 60 + 49.3 / 3600);
});

test('hemisphere letters fix swapped order', () => {
  const r = parseCoords('35.2137E 31.7683N');
  close(r.lat, 31.7683);
  close(r.lon, 35.2137);
});

test('negative and S/W hemispheres', () => {
  assert.deepEqual(parseCoords('-10.5, -20.25'), { lat: -10.5, lon: -20.25 });
  const r = parseCoords('10.5S 20.25W');
  assert.equal(r.lat, -10.5);
  assert.equal(r.lon, -20.25);
});

test('rejects garbage and out-of-range', () => {
  for (const s of ['', 'hello', '31.7', '1 2 3 4 5 6 7', '95, 35', '31, 190', null, undefined]) {
    assert.equal(parseCoords(s), null, String(s));
  }
});

test('Israel bbox', () => {
  assert.ok(inIsraelBBox(31.7683, 35.2137)); // Jerusalem
  assert.ok(inIsraelBBox(29.55, 34.95)); // Eilat
  assert.ok(inIsraelBBox(33.3, 35.75)); // Hermon
  assert.ok(!inIsraelBBox(40, 40));
  assert.ok(!inIsraelBBox(31.7, 36.5)); // Jordan interior
});

test('reads a location from the URL query string', () => {
  for (const s of ['?ll=31.7683,35.2137', '?ll=31.7683%2C35.2137', '?lat=31.7683&lon=35.2137']) {
    const r = coordsFromSearch(s);
    close(r.lat, 31.7683);
    close(r.lon, 35.2137);
  }
  assert.equal(coordsFromSearch(''), null);
  assert.equal(coordsFromSearch('?lat=31.7'), null);
  assert.equal(coordsFromSearch('?ll=nonsense'), null);
});
