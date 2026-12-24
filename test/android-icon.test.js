import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const RES = new URL('../android/app/src/main/res/', import.meta.url);
const read = (f) => readFileSync(new URL(f, RES), 'utf8');

// v1.24 shipped with Capacitor's placeholder logo.
test('the Android icon is the app logo, not the Capacitor placeholder', () => {
  const svg = readFileSync(new URL('../icons/icon.svg', import.meta.url), 'utf8');
  const drawn = (read('drawable/ic_launcher_background.xml') + read('drawable/ic_launcher_foreground.xml')).toLowerCase();
  for (const [, colour] of svg.matchAll(/fill="(#[0-9a-f]{6})"/gi)) assert.ok(drawn.includes(colour), colour);
  for (const f of ['ic_launcher', 'ic_launcher_round']) assert.match(read(`mipmap-anydpi-v26/${f}.xml`), /@drawable\/ic_launcher_foreground/);
  const leftovers = readdirSync(RES, { recursive: true }).filter((f) => /(ic_launcher|splash).*\.png$/.test(f));
  assert.deepEqual(leftovers, []);
});
