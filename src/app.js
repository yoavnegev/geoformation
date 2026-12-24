/* global L */
import { buildIndex, identify, faultsNear, featuresAt } from './lookup.js';
import { buildSheetColumns, column200k, columnFor } from './column.js';
import { decode } from './compact.js';
import { parseCoords, inIsraelBBox } from './geo.js';
import { renderResult, esc } from './render.js';
import { STRINGS, defaultLang } from './i18n.js';
import { decodeDem, elevationAt, demResolutionM } from './dem.js';
import { renderTile } from './hillshade.js';
import { contourTile, stepFor } from './contours.js';
import { indexPlaces, searchPlaces, zoomFor } from './places.js';
import { createMapStore } from './mapstore.js';

const GSI = 'https://egozi.gsi.gov.il/arcgis/rest/services/Hosted';
const LAYER_FILES = ['geo50k', 'geo200k', 'sheets', 'groups', 'litho', 'hydro', 'faults50k', 'faults200k', 'activeFaults', 'dips'];
const MOVE_THRESHOLD_M = 15; // re-identify while tracking only after real movement
const MIN_ZOOM_50K = 10; // below this the 1:200k layer is shown alone
const PREFS_KEY = 'geoformation.prefs';
const prefs = { base: null, geoOpacity: 0.8, faultRadiusM: 1000, lang: defaultLang(navigator.language), ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
const T = () => STRINGS[prefs.lang] ?? STRINGS.en;
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

const $ = (id) => document.getElementById(id);
// Inside the Android app (Capacitor): files are bundled, so no service worker; the offline map file may be present.
const NATIVE = !!window.Capacitor?.isNativePlatform?.();
const OFFLINE_MAP = 'data/israel.pmtiles';
const resultEl = $('result');
const state = { peek: null, columns: null, columns200k: null, dem: null, gpsAltitude: null, layers: null, guide: null, styles: null, meta: null, map: null, tracking: false, follow: true, watchId: null, lastFix: null, pickMarker: null };

// Reverse lookup from a translated layer label to its stable id.
function idOfLabel(label) {
  for (const lang of Object.values(STRINGS)) {
    const hit = Object.entries(lang.layers).find(([, l]) => l === label);
    if (hit) return hit[0];
  }
  return label;
}

const GUIDE_FIELDS_HE = ['name_he', 'age', 'group', 'lithology', 'thickness_m', 'fossils', 'environment', 'type_locality', 'notes'];
function localiseFormations(keys) {
  const all = state.guide.formations;
  const heAll = state.guide.formationsHe;
  return keys.filter((k) => all[k]).map((k) => {
    if (prefs.lang !== 'he' || !heAll?.[k]) return all[k];
    const out = { ...all[k] };
    for (const f of GUIDE_FIELDS_HE) if (heAll[k][f]) out[f] = heAll[k][f];
    return out;
  });
}

function setDataDate() {
  const m = state.meta;
  if (m) for (const el of document.querySelectorAll('.data-date')) el.textContent = T().dataDate(new Date(m.fetchedAt).toLocaleDateString(), new Date(m.layers.geo50k.lastEditDate).toLocaleDateString());
}

// Static page text + direction. The map stays LTR (Leaflet doesn't support RTL layout).
function applyLanguage() {
  const t = T();
  document.documentElement.lang = prefs.lang;
  document.documentElement.dir = t.dir;
  $('map').dir = 'ltr';
  document.querySelector('.bar .sub').textContent = t.appSub;
  $('btn-locate').textContent = state.tracking ? t.tracking : t.myLocation;
  $('coord-go').textContent = t.go;
  $('coord-input').setAttribute('aria-label', t.coordsLabel);
  $('coord-input').placeholder = t.searchPlaceholder;
  $('btn-lang').textContent = t.langToggle;
  $('btn-lang').title = t.langToggleTitle;
  $('footer-summary').textContent = t.footerSummary;
  if (state.map) renderMapDownload();
  updateNet();
  setDataDate();
}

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
  el.textContent = navigator.onLine ? T().online : T().offline;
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
  // Hebrew guide text is optional: the app still works (in English) if it fails to load.
  const formationsHe = await getJson('data/formations.he.json').catch((err) => {
    console.warn('[geoformation] Hebrew guide unavailable', err.message);
    return null;
  });
  const raw = Object.fromEntries(LAYER_FILES.map((n, i) => [n, geojsons[i]]));
  const layers = Object.fromEntries(LAYER_FILES.map((n) => [n, buildIndex(raw[n])]));
  console.info('[geoformation] data loaded', { ms: Math.round(performance.now() - t0), counts: Object.fromEntries(LAYER_FILES.map((n) => [n, raw[n].features.length])), fetchedAt: meta.fetchedAt });
  return { raw, layers, styles, meta, guide: { formations, formationsHe, symbolMap } };
}

function fillFor(layerId, code) {
  return state.styles[layerId]?.values?.[code]?.color ?? '#ccc';
}

// Canvas renderer that erases its drawing wherever `mask()` paints. Used so the 1:200k geology only
// shows where the 1:50k map has no polygon (issue #2). Relies on Leaflet 1.9.4 internals (_draw, _parts),
// which is fine because Leaflet is vendored at that version.
const MaskedCanvas = L.Canvas.extend({
  _draw() {
    L.Canvas.prototype._draw.call(this);
    if (!this.options.mask) return;
    const ctx = this._ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    this.options.mask(ctx);
    ctx.restore();
  },
});

// GSI fault classes: dashed where GSI dashes them (concealed, inferred, single side).
const FAULT_DASHED = new Set(['esriSLSDash']);
const DIP_MIN_ZOOM = 12;

function dipIcon({ diptype, azimuth, dip }) {
  // GSI symbols drawn north-up then rotated by azimuth (dip direction), as GSI's renderer does.
  const t = Number(diptype);
  const rot = (((Number(azimuth) || 0) % 360) + 360) % 360; // GSI has values like 500.5 and -70
  let glyph;
  if (t === 5 || t === 2) glyph = '<path d="M-6 0H6M0 -6V6"/>'; // horizontal bed
  else if (t === 4) glyph = '<path d="M0 -9V9M-3 0H3"/>'; // vertical bed
  else if (t === 1 || t === 3) glyph = '<path d="M-8 0H8M0 0V-7"/><path d="M-2.5 -4.5a2.5 2.5 0 0 1 5 0" fill="none"/>'; // overturned
  else glyph = '<path d="M-8 0H8M0 0V-6"/>'; // inclined bed
  const label = t === 5 || t === 2 || t === 4 || !(dip > 0) ? '' : `<span class="dip-label">${dip}</span>`;
  return L.divIcon({
    className: 'dip-icon',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<svg viewBox="-12 -12 24 24" width="24" height="24" style="transform:rotate(${rot}deg)"><g stroke="#111" stroke-width="1.8" stroke-linecap="square">${glyph}</g></svg>${label}`,
  });
}

function initMap(raw) {
  const map = L.map('map', { preferCanvas: true, zoomControl: true }).setView([31.4, 35.0], 8);
  // Panes, bottom to top: 1:200k geology (masked) < 1:50k geology < 1:50k faults < active faults < dips.
  [['geo200k', 380], ['geo50k', 390], ['hillshade', 395], ['contours', 400], ['faults', 410], ['activeFaults', 420], ['dips', 610]].forEach(([n, z]) => {
    map.createPane(n).style.zIndex = z;
  });
  map.getPane('dips').style.pointerEvents = 'none';
  map.getPane('hillshade').classList.add('hillshade-pane');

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
  // Vector map of Israel from OpenStreetMap (Protomaps build), bundled in the Android app or downloaded: works with no connection.
  // Its place names follow the app language, so it is rebuilt when the language changes.
  const offlineMap = () => {
    const lang = prefs.lang === 'he' ? 'he' : 'en';
    const layer = protomapsL.leafletLayer({
      url: state.offlineMap, flavor: 'light', lang, maxDataZoom: 14,
      attribution: '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>',
    });
    layer.geoLang = lang;
    return layer;
  };
  if (state.offlineMap) bases['Offline map (Israel)'] = offlineMap();
  (bases[prefs.base] ?? bases[state.offlineMap ? 'Offline map (Israel)' : 'Street map']).addTo(map);
  map.on('baselayerchange', (e) => {
    prefs.base = idOfLabel(e.name);
    savePrefs();
    console.info('[geoformation] base map', e.name);
  });

  // ---- geology: one scale at a time (issue #2) ----
  const built = new Map(); // 1:50k index entry -> Leaflet layer (only polygons in view)
  const r50 = L.canvas({ padding: 0.3, pane: 'geo50k' });
  const r200 = new MaskedCanvas({
    padding: 0.3,
    pane: 'geo200k',
    mask: (ctx) => {
      // Erase 1:200k wherever a 1:50k polygon is drawn; holes stay, so 1:200k shows through real gaps.
      for (const group of built.values()) {
        group.eachLayer((poly) => {
          if (!poly._parts?.length) return;
          ctx.beginPath();
          for (const ring of poly._parts) ring.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.fill('evenodd');
        });
      }
    },
  });
  const geo200k = L.geoJSON(raw.geo200k, {
    renderer: r200, interactive: false,
    style: (f) => ({ fillColor: fillFor('geo200k', f.properties.code), fillOpacity: prefs.geoOpacity, color: '#666', weight: 0.3 }),
  });
  const faults200k = L.geoJSON(raw.faults200k, {
    renderer: r200, interactive: false, style: { color: '#111', weight: 1, opacity: 0.9 },
  });
  const geo50k = L.layerGroup();
  const style50k = (f) => ({ fillColor: fillFor('geo50k', f.properties.code_geo50), fillOpacity: prefs.geoOpacity, color: '#444', weight: 0.4 });
  const sync50k = () => {
    const visible = new Set();
    if (map.hasLayer(geo50k) && map.getZoom() >= MIN_ZOOM_50K) {
      const b = map.getBounds().pad(0.25);
      for (const entry of state.layers.geo50k) {
        const [minX, minY, maxX, maxY] = entry.bbox;
        if (maxX < b.getWest() || minX > b.getEast() || maxY < b.getSouth() || minY > b.getNorth()) continue;
        visible.add(entry);
        if (!built.has(entry)) built.set(entry, L.geoJSON(entry.feature, { renderer: r50, interactive: false, style: style50k }));
        geo50k.addLayer(built.get(entry));
      }
    }
    for (const [entry, layer] of built) {
      if (visible.has(entry)) continue;
      geo50k.removeLayer(layer);
      built.delete(entry); // free memory; rebuilt cheaply if panned back
    }
    // The mask depends on which 1:50k polygons exist; repaint 1:200k after they are projected.
    if (r200._map) L.Util.requestAnimFrame(() => r200._redraw());
    scaleLabel?.update();
  };
  const geology = L.layerGroup([geo200k, geo50k]);

  // ---- faults (issue #3) ----
  const faults50k = L.geoJSON(raw.faults50k, {
    pane: 'faults', interactive: false,
    style: (f) => {
      const st = state.styles.faults50k?.values?.[f.properties.fault];
      const major = Number(f.properties.fault) === 10;
      return { color: '#111', weight: major ? 2.2 : 1.3, opacity: 0.9, dashArray: FAULT_DASHED.has(st?.style) ? '5 4' : null };
    },
  });
  const faults = L.layerGroup([faults200k]); // 1:50k faults join from zoom MIN_ZOOM_50K, like the geology
  const syncFaults = () => {
    const want = map.hasLayer(faults) && map.getZoom() >= MIN_ZOOM_50K;
    if (want && !faults.hasLayer(faults50k)) faults.addLayer(faults50k);
    if (!want && faults.hasLayer(faults50k)) faults.removeLayer(faults50k);
  };
  const activeFaults = L.geoJSON(raw.activeFaults, {
    pane: 'activeFaults', interactive: false,
    style: (f) => ({ color: '#d62828', weight: 3, opacity: 0.95, dashArray: f.properties.activity === 'Active' ? null : '7 5' }),
  });

  // ---- dip & strike (issue #4): only in view, from zoom DIP_MIN_ZOOM ----
  const dips = L.layerGroup();
  const dipMarkers = new Map();
  const syncDips = () => {
    const show = map.hasLayer(dips) && map.getZoom() >= DIP_MIN_ZOOM;
    const b = map.getBounds().pad(0.2);
    const keep = new Set();
    if (show) {
      for (const f of raw.dips.features) {
        const [lon, lat] = f.geometry.coordinates;
        if (!b.contains([lat, lon])) continue;
        keep.add(f);
        if (!dipMarkers.has(f)) {
          const m = L.marker([lat, lon], { icon: dipIcon(f.properties), pane: 'dips', interactive: false, keyboard: false });
          dipMarkers.set(f, m);
          dips.addLayer(m);
        }
      }
    }
    for (const [f, m] of dipMarkers) {
      if (keep.has(f)) continue;
      dips.removeLayer(m);
      dipMarkers.delete(f);
    }
  };

  // ---- hillshade from the offline elevation grid: works without a connection ----
  const HillshadeLayer = L.GridLayer.extend({
    createTile(coords) {
      const tile = L.DomUtil.create('canvas');
      tile.width = tile.height = 256;
      if (state.shade) tile.getContext('2d').putImageData(new ImageData(renderTile(state.shade, state.dem, coords.z, coords.x, coords.y), 256, 256), 0, 0);
      return tile;
    },
  });
  const hillshade = new HillshadeLayer({ pane: 'hillshade', maxNativeZoom: 14, maxZoom: 19, minZoom: 7 });
  hillshade.on('add', () => startHillshade(() => hillshade.redraw()));

  // ---- contour lines from the same grid: 20 m, every 100 m bold and labelled (50 m at zoom 12, where 20 m crowds) ----
  const ContourLayer = L.GridLayer.extend({
    createTile(coords) {
      const tile = L.DomUtil.create('canvas');
      const px = Math.min(2, window.devicePixelRatio || 1);
      tile.width = tile.height = 256 * px;
      if (state.dem) drawContours(tile.getContext('2d'), px, coords);
      return tile;
    },
  });
  const contours = new ContourLayer({ pane: 'contours', minZoom: 12, maxZoom: 19 });
  contours.on('add', () => { if (!state.dem) demWaiters.push(() => contours.redraw()); });

  const sheets = L.geoJSON(raw.sheets, {
    interactive: false, style: { fill: false, color: '#5b3a1e', weight: 1.5, dashArray: '4 4' },
  });

  const overlays = {
    Geology: geology,
    Faults: faults,
    'Active faults (GSI 2025)': activeFaults,
    'Dip & strike (zoom in)': dips,
    'Hillshade (offline)': hillshade,
    'Contours 20 m (offline)': contours,
    'Sheet outlines': sheets,
  };
  const defaults = { Geology: true, Faults: true, 'Active faults (GSI 2025)': true, 'Dip & strike (zoom in)': true, 'Hillshade (offline)': true, 'Contours 20 m (offline)': true, 'Sheet outlines': false };
  prefs.overlays = { ...defaults, ...prefs.overlays };
  for (const [name, layer] of Object.entries(overlays)) if (prefs.overlays[name]) layer.addTo(map);
  const onOverlay = (on) => (e) => {
    const id = idOfLabel(e.name);
    prefs.overlays[id] = on;
    savePrefs();
    console.info('[geoformation] overlay', id, on);
    syncAll();
  };
  map.on('overlayadd', onOverlay(true));
  map.on('overlayremove', onOverlay(false));
  // Layer names are stable ids (also the saved-prefs keys); the control shows them translated.
  state.relabelLayers = () => {
    const old = bases['Offline map (Israel)'];
    if (old && old.geoLang !== (prefs.lang === 'he' ? 'he' : 'en')) {
      bases['Offline map (Israel)'] = offlineMap();
      if (map.hasLayer(old)) { map.removeLayer(old); bases['Offline map (Israel)'].addTo(map); }
    }
    state.layerControl?.remove();
    const tr = (obj) => Object.fromEntries(Object.entries(obj).map(([id, layer]) => [T().layers[id] ?? id, layer]));
    state.layerControl = L.control.layers(tr(bases), tr(overlays), { collapsed: true }).addTo(map);
  };
  state.relabelLayers();
  const switchBase = (id) => {
    for (const layer of Object.values(bases)) map.removeLayer(layer);
    bases[id].addTo(map);
    prefs.base = id;
    savePrefs();
    state.relabelLayers();
  };
  state.showOfflineMap = () => { bases['Offline map (Israel)'] = offlineMap(); switchBase('Offline map (Israel)'); };
  state.hideOfflineMap = () => {
    const old = bases['Offline map (Israel)'];
    const shown = old && map.hasLayer(old);
    delete bases['Offline map (Israel)'];
    if (shown) { map.removeLayer(old); switchBase('Street map'); } else state.relabelLayers();
  };

  // Geology transparency + which scale is showing.
  let scaleLabel;
  const opacity = L.control({ position: 'bottomleft' });
  opacity.onAdd = () => {
    const div = L.DomUtil.create('div', 'leaflet-bar opacity-ctl');
    div.innerHTML = `<label title="${esc(T().geologyOpacity)}">🪨 <span class="scale-tag"></span> <input type="range" min="0" max="1" step="0.05" value="${prefs.geoOpacity}" aria-label="Geology opacity"></label>`;
    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);
    div.querySelector('input').addEventListener('input', (e) => {
      prefs.geoOpacity = Number(e.target.value);
      geo200k.setStyle({ fillOpacity: prefs.geoOpacity });
      for (const layer of built.values()) layer.setStyle({ fillOpacity: prefs.geoOpacity });
    });
    div.querySelector('input').addEventListener('change', savePrefs);
    scaleLabel = { update: () => (div.querySelector('.scale-tag').textContent = map.getZoom() >= MIN_ZOOM_50K ? '1:50k' : '1:200k') };
    return div;
  };
  opacity.addTo(map);
  scaleLabel.update();
  L.control.scale({ imperial: false }).addTo(map);
  // The result card changes height and shrinks the map; Leaflet must re-measure or the view drifts off-centre.
  new ResizeObserver(() => map.invalidateSize()).observe(document.getElementById('map'));

  const syncAll = () => {
    sync50k();
    syncFaults();
    syncDips();
  };
  map.on('moveend', syncAll);
  syncAll();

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

function identifyAt(lat, lon, { accuracyM = 0, source = 'manual', pan = false, keepPeek = false } = {}) {
  if (!keepPeek) state.peek = null;
  if (!inIsraelBBox(lat, lon)) {
    console.warn('[geoformation] outside Israel', { lat, lon, source });
    showMessage(esc(T().outside(lat.toFixed(4), lon.toFixed(4))), 'error');
    return;
  }
  if (source !== 'gps') setPickMarker(lat, lon);
  if (pan) state.map.setView([lat, lon], Math.max(state.map.getZoom(), 13));
  state.lastQuery = { lat, lon, accuracyM, source };

  const r = identify(state.layers, state.guide, lat, lon, { accuracyM });
  r.faults = faultsNear(state.layers, lat, lon, prefs.faultRadiusM, { has50k: !!r.unit50k });
  r.elevation = state.dem ? { m: elevationAt(state.dem, lat, lon), resM: Math.round(demResolutionM(state.dem, lat)) } : null;
  r.gpsAltitude = source === 'gps' ? state.gpsAltitude : null;
  const unit = r.unit50k ?? r.unit200k;
  console.info('[geoformation] identify', { source, lat, lon, accuracyM, scale: r.scale, symbol: unit?.symbol, formations: r.formationKeys, elevation: r.elevation?.m, nearby: r.nearby.length, faults: r.faults.mapped.length, activeFaults: r.faults.active.length, faultRadiusM: prefs.faultRadiusM, ms: r.ms });
  if (r.scale === '1:200,000') console.warn('[geoformation] no 1:50k coverage, used 1:200k', { lat, lon });
  if (unit && (!r.formations.length || r.missingKeys.length)) console.warn('[geoformation] missing guide entry', { symbol: unit.symbol, name: unit.name_eng, missing: r.missingKeys });
  r.formations = localiseFormations(r.formationKeys);
  const column = columnAt(r, lat, lon);
  const peek = column && state.peek !== null ? peekUnit(column, state.peek) : null;
  resultEl.innerHTML = renderResult(r, { styles: state.styles, online: navigator.onLine, accuracyM: source === 'gps' ? accuracyM : null, lang: prefs.lang, column, peek });
  centreColumn();
}

// ---- stratigraphic column ----
const keysOf = (layer, code) => state.guide.symbolMap[layer]?.[code] ?? [];
function guideAge(layer, code) {
  for (const k of keysOf(layer, code)) if (state.guide.formations[k]?.age_ma) return state.guide.formations[k].age_ma;
  return null;
}

// Column for a lookup: the 1:50k sheet's GSI legend, or (outside 1:50k coverage) 1:200k units on the sheet.
function columnAt(r, lat, lon) {
  let units, currentId, scale, sheet;
  if (r.unit50k) {
    units = state.columns[r.unit50k.mapcode];
    currentId = r.unit50k.code_geo50;
    scale = '1:50,000';
    sheet = r.unit50k.mapcode;
  } else if (r.unit200k) {
    const sheetF = featuresAt(state.layers.sheets, lon, lat)[0];
    if (!sheetF) return null;
    sheet = sheetF.properties.mapcode;
    if (!state.columns200k.has(sheet)) state.columns200k.set(sheet, column200k(state.layers.geo200k, sheetF, (code) => guideAge('geo200k', code)));
    units = state.columns200k.get(sheet);
    currentId = r.unit200k.code;
    scale = '1:200,000';
  }
  if (!units?.length) return null;
  const layer = scale === '1:200,000' ? 'geo200k' : 'geo50k';
  const withAge = units.map((u) => ({ ...u, age: localiseFormations(keysOf(layer, u.id))[0]?.age ?? null }));
  return { ...columnFor(withAge, currentId), scale, sheet };
}

function peekUnit(column, id) {
  const u = column.units.find((x) => x.id === id);
  if (!u) return null;
  const layer = column.scale === '1:200,000' ? 'geo200k' : 'geo50k';
  const name = prefs.lang === 'he' ? (u.name_heb?.trim() || u.name_eng) : u.name_eng;
  return { id, name, formations: localiseFormations(keysOf(layer, id)) };
}

// Keep the highlighted unit in view by scrolling the strip itself, not the page.
function centreColumn() {
  const strip = resultEl.querySelector('.strat');
  const cur = strip?.querySelector('button.peek') ?? strip?.querySelector('button.here');
  if (cur) strip.scrollTop += cur.getBoundingClientRect().top - strip.getBoundingClientRect().top - strip.clientHeight / 2 + cur.offsetHeight / 2;
}

resultEl.addEventListener('click', (e) => {
  const unitBtn = e.target.closest('[data-unit-id]');
  const back = e.target.closest('[data-unit-back]');
  if (!unitBtn && !back) return;
  const id = unitBtn ? Number(unitBtn.dataset.unitId) : null;
  // Tapping your own unit (or "back") returns to it.
  state.peek = unitBtn && !unitBtn.classList.contains('here') ? id : null;
  console.info('[geoformation] column unit', state.peek ?? 'back');
  const q = state.lastQuery;
  if (!q) return;
  identifyAt(q.lat, q.lon, { accuracyM: q.accuracyM, source: q.source, keepPeek: true });
  // The description is lower in the card; bring it into view (the strip is sticky, it stays put).
  const target = resultEl.querySelector('.viewing') ?? resultEl.querySelector('.details h3:last-of-type');
  if (target) resultEl.scrollTop += target.getBoundingClientRect().top - resultEl.getBoundingClientRect().top - 8;
});

// Fault search radius selector lives inside the result card (re-rendered each lookup).
resultEl.addEventListener('change', (e) => {
  if (!e.target.matches('select[data-fault-radius]')) return;
  prefs.faultRadiusM = Number(e.target.value);
  savePrefs();
  const q = state.lastQuery;
  if (q) identifyAt(q.lat, q.lon, { accuracyM: q.accuracyM, source: q.source, keepPeek: true });
});

$('btn-lang').addEventListener('click', () => {
  prefs.lang = prefs.lang === 'he' ? 'en' : 'he';
  savePrefs();
  console.info('[geoformation] language', prefs.lang);
  applyLanguage();
  state.relabelLayers?.();
  const q = state.lastQuery;
  if (q) identifyAt(q.lat, q.lon, { accuracyM: q.accuracyM, source: q.source, keepPeek: true });
  else if (state.layers) showMessage(esc(T().hint));
});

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
    1: T().gpsDenied,
    2: T().gpsUnavailable,
    3: T().gpsTimeout,
  }[err.code] ?? err.message;
  console.warn('[geoformation] GPS error', { code: err.code, message: err.message });
  if (err.code !== 3) {
    stopTracking();
    showMessage(esc(msg), 'error');
  } else banner(msg);
}

function startTracking() {
  if (!('geolocation' in navigator)) {
    showMessage(esc(T().noGps), 'error');
    return;
  }
  state.tracking = true;
  state.follow = true;
  state.lastFix = null;
  $('btn-locate').setAttribute('aria-pressed', 'true');
  $('btn-locate').textContent = T().tracking;
  showMessage(esc(T().locating));
  state.watchId = navigator.geolocation.watchPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  console.info('[geoformation] tracking started');
}

function stopTracking() {
  if (state.watchId !== null) navigator.geolocation.clearWatch(state.watchId);
  state.watchId = null;
  state.tracking = false;
  $('btn-locate').setAttribute('aria-pressed', 'false');
  $('btn-locate').textContent = T().myLocation;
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

$('coord-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('coord-input').value;
  const c = parseCoords(text);
  if (c) {
    hidePlaces();
    stopFollow();
    identifyAt(c.lat, c.lon, { source: 'typed', pan: true });
    return;
  }
  // Not coordinates: go to the top place match.
  const [first] = searchPlaces(await placeIndex(), text, 1);
  if (first) goToPlace(first);
  else showMessage(esc(/\d/.test(text) ? T().badCoords : T().noPlace(text.trim())), 'error');
});

// ---- place search: offline list of names from the map, loaded on first use ----
let placesPromise = null;
function placeIndex() {
  placesPromise ??= getJson('data/places.json')
    .then((rows) => { console.info('[geoformation] places loaded', { n: rows.length }); return indexPlaces(rows); })
    .catch((err) => { console.warn('[geoformation] places failed', err.message); placesPromise = null; return []; });
  return placesPromise;
}
const PLACE_ICON = { town: '🏘️', peak: '⛰️', water: '💧', nature: '🌳', site: '🏛️', trail: '🥾' };
let placeResults = [];
function hidePlaces() {
  $('place-list').hidden = true;
  $('coord-input').setAttribute('aria-expanded', 'false');
}
function goToPlace(p) {
  hidePlaces();
  $('coord-input').value = (prefs.lang === 'he' ? p.he || p.en : p.en || p.he);
  $('coord-input').blur();
  console.info('[geoformation] place chosen', { name: p.he || p.en, group: p.group });
  stopFollow();
  identifyAt(p.lat, p.lon, { source: 'typed' });
  // After the result card opens: it shortens the map, which would leave the place off-centre.
  requestAnimationFrame(() => { state.map.invalidateSize(); state.map.setView([p.lat, p.lon], zoomFor(p.group)); });
}
async function showPlaces() {
  const text = $('coord-input').value;
  if (parseCoords(text) || text.trim().length < 2) return hidePlaces();
  const index = await placeIndex();
  if ($('coord-input').value !== text) return; // typed on while the list loaded
  placeResults = searchPlaces(index, text, 8);
  const list = $('place-list');
  list.innerHTML = placeResults.map((p, i) => {
    const main = prefs.lang === 'he' ? p.he || p.en : p.en || p.he;
    const other = main === p.he ? p.en : p.he;
    const near = prefs.lang === 'he' ? p.nearHe || p.nearEn : p.nearEn || p.nearHe;
    const sub = [other, near && near !== main ? T().near(near) : ''].filter(Boolean).join(' · ');
    return `<li role="option" data-i="${i}"><span class="pi">${PLACE_ICON[p.group] ?? '📍'}</span><span class="pn">${esc(main)}</span>${sub ? `<span class="po">${esc(sub)}</span>` : ''}</li>`;
  }).join('');
  list.hidden = !placeResults.length;
  $('coord-input').setAttribute('aria-expanded', String(!list.hidden));
}
$('coord-input').addEventListener('input', showPlaces);
$('coord-input').addEventListener('focus', () => { placeIndex(); showPlaces(); });
$('coord-input').addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePlaces(); });
// click, not pointerdown: hiding the list mid-tap lets the click through to the map, which then picks another point.
$('place-list').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-i]');
  if (!li) return;
  goToPlace(placeResults[+li.dataset.i]);
});
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#coord-form')) hidePlaces(); });

// ---- freshness vs GSI (online only) ----
async function checkForGsiUpdate(meta) {
  if (!navigator.onLine) return;
  try {
    const live = await getJson(`${GSI}/${meta.layers.geo50k.path}?f=json`);
    const liveEdit = live.editingInfo?.lastEditDate;
    const ours = meta.layers.geo50k.lastEditDate;
    console.info('[geoformation] GSI freshness', { ours, live: liveEdit });
    if (liveEdit && ours && liveEdit > ours) {
      banner(T().gsiUpdated(new Date(liveEdit).toLocaleDateString(), new Date(ours).toLocaleDateString()));
    }
  } catch (err) {
    console.warn('[geoformation] freshness check failed', err.message);
  }
}

// ---- contours: drawn per tile on the main thread (a few ms a tile) ----
function drawContours(ctx, px, { x, y, z }) {
  const interval = z <= 12 ? 50 : 20;
  const lines = contourTile(state.dem, z, x, y, { interval, step: stepFor(state.dem, z) });
  ctx.scale(px, px);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = '#7a4a1e';
  for (const { level, segs } of lines) {
    const index = level % 100 === 0;
    ctx.globalAlpha = index ? 0.9 : 0.7;
    ctx.lineWidth = index ? 1.4 : 0.8;
    ctx.beginPath();
    for (let i = 0; i < segs.length; i += 4) { ctx.moveTo(segs[i], segs[i + 1]); ctx.lineTo(segs[i + 2], segs[i + 3]); }
    ctx.stroke();
  }
  // One label per bold line per tile, on its segment nearest the tile centre, kept off the edges so it is not cut.
  ctx.globalAlpha = 1;
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const placed = [];
  for (const { level, segs } of lines) {
    if (level % 100 !== 0) continue;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < segs.length; i += 4) {
      const mx = (segs[i] + segs[i + 2]) / 2, my = (segs[i + 1] + segs[i + 3]) / 2;
      if (mx < 24 || mx > 232 || my < 12 || my > 244) continue;
      if (placed.some(([px2, py2]) => (mx - px2) ** 2 + (my - py2) ** 2 < 36 ** 2)) continue; // keep labels apart on steep slopes
      const d = (mx - 128) ** 2 + (my - 128) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) continue;
    placed.push([(segs[best] + segs[best + 2]) / 2, (segs[best + 1] + segs[best + 3]) / 2]);
    let ang = Math.atan2(segs[best + 3] - segs[best + 1], segs[best + 2] - segs[best]);
    if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
    ctx.save();
    ctx.translate((segs[best] + segs[best + 2]) / 2, (segs[best + 1] + segs[best + 3]) / 2);
    ctx.rotate(ang);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeText(String(level), 0, 0);
    ctx.fillStyle = '#5b3410';
    ctx.fillText(String(level), 0, 0);
    ctx.restore();
  }
}

// ---- hillshade: computed once in a worker, when the layer is first shown and the grid has loaded ----
let shadeWaiters = null;
function startHillshade(onReady) {
  if (state.shade) return onReady();
  if (shadeWaiters) return shadeWaiters.push(onReady);
  shadeWaiters = [onReady];
  const run = () => {
    const worker = new Worker(new URL('./hillshade-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      state.shade = e.data.shade;
      console.info('[geoformation] hillshade ready', { ms: e.data.ms });
      worker.terminate();
      shadeWaiters.forEach((f) => f());
    };
    worker.onerror = (e) => console.warn('[geoformation] hillshade failed', e.message);
    const { z, x0, y0, w, h, grid } = state.dem;
    worker.postMessage({ z, x0, y0, w, h, grid });
  };
  if (state.dem) run(); else demWaiters.push(run);
}
const demWaiters = [];

// ---- elevation ----
async function loadDem() {
  const t0 = performance.now();
  try {
    // Android's build tools unpack .gz assets, so the app ships dem.bin; the web serves the gzipped file.
    const res = await fetch(NATIVE ? 'data/dem.bin' : 'data/dem.bin.gz');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // Pre-gzipped file (see scripts/fetch-dem.mjs). Inflate only if the server didn't already (gzip magic 1f 8b).
    let buf = await res.arrayBuffer();
    const head = new Uint8Array(buf, 0, 2);
    if (head[0] === 0x1f && head[1] === 0x8b) {
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    state.dem = decodeDem(buf);
    console.info('[geoformation] elevation grid loaded', { ms: Math.round(performance.now() - t0), w: state.dem.w, h: state.dem.h, z: state.dem.z });
    demWaiters.splice(0).forEach((f) => f());
    // A lookup made before the grid arrived has no elevation; redraw it now.
    const q = state.lastQuery;
    if (q) identifyAt(q.lat, q.lon, { accuracyM: q.accuracyM, source: q.source, keepPeek: true });
  } catch (err) {
    console.warn('[geoformation] elevation grid unavailable', err.message);
  }
}

// ---- updates ----
// A new version (new sw.js) installs in the background and takes over. Reload into it right away
// unless the user is looking at a result; then offer a one-tap reload instead.
function registerServiceWorker() {
  if (NATIVE || !('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(
    (reg) => {
      console.info('[geoformation] service worker registered', reg.scope);
      window.addEventListener('online', () => reg.update().catch(() => {}));
    },
    (err) => console.warn('[geoformation] service worker failed', err.message),
  );
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // first install: nothing to switch from
    console.info('[geoformation] new version active');
    if (!state.lastQuery) {
      reloading = true;
      location.reload();
      return;
    }
    const b = $('banner');
    b.innerHTML = `${esc(T().updateReady)} <button type="button" id="btn-reload">${esc(T().reload)}</button>`;
    b.hidden = false;
    $('btn-reload').addEventListener('click', () => location.reload());
  });
}

// ---- offline base map: bundled in the Android app; on the web, downloaded once with the button below the map ----
// The chunks are published as a separate site next to this one, so the app's own repository stays small.
const MAP_MB = 96;
const mapStore = NATIVE || !window.caches ? null : createMapStore({ base: new URL('../geoformation-map/', document.baseURI).href });

function loadScript(src) {
  return new Promise((ok, fail) => {
    const tag = document.createElement('script');
    tag.src = src;
    tag.onload = ok;
    tag.onerror = () => fail(new Error(`${src} did not load`));
    document.head.append(tag);
  });
}

/** What the map renderer reads from: the bundled file's path, a reader of the saved chunks, or null when there is no offline map. */
async function findOfflineMap() {
  try {
    if (NATIVE) {
      const res = await fetch(OFFLINE_MAP, { headers: { Range: 'bytes=0-6' } });
      const head = res.ok ? new TextDecoder().decode((await res.arrayBuffer()).slice(0, 7)) : '';
      if (head !== 'PMTiles') return null;
      await loadScript('vendor/protomaps-leaflet/protomaps-leaflet.js');
      console.info('[geoformation] offline map found', { ranges: res.status === 206 });
      return OFFLINE_MAP;
    }
    const saved = await mapStore?.installed();
    return saved ? await openSavedMap(saved) : null;
  } catch (err) {
    console.warn('[geoformation] offline map unavailable', err.message);
    return null;
  }
}

async function openSavedMap(manifest) {
  if (!window.protomapsL) await loadScript('vendor/protomaps-leaflet/protomaps-leaflet.js');
  if (!window.pmtiles) await loadScript('vendor/pmtiles/pmtiles.js');
  console.info('[geoformation] offline map opened', { version: manifest.version });
  return new pmtiles.PMTiles(mapStore.source(manifest));
}

// mode: offer | progress | paused | failed | noSpace | done | iosFirst | hidden
const mapDl = { mode: 'hidden', saved: 0, total: MAP_MB * 1e6, abort: null };
const mb = (n) => Math.floor(n / 1e6);

function initMapDownload() {
  if (!mapStore) return;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  // On iOS the Home Screen app has its own storage: a map saved in Safari would not be there.
  mapDl.start = ios && !standalone ? 'iosFirst' : 'offer';
  if (!state.offlineMap && !prefs.mapDlDismissed) mapDl.mode = mapDl.start;
  renderMapDownload();
}

function renderMapDownload() {
  if (!mapStore) return;
  const t = T().mapDl;
  const { mode, saved, total } = mapDl;
  const btn = (act, label, cls = '') => `<button type="button" data-act="${act}" class="${cls}">${esc(label)}</button>`;
  const line = (text) => `<span>${esc(text)}</span>`;
  const html = {
    hidden: '',
    offer: btn('download', `⬇️ ${t.offer(MAP_MB)}`, 'primary') + btn('later', t.later),
    progress: line(t.progress(mb(saved), mb(total))) + `<progress max="${total}" value="${saved}"></progress>` + btn('pause', t.cancel),
    paused: line(t.paused(mb(saved), mb(total))) + btn('download', t.resume, 'primary') + btn('later', t.later),
    failed: line(t.failed(mb(saved), mb(total))) + btn('download', t.resume, 'primary') + btn('later', t.later),
    noSpace: line(t.noSpace(MAP_MB)) + btn('later', t.ok),
    done: line(`✓ ${t.done}`) + btn('later', t.ok),
    iosFirst: line(t.iosFirst) + btn('later', t.ok),
  }[mode];
  $('map-dl').innerHTML = html;
  $('map-dl').hidden = !html;
  // The footer keeps the choice reachable after the bar is closed.
  const manage = $('map-manage');
  manage.hidden = false;
  manage.innerHTML = state.offlineMap ? `${line(t.saved(MAP_MB))} ${btn('remove', t.remove)}` : btn('show', `⬇️ ${t.offer(MAP_MB)}`);
}

async function downloadMap() {
  if (mapDl.abort) return;
  const abort = new AbortController();
  mapDl.abort = abort;
  mapDl.mode = 'progress';
  renderMapDownload();
  // Asks the browser not to evict the map when the device runs low on space; it may refuse.
  const persisted = await navigator.storage?.persist?.().catch(() => false);
  console.info('[geoformation] offline map download started', { persisted });
  try {
    const manifest = await mapStore.download({
      signal: abort.signal,
      onProgress: (saved, total) => { Object.assign(mapDl, { saved, total }); if (!abort.signal.aborted) renderMapDownload(); },
    });
    state.offlineMap = await openSavedMap(manifest);
    state.showOfflineMap?.();
    mapDl.mode = 'done';
    console.info('[geoformation] offline map saved', { bytes: manifest.size });
  } catch (err) {
    mapDl.mode = abort.signal.aborted ? 'paused' : err.name === 'QuotaExceededError' ? 'noSpace' : 'failed';
    console.warn('[geoformation] offline map download stopped', mapDl.mode, err.message);
  }
  mapDl.abort = null;
  renderMapDownload();
}

for (const id of ['map-dl', 'map-manage']) {
  $(id).addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'download') downloadMap();
    else if (act === 'pause') mapDl.abort?.abort();
    else if (act === 'show') { if (!mapDl.abort) mapDl.mode = mapDl.start; renderMapDownload(); }
    else if (act === 'later') { mapDl.mode = 'hidden'; prefs.mapDlDismissed = true; savePrefs(); renderMapDownload(); }
    else if (act === 'remove') {
      await mapStore.remove();
      console.info('[geoformation] offline map deleted');
      state.offlineMap = null;
      Object.assign(mapDl, { mode: 'hidden', saved: 0 });
      state.hideOfflineMap?.();
      renderMapDownload();
    }
  });
}

// ---- boot ----
async function main() {
  updateNet();
  window.addEventListener('online', updateNet);
  window.addEventListener('offline', updateNet);
  applyLanguage();
  showMessage(esc(T().loading));
  try {
    const data = await loadData();
    Object.assign(state, { layers: data.layers, guide: data.guide, styles: data.styles, meta: data.meta });
    state.columns = buildSheetColumns(data.raw.geo50k.features, (code) => guideAge('geo50k', code));
    state.columns200k = new Map();
    state.offlineMap = await findOfflineMap();
    state.map = initMap(data.raw);
    initMapDownload();
    setDataDate();
    showMessage(esc(T().hint));
    checkForGsiUpdate(data.meta);
    loadDem(); // not awaited: elevation appears once loaded; geology works without it
  } catch (err) {
    console.error('[geoformation] failed to load data', err);
    showMessage(esc(T().loadFailed(err.message)), 'error');
  }
  registerServiceWorker();
}

main();
