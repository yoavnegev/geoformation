import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode } from '../src/compact.js';

const fc = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { symbol: 'A' }, geometry: { type: 'Polygon', coordinates: [[[35.21374, 31.76831], [35.22, 31.76831], [35.22, 31.77], [35.21374, 31.76831]]] } },
    {
      type: 'Feature', properties: { symbol: 'B' },
      geometry: { type: 'MultiPolygon', coordinates: [[[[34, 30], [34.1, 30], [34.1, 30.1], [34, 30]], [[34.01, 30.01], [34.02, 30.01], [34.02, 30.02], [34.01, 30.01]]], [[[35, 31], [35.1, 31], [35.1, 31.1], [35, 31]]]] },
    },
  ],
};

test('round-trips polygons, holes and multipolygons at 1e-5 precision', () => {
  const back = decode(JSON.parse(JSON.stringify(encode(fc))));
  assert.equal(back.features.length, 2);
  assert.deepEqual(back.features[0].properties, { symbol: 'A' });
  assert.equal(back.features[0].geometry.type, 'Polygon');
  assert.equal(back.features[1].geometry.type, 'MultiPolygon');
  const flat = (g) => JSON.stringify(g.coordinates).match(/-?\d+\.?\d*/g).map(Number);
  const a = flat(fc.features[1].geometry), b = flat(back.features[1].geometry);
  assert.equal(a.length, b.length);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-5));
  assert.deepEqual(back.features[0].geometry.coordinates[0][0], [35.21374, 31.76831]);
});

test('rejects unknown format', () => {
  assert.throws(() => decode({ type: 'CompactFC', v: 2, scale: 1e5, features: [] }));
  assert.throws(() => decode({ type: 'FeatureCollection', features: [] }));
});
