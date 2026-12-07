// Checks the shipped data files agree with each other. Run after fetch-data + build-guide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode } from '../src/compact.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const formations = load('formations.json');
const symbolMap = load('symbol-map.json');
const geo50k = decode(load('geo50k.json'));
const geo200k = decode(load('geo200k.json'));
const styles = load('styles.json');

test('every 1:50k unit present in the data maps to at least one guide key', () => {
  const codes = new Set(geo50k.features.map((f) => String(f.properties.code_geo50)));
  const unmapped = [...codes].filter((c) => !symbolMap.geo50k[c]?.length);
  assert.deepEqual(unmapped, [], `unmapped 1:50k codes: ${unmapped}`);
});

test('every 1:200k unit present in the data maps to at least one guide key', () => {
  const codes = new Set(geo200k.features.map((f) => String(f.properties.code)));
  const unmapped = [...codes].filter((c) => !symbolMap.geo200k[c]?.length);
  assert.deepEqual(unmapped, [], `unmapped 1:200k codes: ${unmapped}`);
});

test('every mapped key has a guide entry', () => {
  const keys = new Set([...Object.values(symbolMap.geo50k), ...Object.values(symbolMap.geo200k)].flat());
  const missing = [...keys].filter((k) => !formations[k]);
  assert.deepEqual(missing, []);
});

test('guide entries have required fields and sane ages', () => {
  for (const [key, f] of Object.entries(formations)) {
    assert.ok(f.name_en, `${key}: name_en`);
    assert.ok(['high', 'medium', 'low'].includes(f.confidence), `${key}: confidence`);
    assert.equal(f.verified, false, `${key}: verified flag`);
    if (f.age_ma) {
      assert.equal(f.age_ma.length, 2, `${key}: age_ma length`);
      assert.ok(f.age_ma[0] >= f.age_ma[1] && f.age_ma[1] >= 0 && f.age_ma[0] <= 1100, `${key}: age_ma order/range ${f.age_ma}`);
    }
  }
});

// Codes GSI's own legend renderer lacks (app draws them grey). New ones should fail this test.
const KNOWN_UNSTYLED_50K = ['601', '615', '620', '640'];

test('every unit in the data has a style colour', () => {
  const miss50 = new Set(geo50k.features.map((f) => String(f.properties.code_geo50)).filter((c) => !styles.geo50k.values[c] && !KNOWN_UNSTYLED_50K.includes(c)));
  const miss200 = new Set(geo200k.features.map((f) => String(f.properties.code)).filter((c) => !styles.geo200k.values[c]));
  assert.deepEqual([...miss50], []);
  assert.deepEqual([...miss200], []);
});

test('fault and dip layers are present and styled', () => {
  const faults = decode(load('faults50k.json'));
  const dips = decode(load('dips.json'));
  const active = decode(load('activeFaults.json'));
  assert.ok(faults.features.length > 11000, `faults50k ${faults.features.length}`);
  assert.ok(dips.features.length > 5000, `dips ${dips.features.length}`);
  assert.ok(active.features.length > 100, `activeFaults ${active.features.length}`);
  // Codes 0 and 5 (9 of ~11.5k faults) aren't in GSI's legend; drawn as plain, labelled 'unclassified'.
  const KNOWN_UNSTYLED = ['0', '5'];
  const unstyled = new Set(faults.features.map((f) => String(f.properties.fault)).filter((c) => !styles.faults50k.values[c] && !KNOWN_UNSTYLED.includes(c)));
  assert.deepEqual([...unstyled], []);
  // ~14% of GSI azimuths are outside 0–360 (e.g. 500.5, -70); rotation is mod 360, so only require numbers.
  for (const f of dips.features) assert.ok(Number.isFinite(f.properties.azimuth), `azimuth ${f.properties.azimuth}`);
});

test('Hebrew guide covers every entry and translated field', () => {
  const he = load('formations.he.json');
  const fields = ['age', 'group', 'lithology', 'thickness_m', 'fossils', 'environment', 'type_locality', 'notes'];
  for (const [k, e] of Object.entries(formations)) {
    assert.ok(he[k], `no Hebrew entry for ${k}`);
    for (const f of fields) if (e[f]) assert.match(he[k][f] ?? '', /[֐-׿]/, `${k}.${f} not Hebrew`);
  }
});

test('every 1:50k sheet has a stratigraphic column, and each unit has one GSI order', async () => {
  const { buildSheetColumns } = await import('../src/column.js');
  const cols = buildSheetColumns(geo50k.features);
  const sheets = new Set(geo50k.features.map((f) => f.properties.mapcode));
  for (const s of sheets) assert.ok(cols[s]?.length > 0, `sheet ${s} has no column`);
  const order = new Map();
  for (const { properties: p } of geo50k.features) {
    if (order.has(p.code_geo50)) assert.equal(order.get(p.code_geo50), p.ordercode, `unit ${p.code_geo50} has two ordercodes`);
    order.set(p.code_geo50, p.ordercode);
  }
  // Jerusalem: Shivta above Weradim, Kefar Sha'ul below (GSI legend, sheet 11-II).
  const j = cols['11-II'].map((u) => u.symbol);
  assert.ok(j.indexOf('Kush') < j.indexOf('Kuw(a)') && j.indexOf('Kuw(a)') < j.indexOf('Kuks'), j.join(' '));
});
