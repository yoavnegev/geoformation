import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalize, indexPlaces, searchPlaces, zoomFor } from '../src/places.js';

const rows = [
  ['הר ארבל', 'Har Arbel', 'peak', 32.82, 35.5, 2],
  ['ארבל', 'Arbel', 'town', 32.81, 35.48, 1],
  ['רמת ארבל', 'Ramat Arbel', 'town', 32.84, 35.43, 1],
  ['מעלה רמון', "Ma'ale Ramon", 'trail', 30.6, 34.8, 4],
  ['מעלה רמון', "Ma'ale Ramon", 'trail', 30.601, 34.801, 4],
  ['', 'Spice quarter', 'site', 30.61, 34.79, 3],
  ['בה"ד 1', '', 'site', 30.6, 34.78, 4],
];
const idx = indexPlaces(rows);

test('normalize folds case, vowel marks, quotes and dashes', () => {
  assert.equal(normalize("Ma'ale-Ramon"), 'maale ramon');
  assert.equal(normalize('בה"ד'), 'בהד');
  assert.equal(normalize('שָׁלוֹם'), 'שלום');
});

test('starts-with beats word match, then prominence', () => {
  // Arbel starts with the query; Ramat Arbel (town) outranks Har Arbel (peak) among word matches.
  assert.deepEqual(searchPlaces(idx, 'ארבל').map((p) => p.he), ['ארבל', 'רמת ארבל', 'הר ארבל']);
  assert.deepEqual(searchPlaces(idx, 'arbel').map((p) => p.en), ['Arbel', 'Ramat Arbel', 'Har Arbel']);
});

test('matches either language, ignores punctuation, and shows a repeated nearby name once', () => {
  const r = searchPlaces(idx, 'maale');
  assert.equal(r.length, 1);
  assert.equal(r[0].he, 'מעלה רמון');
  assert.equal(searchPlaces(idx, 'spice')[0].en, 'Spice quarter');
  assert.equal(searchPlaces(idx, 'בהד')[0].he, 'בה"ד 1');
});

test('one letter or no match gives nothing', () => {
  assert.deepEqual(searchPlaces(idx, 'א'), []);
  assert.deepEqual(searchPlaces(idx, 'zzz'), []);
});

test('a prominent place beats a minor one that merely starts with the query', () => {
  const i = indexPlaces([['מירון', 'Miron path', 'trail', 32.8, 34.9, 4], ['הר מירון', 'Mount Meron', 'peak', 32.99, 35.41, 2], ['מירון', 'Meron', 'town', 32.98, 35.44, 1]]);
  assert.deepEqual(searchPlaces(i, 'מירון').map((p) => p.group), ['town', 'peak', 'trail']);
});

test('zoom per kind of place', () => {
  assert.equal(zoomFor('town'), 14);
  assert.equal(zoomFor('peak'), 15);
});

test('shipped index finds well-known places in both languages, inside Israel', () => {
  const real = indexPlaces(JSON.parse(fs.readFileSync(new URL('../data/places.json', import.meta.url))));
  assert.ok(real.length > 10000);
  for (const [q, want] of [['מצדה', 'מצדה'], ['masada', 'מצדה'], ['הר מירון', 'הר מירון'], ['ein gedi', 'עין גדי'], ['ירושלים', 'ירושלים']]) {
    const top = searchPlaces(real, q, 5).map((p) => p.he);
    assert.ok(top.includes(want), `${q} -> ${top.join(', ')}`);
  }
  for (const p of real) assert.ok(p.lat > 29.4 && p.lat < 33.5 && p.lon > 34.1 && p.lon < 36.1, `${p.he || p.en} ${p.lat},${p.lon}`);
});
