/* global L */
import { buildIndex, identify } from './lookup.js';
import { decode } from './compact.js';
import { parseCoords, inIsraelBBox } from './geo.js';
import { renderResult, esc } from './render.js';
import { decodeDem, elevationAt, demResolutionM } from './dem.js';

const GSI = 'https://egozi.gsi.gov.il/arcgis/rest/services/Hosted';
const LAYER_FILES = ['geo50k', 'geo200k', 'sheets', 'groups', 'litho', 'hydro'];
const MOVE_THRESHOLD_M = 15; // re-identify while tracking only after real movement
const MIN_ZOOM_50K = 10; // below this the 1:200k layer is shown alone
const PREFS_KEY = 'geoformation.prefs';
const prefs = { base: 'Street map', geoOpacity: 0.8, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

const $ = (id) => document.getElementById(id);
const resultEl = $('result');
const state = { dem: null, gpsAltitude: null, layers: null, guide: null, styles: null, meta: null, map: null, tracking: false, follow: true, watchId: null, lastFix: null, pickMarker: null };

function showMessage(html, cls = 'hint') {
  resultEl.innerHTML = `<p class="${cls}">${html}</p>`;
}

function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.hidden = !text;
}

function updateNet() {
  const el = $('net');
  el.textContent = navigator.onLine ? 'online' : 'offline';
  el.classList.toggle('offline', !navigator.onLine);
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function loadData() {
  const t0 = performance.now();
  const [geojsons, styles, meta, formations, symbolMap] = await Promise.all([
    Promise.all(LAYER_FILES.map((n) => getJson(`data/${n}.json`).then(decode))),
    getJson('data/styles.json'),
    getJson('data/meta.json'),
    getJson('data/formations.json'),
    getJson('data/symbol-map.json'),
  ]);
  const raw = Object.fromEntries(LAYER_FILES.map((n, i) => [n, geojsons[i]]));
  const layers = Object.fromEntries(LAYER_FILES.map((n) => [n, buildIndex(raw[n])]));
  console.info('[geoformation] data loaded', { ms: Math.round(performance.now() - t0), counts: Object.fromEntries(LAYER_FILES.map((n) => [n, raw[n].features.length])), fetchedAt: meta.fetchedAt });
  return { raw, layers, styles, meta, guide: { formations, symbolMap } };
}

function fillFor(layerId, code) {
  return state.styles[layerId]?.values?.[code]?.color ?? '#ccc';
}

function initMap(raw) {
  const map = L.map('map', { preferCanvas: true, zoomControl: true }).setView([31.4, 35.0], 8);
  const renderer = L.canvas({ padding: 0.3 });

  // Base maps need a connection; tiles already viewed are cached by sw.js for offline use.
  const bases = {
    'Street map': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© OpenStreetMap contributors',
    }),
    'Topographic (Israel Hiking Map)': L.tileLayer('https://israelhiking.osm.org.il/English/Tiles/{z}/{x}/{y}.png', {
      maxNativeZoom: 16, maxZoom: 19, attribution: '© <a href="https://israelhiking.osm.org.il">Israel Hiking Map</a>, © OpenStreetMap contributors',
    }),
    Satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    }),
    'No base map': L.layerGroup(),
  };
  (bases[prefs.base] ?? bases['Street map']).addTo(map);
  map.on('baselayerchange', (e) => {
    prefs.base = e.name;
    savePrefs();
    console.info('[geoformation] base map', e.name);
  });

  const geo200k = L.geoJSON(raw.geo200k, {
    renderer, interactive: false,
    style: (f) => ({ fillColor: fillFor('geo200k', f.properties.code), fillOpacity: prefs.geoOpacity, color: '#666', weight: 0.3 }),
  }).addTo(map);
  // 1:50k has ~2.5M vertices: only build Leaflet layers for polygons in view, from zoom 10 up.
  const geo50k = L.layerGroup().addTo(map);
  const built = new Map(); // index entry -> Leaflet layer
  const style50k = (f) => ({ fillColor: fillFor('geo50k', f.properties.code_geo50), fillOpacity: prefs.geoOpacity, color: '#444', weight: 0.4 });
  const sync50k = () => {
    if (!map.hasLayer(geo50k)) return;
    const visible = new Set();
    if (map.getZoom() >= MIN_ZOOM_50K) {
      const b = map.getBounds().pad(0.25);
      for (const entry of state.layers.geo50k) {
        const [minX, minY, maxX, maxY] = entry.bbox;
        if (maxX < b.getWest() || minX > b.getEast() || maxY < b.getSouth() || minY > b.getNorth()) continue;
        visible.add(entry);
        if (!built.has(entry)) built.set(entry, L.geoJSON(entry.feature, { renderer, interactive: false, style: style50k }));
        geo50k.addLayer(built.get(entry));
      }
    }
    for (const [entry, layer] of built) {
      if (visible.has(entry)) continue;
      geo50k.removeLayer(layer);
      built.delete(entry); // free memory; rebuilt cheaply if panned back
    }
  };
  map.on('moveend', sync50k);
  map.on('overlayadd', sync50k);
  const sheets = L.geoJSON(raw.sheets, {
    interactive: false, style: { fill: false, color: '#5b3a1e', weight: 1.5, dashArray: '4 4' },
  });

  L.control.layers(
    bases,
    { 'Geology 1:50,000': geo50k, 'Geology 1:200,000': geo200k, 'Sheet outlines': sheets },
    { collapsed: true },
  ).addTo(map);

  // Geology transparency, so the satellite / topo base shows through.
  const opacity = L.control({ position: 'bottomleft' });
  opacity.onAdd = () => {
    const div = L.DomUtil.create('div', 'leaflet-bar opacity-ctl');
    div.innerHTML = `<label title="Geology transparency">🪨 <input type="range" min="0" max="1" step="0.05" value="${prefs.geoOpacity}" aria-label="Geology opacity"></label>`;
    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);
    div.querySelector('input').addEventListener('input', (e) => {
      prefs.geoOpacity = Number(e.target.value);
      geo200k.setStyle({ fillOpacity: prefs.geoOpacity });
      for (const layer of built.values()) layer.setStyle({ fillOpacity: prefs.geoOpacity });
    });
    div.querySelector('input').addEventListener('change', savePrefs);
    return div;
  };
  opacity.addTo(map);
  L.control.scale({ imperial: false }).addTo(map);
  // The result card changes height and shrinks the map; Leaflet must re-measure or the view drifts off-centre.
  new ResizeObserver(() => map.invalidateSize()).observe(document.getElementById('map'));

  map.on('click', (e) => {
    stopFollow();
    identifyAt(e.latlng.lat, e.latlng.lng, { source: 'tap' });
  });
  map.on('dragstart', stopFollow);
  return map;
}

function stopFollow() {
  state.follow = false;
}

function setPickMarker(lat, lon) {
  if (!state.pickMarker) state.pickMarker = L.circleMarker([lat, lon], { radius: 7, color: '#000', weight: 2, fillColor: '#fff', fillOpacity: 1 }).addTo(state.map);
  else state.pickMarker.setLatLng([lat, lon]);
}

function identifyAt(lat, lon, { accuracyM = 0, source = 'manual', pan = false } = {}) {
  if (!inIsraelBBox(lat, lon)) {
    console.warn('[geoformation] outside Israel', { lat, lon, source });
    showMessage(`This point (${lat.toFixed(4)}, ${lon.toFixed(4)}) is outside Israel — the GSI map covers Israel only.`, 'error');
    return;
  }
  if (source !== 'gps') setPickMarker(lat, lon);
  if (pan) state.map.setView([lat, lon], Math.max(state.map.getZoom(), 13));

  const r = identify(state.layers, state.guide, lat, lon, { accuracyM });
  r.elevation = state.dem ? { m: elevationAt(state.dem, lat, lon), resM: Math.round(demResolutionM(state.dem, lat)) } : null;
  r.gpsAltitude = source === 'gps' ? state.gpsAltitude : null;
  const unit = r.unit50k ?? r.unit200k;
  console.info('[geoformation] identify', { source, lat, lon, accuracyM, scale: r.scale, symbol: unit?.symbol, formations: r.formationKeys, elevation: r.elevation?.m, nearby: r.nearby.length, ms: r.ms });
  if (r.scale === '1:200,000') console.warn('[geoformation] no 1:50k coverage, used 1:200k', { lat, lon });
  if (unit && (!r.formations.length || r.missingKeys.length)) console.warn('[geoformation] missing guide entry', { symbol: unit.symbol, name: unit.name_eng, missing: r.missingKeys });
  resultEl.innerHTML = renderResult(r, { styles: state.styles, online: navigator.onLine, accuracyM: source === 'gps' ? accuracyM : null });
}

// ---- GPS ----
let locMarker = null;
let accCircle = null;

function metres(a, b) {
  const k = 111_320;
  return Math.hypot((a.lat - b.lat) * k, (a.lon - b.lon) * k * Math.cos((a.lat * Math.PI) / 180));
}

function onFix(pos) {
  const { latitude: lat, longitude: lon, accuracy, altitude, altitudeAccuracy } = pos.coords;
  state.gpsAltitude = Number.isFinite(altitude) ? { m: Math.round(altitude), accM: Number.isFinite(altitudeAccuracy) ? Math.round(altitudeAccuracy) : null } : null;
  const latlng = [lat, lon];
  if (!locMarker) {
    locMarker = L.marker(latlng, { icon: L.divIcon({ className: '', html: '<div class="loc-dot"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), interactive: false }).addTo(state.map);
    accCircle = L.circle(latlng, { radius: accuracy, color: '#1a73e8', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(state.map);
    state.map.setView(latlng, 15);
  } else {
    locMarker.setLatLng(latlng);
    accCircle.setLatLng(latlng).setRadius(accuracy);
    if (state.follow) state.map.panTo(latlng);
  }
  const fix = { lat, lon, accuracy };
  const moved = !state.lastFix || metres(fix, state.lastFix) > MOVE_THRESHOLD_M || Math.abs(fix.accuracy - state.lastFix.accuracy) > 20;
  if (moved && state.follow) {
    state.lastFix = fix;
    identifyAt(lat, lon, { accuracyM: accuracy, source: 'gps' });
  }
}

function onGpsError(err) {
  const msg = {
    1: 'Location permission denied. Allow location for this site in your browser settings, or type coordinates.',
    2: 'Location unavailable. Try outdoors with a clear sky view, or type coordinates.',
    3: 'Location timed out. Still trying…',
  }[err.code] ?? err.message;
  console.warn('[geoformation] GPS error', { code: err.code, message: err.message });
  if (err.code !== 3) {
    stopTracking();
    showMessage(esc(msg), 'error');
  } else banner(msg);
}

function startTracking() {
  if (!('geolocation' in navigator)) {
    showMessage('This browser has no GPS/location support. Type coordinates instead.', 'error');
    return;
  }
  state.tracking = true;
  state.follow = true;
  state.lastFix = null;
  $('btn-locate').setAttribute('aria-pressed', 'true');
  $('btn-locate').textContent = '📍 Tracking…';
  showMessage('Getting your location…');
  state.watchId = navigator.geolocation.watchPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  console.info('[geoformation] tracking started');
}

function stopTracking() {
  if (state.watchId !== null) navigator.geolocation.clearWatch(state.watchId);
  state.watchId = null;
  state.tracking = false;
  $('btn-locate').setAttribute('aria-pressed', 'false');
  $('btn-locate').textContent = '📍 My location';
  console.info('[geoformation] tracking stopped');
}

$('btn-locate').addEventListener('click', () => {
  if (!state.tracking) return startTracking();
  if (!state.follow && state.lastFix) {
    // Tracking but user panned away / tapped: re-centre instead of stopping.
    state.follow = true;
    state.map.setView([state.lastFix.lat, state.lastFix.lon], Math.max(state.map.getZoom(), 15));
    identifyAt(state.lastFix.lat, state.lastFix.lon, { accuracyM: state.lastFix.accuracy, source: 'gps' });
    return;
  }
  stopTracking();
});

$('coord-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const c = parseCoords($('coord-input').value);
  if (!c) {
    showMessage('Could not read those coordinates. Use “lat, lon”, e.g. 31.7683, 35.2137 or 31°46\'06"N 35°12\'49"E.', 'error');
    return;
  }
  stopFollow();
  identifyAt(c.lat, c.lon, { source: 'typed', pan: true });
});

// ---- freshness vs GSI (online only) ----
async function checkForGsiUpdate(meta) {
  if (!navigator.onLine) return;
  try {
    const live = await getJson(`${GSI}/${meta.layers.geo50k.path}?f=json`);
    const liveEdit = live.editingInfo?.lastEditDate;
    const ours = meta.layers.geo50k.lastEditDate;
    console.info('[geoformation] GSI freshness', { ours, live: liveEdit });
    if (liveEdit && ours && liveEdit > ours) {
      banner(`GSI updated the 1:50,000 map on ${new Date(liveEdit).toLocaleDateString()} — this app's copy is from ${new Date(ours).toLocaleDateString()}.`);
    }
  } catch (err) {
    console.warn('[geoformation] freshness check failed', err.message);
  }
}

// ---- elevation ----
async function loadDem() {
  const t0 = performance.now();
  try {
    const res = await fetch('data/dem.bin.gz');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // Pre-gzipped file (see scripts/fetch-dem.mjs). Inflate only if the server didn't already (gzip magic 1f 8b).
    let buf = await res.arrayBuffer();
    const head = new Uint8Array(buf, 0, 2);
    if (head[0] === 0x1f && head[1] === 0x8b) {
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    state.dem = decodeDem(buf);
    console.info('[geoformation] elevation grid loaded', { ms: Math.round(performance.now() - t0), w: state.dem.w, h: state.dem.h, z: state.dem.z });
  } catch (err) {
    console.warn('[geoformation] elevation grid unavailable', err.message);
  }
}

// ---- boot ----
async function main() {
  updateNet();
  window.addEventListener('online', updateNet);
  window.addEventListener('offline', updateNet);
  showMessage('Loading geological map…');
  try {
    const data = await loadData();
    Object.assign(state, { layers: data.layers, guide: data.guide, styles: data.styles, meta: data.meta });
    state.map = initMap(data.raw);
    $('data-date').textContent = `fetched ${new Date(data.meta.fetchedAt).toLocaleDateString()}, GSI last edit ${new Date(data.meta.layers.geo50k.lastEditDate).toLocaleDateString()}`;
    showMessage('Tap the map, enter coordinates, or use your location.');
    checkForGsiUpdate(data.meta);
    loadDem(); // not awaited: elevation appears once loaded; geology works without it
  } catch (err) {
    console.error('[geoformation] failed to load data', err);
    showMessage(`Failed to load map data: ${esc(err.message)}`, 'error');
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(
      (reg) => console.info('[geoformation] service worker registered', reg.scope),
      (err) => console.warn('[geoformation] service worker failed', err.message),
    );
  }
}

main();
