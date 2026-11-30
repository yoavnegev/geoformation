import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderResult, esc, cleanLabel } from '../src/render.js';

const base = { lat: 31.7683, lon: 35.2137, scale: '1:50,000', unit200k: null, sheet: null, group: null, litho: null, hydro: null, nearby: [], formationKeys: [], formations: [], missingKeys: [], ms: 1 };

test('escapes HTML from data', () => {
  assert.equal(esc('<b>"x"&\'</b>'), '&lt;b&gt;&quot;x&quot;&amp;&#39;&lt;/b&gt;');
  const html = renderResult({ ...base, unit50k: { symbol: '<img>', name_eng: '<script>x</script>', code_geo50: 1 } }, { styles: {} });
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img>'));
});

test('no geology message when nothing mapped', () => {
  const html = renderResult({ ...base, scale: null, unit50k: null });
  assert.match(html, /No mapped geology/);
});

test('one formation: guide shown without sub-heading; several: one heading each', () => {
  const unit50k = { symbol: 'Emn', name_eng: 'Mor & Nizzana fms.', code_geo50: 7 };
  const one = renderResult({ ...base, unit50k, formations: [{ name_en: 'Mor Formation', age: 'Early Eocene' }] }, { styles: {} });
  assert.match(one, /<h2>Mor Formation<\/h2>/);
  assert.ok(!one.includes('<h4>'));
  const two = renderResult({ ...base, unit50k, formations: [{ name_en: 'Mor Formation' }, { name_en: 'Nizzana Formation' }] }, { styles: {} });
  assert.match(two, /<h2>Mor &amp; Nizzana fms\.<\/h2>/);
  assert.equal((two.match(/<h4>/g) ?? []).length, 2);
  assert.match(two, /unverified/);
});

test('sheet links only when online', () => {
  const sheet = { mapcode: '11-II', mapname_en: 'Jerusalem', referencee: 'Sneh 2011', legend: 'https://x/l.tif', mapdown: 'https://x/m.zip' };
  const unit50k = { symbol: 'Kuw', name_eng: 'Weradim Fm.', code_geo50: 1 };
  assert.match(renderResult({ ...base, unit50k, sheet }, { styles: {}, online: true }), /Download sheet/);
  assert.ok(!renderResult({ ...base, unit50k, sheet }, { styles: {}, online: false }).includes('Download sheet'));
});

test('cleanLabel strips GSI code prefixes only', () => {
  assert.equal(cleanLabel('LDM , Limestone and dolostone'), 'Limestone and dolostone');
  assert.equal(cleanLabel('Recent deposits, including alluvium and soil'), 'Recent deposits, including alluvium and soil');
  assert.equal(cleanLabel(null), null);
});

test('elevation line: terrain model, with GPS altitude, GPS only, none', async () => {
  const { elevationLine } = await import('../src/render.js');
  assert.match(elevationLine({ elevation: { m: 779, resM: 56 } }), /Elevation <b>779 m<\/b>.*~56 m grid/);
  assert.match(elevationLine({ elevation: { m: 779, resM: 56 }, gpsAltitude: { m: 790, accM: 8 } }), /GPS 790 m ± 8/);
  assert.match(elevationLine({ elevation: { m: null, resM: 56 }, gpsAltitude: { m: 12, accM: null } }), /GPS altitude <b>12 m<\/b>/);
  assert.equal(elevationLine({ elevation: null }), '');
  assert.equal(elevationLine({ elevation: { m: -382, resM: 56 } }).includes('-382 m'), true);
});
