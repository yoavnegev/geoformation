// Guards against CSS that breaks Leaflet marker placement (issue #5: dip symbols drifting).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('marker icon classes do not override Leaflet positioning', () => {
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const cls of ['.dip-icon', '.loc-dot']) {
    const rules = [...css.matchAll(new RegExp(`(^|\\n)\\s*\\${cls}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[2]);
    for (const body of rules) assert.ok(!/\bposition\s*:/.test(body), `${cls} must not set position: ${body.trim()}`);
  }
});
