import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSheetColumns, column200k, columnFor, shortName, NON_STRAT_MIN } from '../src/column.js';
import { buildIndex } from '../src/lookup.js';

const unit = (mapcode, code_geo50, ordercode, symbol, name_eng = symbol) => ({ properties: { mapcode, code_geo50, ordercode, symbol, name_eng, name_heb: null } });

test('sheet column: one entry per unit, sorted by GSI ordercode, per sheet', () => {
  const cols = buildSheetColumns([
    unit('11-II', 2, 4620, 'Kuw(a)'), unit('11-II', 1, 4425, 'Kush'), unit('11-II', 2, 4620, 'Kuw(a)'),
    unit('11-II', 3, 5711, 'Kuks'), unit('21-II', 9, 6200, 'Klh'),
  ]);
  assert.deepEqual(cols['11-II'].map((u) => u.symbol), ['Kush', 'Kuw(a)', 'Kuks']);
  assert.deepEqual(cols['21-II'].map((u) => u.symbol), ['Klh']);
});

test('non-stratigraphic units (>= 8800: ruins, mining waste, landslides) are left out', () => {
  const cols = buildSheetColumns([unit('A', 1, 160, 'Al'), unit('A', 2, 8920, 'LS'), unit('A', 3, 8800, 'R'), unit('A', 4, 7140, 'σr')]);
  assert.deepEqual(cols.A.map((u) => u.symbol), ['Al', 'σr']);
  assert.equal(NON_STRAT_MIN, 8800);
});

test('units without ordercode are placed by guide age; unknown age goes to the bottom', () => {
  const ages = { 1: [72, 66], 2: [95, 93.9], 3: [100, 97], 4: [96, 94], 5: null };
  const cols = buildSheetColumns([unit('A', 1, 3600, 'Kug'), unit('A', 2, 4620, 'Kuw'), unit('A', 3, 5718, 'Kubm'), unit('A', 4, 0, 'Kuda'), unit('A', 5, 0, 'V')], (c) => ages[c]);
  assert.deepEqual(cols.A.map((u) => u.symbol), ['Kug', 'Kuw', 'Kuda', 'Kubm', 'V']);
});

test('columnFor finds the current unit, -1 when absent', () => {
  const units = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(columnFor(units, 2).index, 1);
  assert.equal(columnFor(units, 9).index, -1);
});

const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const poly = (ring, properties) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } });

test('1:200k column: units inside the sheet, ordered by age then code, landslide dropped', () => {
  const sheet = poly(square(0, 0, 10, 10), { mapcode: 'S' });
  const idx = buildIndex({ features: [
    poly(square(1, 1, 2, 2), { code: 1106, symbol: 'eav' }),
    poly(square(3, 3, 4, 4), { code: 1001, symbol: 'q' }),
    poly(square(5, 5, 6, 6), { code: 1037, symbol: 'ca' }),
    poly(square(6, 6, 7, 7), { code: 1004, symbol: 'ls' }),
    poly(square(20, 20, 21, 21), { code: 1062, symbol: 'tr1' }), // outside the sheet
  ] });
  const ages = { 1106: [56, 38], 1001: [0.01, 0], 1037: [83.6, 72.1] };
  assert.deepEqual(column200k(idx, sheet, (c) => ages[c]).map((u) => u.symbol), ['q', 'eav', 'ca']);
});

test('shortName strips formation words, composites and bracketed ages (EN + HE)', () => {
  assert.equal(shortName('Weradim Fm. (Mizi Ahmar)'), 'Weradim');
  assert.equal(shortName('Kefar Sha`ul Fm.'), 'Kefar Sha`ul');
  assert.equal(shortName('Avedat Gr.'), 'Avedat');
  assert.equal(shortName('Hazeva Fm.; Hordos Fm.; Um Sabune Conglomerate'), 'Hazeva');
  assert.equal(shortName('Alluvium - (Holocene)'), 'Alluvium');
  assert.equal(shortName('תצורת ורדים (מיזי אחמר)'), 'ורדים');
  assert.equal(shortName('תצורות ניצנה, הורשה, מטרד'), 'ניצנה');
  assert.equal(shortName('חבורת עבדת (אאוקן תחתון- עליון)'), 'עבדת');
  assert.equal(shortName(null), '');
});
