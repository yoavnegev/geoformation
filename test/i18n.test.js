import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, defaultLang, FAULT_TYPES, GROUP_HE, LITHO_HE, HYDRO_HE } from '../src/i18n.js';
import { renderResult, faultsSection, elevationLine } from '../src/render.js';

test('every string exists in both languages with the same type', () => {
  for (const k of Object.keys(STRINGS.en)) {
    assert.ok(k in STRINGS.he, `he missing ${k}`);
    assert.equal(typeof STRINGS.he[k], typeof STRINGS.en[k], `type of ${k}`);
  }
  assert.deepEqual(Object.keys(STRINGS.he).sort(), Object.keys(STRINGS.en).sort());
  assert.deepEqual(Object.keys(STRINGS.he.layers).sort(), Object.keys(STRINGS.en.layers).sort());
  assert.deepEqual(Object.keys(STRINGS.he.compass), Object.keys(STRINGS.en.compass));
});

test('default language follows the browser', () => {
  assert.equal(defaultLang('he-IL'), 'he');
  assert.equal(defaultLang('iw'), 'he');
  assert.equal(defaultLang('en-US'), 'en');
  assert.equal(defaultLang(''), 'en');
});

test('label tables cover every GSI code', () => {
  for (let c = 1; c <= 22; c++) assert.ok(GROUP_HE[c], `group ${c}`);
  for (const c of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 17, 18]) assert.ok(LITHO_HE[c], `litho ${c}`);
  for (let c = 1; c <= 5; c++) assert.ok(HYDRO_HE[c], `hydro ${c}`);
  for (const c of [0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12]) assert.ok(FAULT_TYPES[c]?.en && FAULT_TYPES[c]?.he, `fault ${c}`);
});

const r = {
  lat: 31.7683, lon: 35.2137, scale: '1:50,000', ms: 3, nearby: [], formationKeys: ['weradim'], missingKeys: [],
  unit50k: { symbol: 'Kuw', code_geo50: 349, name_eng: 'Weradim Fm.', name_heb: 'תצורת ורדים' },
  unit200k: { symbol: 'c3', code: 1045, name_eng: 'Weradim Fm. (Cenomanian)', name_heb: 'תצורת ורדים' },
  sheet: { mapcode: '11-II', mapname_en: 'Jerusalem', mapname_he: 'ירושלים', referencee: 'Sneh 2011', referenceh: 'סנה 2011' },
  group: 7, litho: 3, hydro: 1,
  formations: [{ name_en: 'Weradim Formation', name_he: 'תצורת ורדים', age: 'קנומן עליון', age_ma: [95, 93.9] }],
  elevation: { m: 779, resM: 65 },
  faults: { radiusM: 1000, scale: '1:50,000', mapped: [{ fault: 4, distanceM: 240, compass: 'NE' }], active: [] },
};

test('Hebrew card: Hebrew title first, Hebrew labels, translated derived layers and faults', () => {
  const html = renderResult(r, { styles: {}, lang: 'he' });
  assert.match(html, /<h2><span class="he" lang="he" dir="rtl">תצורת ורדים<\/span><\/h2>/);
  assert.match(html, /Weradim Formation/); // English name kept as subtitle
  for (const s of ['מיפוי המכון הגיאולוגי', 'חבורת יהודה, חלק עליון', 'גיר ודולומיט', 'חדיר', 'העתק מכוסה', 'צפון-מזרח', 'מדריך התצורה', 'לא מאומת', 'מיליון שנה']) {
    assert.ok(html.includes(s), `missing ${s}`);
  }
  assert.ok(html.indexOf('סנה 2011') < html.indexOf('Sneh 2011'), 'Hebrew citation first');
});

test('English card unchanged by default', () => {
  const html = renderResult(r, { styles: {} });
  assert.match(html, /<h2>Weradim Formation<\/h2>/);
  assert.match(html, /Concealed fault/);
  assert.ok(!html.includes('מיפוי המכון'));
});

test('numbers and units stay left-to-right inside Hebrew text', () => {
  assert.match(elevationLine({ elevation: { m: -382, resM: 65 } }, 'he'), /<span dir="ltr">-382<\/span> מ׳/);
  assert.match(faultsSection(r.faults, {}, 'he'), /<span dir="ltr">240<\/span> מ׳/);
  assert.match(faultsSection({ ...r.faults, mapped: [{ fault: 1, distanceM: 1500, compass: 'S' }] }, {}, 'he'), /<span dir="ltr">1.5<\/span> ק״מ דרום/);
});
