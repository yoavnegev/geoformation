#!/usr/bin/env node
// Merges build/he-out/chunk-*.json (Hebrew translations of the formation guide) into data/formations.he.json.
// Fails if any guide entry or translated field is missing, or a field has no Hebrew text.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIELDS = ['age', 'group', 'lithology', 'thickness_m', 'fossils', 'environment', 'type_locality', 'notes'];
const HEBREW = /[֐-׿]/;
// Corrections to Hebrew names, applied to both guide files (found while reviewing the translation).
const NAME_HE_FIX = { 'upper-jurassic': 'יורה עליון' };

const en = JSON.parse(await readFile(join(ROOT, 'data', 'formations.json'), 'utf8'));
const he = {};
for (const f of (await readdir(join(ROOT, 'build', 'he-out'))).filter((x) => x.endsWith('.json')).sort()) {
  Object.assign(he, JSON.parse(await readFile(join(ROOT, 'build', 'he-out', f), 'utf8')));
}

const problems = [];
for (const [key, e] of Object.entries(en)) {
  if (!he[key]) { problems.push(`${key}: no translation`); continue; }
  for (const f of FIELDS) {
    if (!e[f]) continue;
    if (!he[key][f]) problems.push(`${key}.${f}: missing`);
    else if (!HEBREW.test(he[key][f])) problems.push(`${key}.${f}: no Hebrew text`);
  }
}
const extra = Object.keys(he).filter((k) => !en[k]);
if (extra.length) problems.push(`unknown keys: ${extra.join(', ')}`);
if (problems.length) {
  console.error(`${problems.length} problems:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

for (const [k, name] of Object.entries(NAME_HE_FIX)) {
  he[k].name_he = name;
  en[k].name_he = name;
}
// Hebrew names added by the translation fill gaps in the English file too (it shows them as subtitles).
let filled = 0;
for (const [k, e] of Object.entries(en)) if (!e.name_he && he[k].name_he) { e.name_he = he[k].name_he; filled++; }

await writeFile(join(ROOT, 'data', 'formations.he.json'), JSON.stringify(he, null, 1));
await writeFile(join(ROOT, 'data', 'formations.json'), JSON.stringify(en, null, 1));
console.info(`formations.he.json: ${Object.keys(he).length} entries; filled ${filled} missing name_he; fixed ${Object.keys(NAME_HE_FIX).length} name(s)`);
