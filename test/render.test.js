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
  const txt = (h) => h.replace(/<[^>]+>/g, '');
  assert.match(txt(elevationLine({ elevation: { m: 779, resM: 56 } })), /Elevation 779 m.*~56 m grid/);
  assert.match(txt(elevationLine({ elevation: { m: 779, resM: 56 }, gpsAltitude: { m: 790, accM: 8 } })), /GPS 790 m ± 8/);
  assert.match(txt(elevationLine({ elevation: { m: null, resM: 56 }, gpsAltitude: { m: 12, accM: null } })), /GPS altitude 12 m/);
  assert.equal(elevationLine({ elevation: null }), '');
  assert.match(elevationLine({ elevation: { m: -382, resM: 56 } }).replace(/<[^>]+>/g, ''), /-382 m/);
});

test('faults section: radius selector, GSI labels, active faults first, empty state', async () => {
  const { faultsSection } = await import('../src/render.js');
  const styles = { faults50k: { values: { 1: { label: 'Plain fault' }, 4: { label: 'Conceale fault' } } } };
  const html = faultsSection({
    radiusM: 1000, scale: '1:50,000',
    mapped: [{ fault: 1, distanceM: 240, compass: 'NE' }, { fault: 4, distanceM: 610, compass: 'S' }],
    active: [{ fault_name: 'Roman Theatre', activity: 'Active', source: 'Katz & Amit', distanceM: 800, compass: 'W' }],
  }, styles);
  const txt = html.replace(/<[^>]+>/g, '');
  assert.match(html, /<option value="1000" selected>1 km<\/option>/);
  assert.match(txt, /Plain fault · 240 m NE/);
  assert.match(html, /Concealed fault/);
  assert.ok(html.indexOf('Roman Theatre') < html.indexOf('Plain fault'), 'active faults listed first');
  const empty = faultsSection({ radiusM: 250, scale: '1:200,000', mapped: [], active: [] }, styles);
  assert.match(empty, /No mapped faults within 250 m/);
  assert.equal(faultsSection(undefined, styles), '');
});

test('faults section says "you are on it" within 20 m', async () => {
  const { faultsSection } = await import('../src/render.js');
  const html = faultsSection({ radiusM: 250, scale: '1:50,000', mapped: [{ fault: 1, distanceM: 4, compass: 'N' }], active: [] }, { faults50k: { values: { 1: { label: 'Plain fault' } } } });
  assert.match(html, /you are on it/);
  assert.ok(!html.includes('4 m N'));
});

test('no 1:50k sheet citation when the unit comes from the 1:200k map', () => {
  const sheet = { mapcode: '21-III', mapname_en: 'Har Loz', referencee: 'Avni 2001', legend: 'https://x/l.tif', mapdown: 'https://x/m.zip' };
  const html = renderResult({ ...base, scale: '1:200,000', unit50k: null, unit200k: { symbol: 'eav', code: 1106, name_eng: 'Avedat Group' }, sheet }, { styles: {}, online: true });
  assert.ok(!html.includes('Avni 2001'));
  assert.ok(!html.includes('Download sheet'));
});

// ---- stratigraphic column ----
import { columnStrip } from '../src/render.js';
const col = {
  sheet: '11-II', scale: '1:50,000', index: 1,
  units: [
    { id: 4425, symbol: 'Kush', name_eng: 'Shivta Fm.', name_heb: 'תצורת שבטה', age: 'Middle Turonian' },
    { id: 349, symbol: 'Kuw(a)', name_eng: 'Weradim Fm. (Mizi Ahmar)', name_heb: 'תצורת ורדים (מיזי אחמר)', age: 'Late Cenomanian' },
    { id: 5711, symbol: 'Kuks', name_eng: 'Kefar Sha`ul Fm.', name_heb: 'תצורת כפר שאול', age: null },
  ],
};
const colStyles = { geo50k: { values: { 349: { color: 'rgb(204,255,143)' } } } };

test('column strip: order, current unit highlighted, short names, colours', () => {
  const html = columnStrip(col, colStyles, 'en');
  const syms = [...html.matchAll(/class="sy" dir="ltr">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(syms, ['Kush', 'Kuw(a)', 'Kuks']);
  assert.match(html, /class="here" data-unit-id="349"[^>]*aria-current="true"/);
  assert.match(html, /class="nm">Weradim</);
  assert.match(html, /background:rgb\(204,255,143\)/);
  assert.match(html, /Column · sheet 11-II/);
  assert.match(html, /↑ younger[\s\S]*↓ older/);
});

test('column strip in Hebrew uses Hebrew names and labels', () => {
  const html = columnStrip(col, colStyles, 'he');
  assert.match(html, /class="nm">ורדים</);
  assert.match(html, /עמודה סטרטיגרפית · גיליון 11-II/);
  assert.match(html, /צעירות[\s\S]*קדומות/);
});

test('viewed (peek) unit is outlined and its description replaces the guide', () => {
  const peek = { id: 5711, name: 'Kefar Sha`ul Fm.', formations: [{ name_en: 'Kefar Sha`ul Formation', age: 'Late Cenomanian' }] };
  const r2 = { ...base, unit50k: { symbol: 'Kuw(a)', code_geo50: 349, name_eng: 'Weradim Fm.', mapcode: '11-II' }, formations: [{ name_en: 'Weradim Formation', age: 'Late Cenomanian' }] };
  const html = renderResult(r2, { styles: colStyles, column: col, peek });
  assert.match(html, /class="peek" data-unit-id="5711"/);
  assert.match(html, /Viewing Kefar Sha`ul Fm\./);
  assert.match(html, /data-unit-back>← back to Weradim Formation/);
  assert.match(html, /class="card-body"/);
  const noCol = renderResult(r2, { styles: colStyles });
  assert.ok(!noCol.includes('class="strat"'));
});
