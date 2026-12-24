# Geoformation — what rock am I standing on? (Israel)

An offline mobile web app (PWA). Give it your GPS position, a tap on the map, or typed coordinates. It shows you on the GSI geological map and tells you the formation you're on: age, rock types, fossils, thickness, depositional environment, and the citation for the map sheet.

## Run locally
```sh
python3 -m http.server 8000   # then open http://localhost:8000
```
Browsers treat `localhost` as secure, so GPS and the service worker work there. Any other host must use HTTPS (GitHub Pages works).

## How it works
- **Map data** comes from the Geological Survey of Israel's public ArcGIS services. They're downloaded once into `data/` and shipped with the app:
  - 1:50,000 `GeoFormation` polygons and sheet outlines (`Map50000toc` FeatureServer)
  - 1:200,000 geology, used where the 1:50,000 sheets have gaps (e.g. Eilat)
  - 1:200,000 derivative layers: rock group, lithology class and permeability
- **Lookup** runs entirely in the browser: bbox prefilter, then point-in-polygon (`src/lookup.js`). It needs no network. When the GPS is inaccurate, the app also lists other units within the error radius (capped at 200 m).
- **Formation guide** (`data/formations.json`) adds age, fossils, thickness and the rest. GSI's GIS data doesn't include these. The entries are an AI-written summary of published stratigraphy, and every one is marked **unverified** in the UI with a confidence level. A geologist should review them. Entries are built from `build/guide-out/*.json` by `scripts/build-guide.mjs`.
- **Elevation**: `data/dem.bin.gz` is a ~65 m Int16 grid over the GSI sheets (4.4 MB), built from AWS Terrain Tiles by `scripts/fetch-dem.mjs`. Lookups use bilinear sampling and work offline. Against Copernicus GLO-90 the median difference is 4 m (90th percentile 15 m); sharp peaks read 10–30 m low (`scripts/check-dem.mjs`). When tracking, the phone's GPS altitude is shown alongside.
- **Geology at one scale**: zoomed out (< z10) the 1:200,000 map; zoomed in the 1:50,000 map, with 1:200,000 shown only where 1:50,000 has no polygon (about 14% of the sheet area, e.g. parts of the western Negev). Done by erasing the 1:200k canvas under every drawn 1:50k polygon (`MaskedCanvas` in `src/app.js`).
- **Faults**: GSI 1:50,000 faults (1:200,000 in gaps) styled as GSI does, plus GSI's 2025 active-faults map in red. The result card lists faults within a chosen radius (250 m – 5 km) with type, distance and direction; active faults with name and source.
- **Dip & strike**: the 5,208 GSI 1:50,000 bedding measurements, drawn with GSI's symbols rotated by dip direction and labelled with the dip angle, from zoom 12.
- **Stratigraphic column**: a strip beside the result shows the units of the GSI sheet you're on, young (top) to old, in GSI's own legend order (`ordercode`), with your unit highlighted. Tap a unit to read its description. Outside 1:50,000 coverage it lists the 1:200,000 units on the sheet, ordered by age. Non-stratigraphic units (ruins, mining waste, landslides) are left out (`src/column.js`).
- **Updates**: each release is one complete cached version (`VERSION` in `sw.js`), downloaded fresh and never mixed with the previous one; the app reloads into a new version, or offers a one-tap reload if a result is on screen.
- **Hebrew / English**: EN/עב button (defaults to the phone's language). The whole UI, result card and layer names switch; the page goes right-to-left (the map stays left-to-right). GSI's own Hebrew names are used for formations, sheets and fault types; the 1:200k rock-group/class/permeability labels are our translations (`src/i18n.js`). The formation guide's Hebrew text (`data/formations.he.json`) is an AI translation of the English guide, built from `build/he-out/` by `scripts/build-guide-he.mjs`, and is equally unverified.
- **Base maps** (layers button): street (OSM), topographic (Israel Hiking Map), satellite (Esri World Imagery) or none, with a slider for geology transparency. They need a connection; tiles you've viewed are cached for offline use.
- **Offline**: `sw.js` precaches the app and all data. Street-map tiles you have already viewed are cached too. When online, the app compares its copy with GSI's last edit date and shows a banner if GSI has updated the map since.

## Refresh data
```sh
node scripts/fetch-data.mjs     # re-download GSI layers into build/raw (~5 min)
node scripts/simplify-data.mjs  # simplify (5 m) + compact-encode into data/*.json
node scripts/build-guide.mjs    # rebuild formations.json + symbol-map.json
node scripts/fetch-dem.mjs      # rebuild the elevation grid (needs data/sheets.json)
node --test test/*.test.js      # unit + data-integrity tests
```
Bump `VERSION` in `sw.js` after changing app files, so installed copies pick up the new version.

## Android app (APK)
Download: [latest release](https://github.com/yoavnegev/geoformation/releases/latest).

The same app, packaged with Capacitor (`android/`), with the data and an **offline map of Israel** inside, so the phone cannot evict them. Installed from the APK file directly, not from Google Play.

- **Offline map:** OpenStreetMap data in the Protomaps basemap, cut to Israel (bbox 34.15,29.4,36.0,33.45) up to zoom 14, about 96 MB. Shown with `vendor/protomaps-leaflet`. The web version never downloads it: the layer appears only when `data/israel.pmtiles` exists. The map file is stored uncompressed in the APK, and `MapRangeClient.java` serves its byte ranges: the Android WebView skips a returned stream to the start of the range itself and then reads to the end of the stream, so the stream must look like the whole file yet stop after the last requested byte (see the comment there).
- **Hillshade:** `src/hillshade.js` shades the elevation grid the app already has (no download), in a worker. On the web too.
- **Contours:** `src/contours.js` draws 20 m contour lines (bold and labelled every 100 m; 50 m at zoom 12) from the same grid, per tile. The grid is ~65 m, so lines are general. On the web too.
- **Place search:** `data/places.json` holds names (Hebrew and English) of towns, peaks, wadis, reserves, sites and trails, extracted from the offline map (OpenStreetMap data, ODbL). Rebuild with `node scripts/build-places.mjs` after replacing the map file. On the web too.
- **Offline map on the web (iPhone too):** the bar under the map downloads the same map file in 4 MB parts into Cache Storage (`src/mapstore.js`), resumable and checked by SHA-256. The parts are served from the separate `geoformation-map` repository, at `../geoformation-map/` next to the app. After replacing the map file run `node scripts/build-map-chunks.mjs <geoformation-map checkout>` and push that repository. On iOS the map must be downloaded inside the Home Screen app, which has its own storage.
- **Elevation file:** Android's build tools unpack `.gz` assets, so the app loads `data/dem.bin` where the web loads `data/dem.bin.gz`.
- **Online badge:** `MainActivity` tells the WebView when the network comes and goes; without it `navigator.onLine` stays true in airplane mode.
- **Build:**
  1. Once: JDK 21 and the Android SDK (`brew install openjdk@21 && brew install --cask android-commandlinetools`, then `sdkmanager "platform-tools" "platforms;android-37" "build-tools;37.0.0"`), and a signing key: `keytool -genkeypair -keystore ~/.geoformation/release.keystore -alias geoformation -keyalg RSA -keysize 4096 -validity 10000`. **Back up the key and its password: without them no update can be installed over the app.**
  2. The map: `pmtiles extract https://build.protomaps.com/<YYYYMMDD>.pmtiles build/map/israel.pmtiles --bbox=34.15,29.4,36.0,33.45 --maxzoom=14` (a build date from https://build-metadata.protomaps.dev/builds.json).
  3. `npm ci && GEOFORMATION_KEYSTORE_PASS=... npm run apk` gives `build/geoformation-1.<n>.apk`.
- **Updates:** a new APK installs over the old one when it is signed with the same key and has a higher version (the version counts git commits).

## Disclaimer & citation (GSI terms)
> גיליונות המפה הגיאולוגית בקנ"מ 1:50,000 של ישראל נוצרו בידי מחברים שונים, בגישות שונות, במהלך 50 השנים האחרונות. המפה הגיאולוגית מתעדכנת מעת לעת ועל המשתמש לוודא שברשותו המידע העדכני.

Each result shows its own sheet citation. Because the app uses all the sheets, cite the map as a whole:

**המכון הגיאולוגי לישראל. מפה גיאולוגית בקנ"מ 1:50,000, ישראל.** Full citation rules are in [GSI report 17/2026](https://www.gov.il/BlobFolder/reports/sneh-et-al-17-2026/he/report_2026_GSI-17-2026.pdf).

Known data quirk: 91 of the 1,820 1:50,000 polygons have no geometry, even in GSI's native format. They're skipped.
