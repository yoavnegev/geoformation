#!/usr/bin/env node
// Builds the Android app (APK): the same web app, with its data and the offline map of Israel bundled inside.
//   node scripts/build-apk.mjs            -> build/geoformation-<version>.apk (signed)
// Needs: JDK 21, Android SDK (ANDROID_HOME), build/map/israel.pmtiles (see README), and a signing key in
// ~/.geoformation/release.keystore with its password in GEOFORMATION_KEYSTORE_PASS (never in git).
import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WWW = join(ROOT, 'build', 'www');
const MAP = join(ROOT, 'build', 'map', 'israel.pmtiles');
const KEYSTORE = join(homedir(), '.geoformation', 'release.keystore');
// What the app needs at run time; sw.js is left out (the app is served from its own files).
const FILES = ['index.html', 'manifest.webmanifest', 'icons', 'src', 'vendor', 'data'];

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });

if (!existsSync(MAP)) throw new Error(`missing ${MAP}: extract it first (README, Android app)`);
if (!existsSync(KEYSTORE)) throw new Error(`missing ${KEYSTORE}: create the signing key first (README, Android app)`);
if (!process.env.GEOFORMATION_KEYSTORE_PASS) throw new Error('set GEOFORMATION_KEYSTORE_PASS');

await rm(WWW, { recursive: true, force: true });
await mkdir(WWW, { recursive: true });
for (const f of FILES) await cp(join(ROOT, f), join(WWW, f), { recursive: true });
await cp(MAP, join(WWW, 'data', 'israel.pmtiles'));
console.info('[apk] web files copied', { map_mb: Math.round((await stat(MAP)).size / 1e6) });

// Version: the app's data date (meta.json) as versionName, a counter from it as versionCode.
const meta = JSON.parse(await readFile(join(ROOT, 'data', 'meta.json'), 'utf8'));
const commits = Number(execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim());
const version = `1.${commits}`;
console.info('[apk] version', version, 'data', meta.fetched ?? meta.date ?? '');

run('npx', ['cap', 'sync', 'android']);
const gradleArgs = ['assembleRelease', `-PversionName=${version}`, `-PversionCode=${commits}`,
  `-Pandroid.injected.signing.store.file=${KEYSTORE}`, `-Pandroid.injected.signing.store.password=${process.env.GEOFORMATION_KEYSTORE_PASS}`,
  '-Pandroid.injected.signing.key.alias=geoformation', `-Pandroid.injected.signing.key.password=${process.env.GEOFORMATION_KEYSTORE_PASS}`];
run('./gradlew', gradleArgs, { cwd: join(ROOT, 'android') });

const out = join(ROOT, 'build', `geoformation-${version}.apk`);
await cp(join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), out);
console.info('[apk] done', out, `${Math.round((await stat(out)).size / 1e6)} MB`);
