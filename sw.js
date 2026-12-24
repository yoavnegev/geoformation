// Offline support. Each VERSION is one complete, consistent copy of the app + data, downloaded fresh
// at install and served only from its own cache: files from different versions are never mixed
// (mixing an old app.js with a new index.html broke loading after the Hebrew release).
// Viewed map tiles are cached separately, cache-first.
const VERSION = 'v14';
const APP_CACHE = `geoformation-app-${VERSION}`;
const TILE_CACHE = 'geoformation-tiles';
const MAX_TILES = 3000; // shared by all base maps; oldest evicted first
const TILE_HOSTS = ['tile.openstreetmap.org', 'israelhiking.osm.org.il', 'server.arcgisonline.com'];

const PRECACHE = [
  './', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'src/app.js', 'src/app.css', 'src/lookup.js', 'src/geo.js', 'src/render.js', 'src/compact.js', 'src/dem.js', 'src/i18n.js', 'src/column.js', 'src/hillshade.js', 'src/hillshade-worker.js', 'src/contours.js', 'src/places.js', 'src/mapstore.js',
  'vendor/protomaps-leaflet/protomaps-leaflet.js', 'vendor/pmtiles/pmtiles.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png', 'vendor/leaflet/images/marker-shadow.png',
  'data/geo50k.json', 'data/geo200k.json', 'data/sheets.json', 'data/groups.json', 'data/litho.json', 'data/hydro.json',
  'data/faults50k.json', 'data/faults200k.json', 'data/activeFaults.json', 'data/dips.json',
  'data/styles.json', 'data/meta.json', 'data/formations.json', 'data/formations.he.json', 'data/symbol-map.json', 'data/dem.bin.gz', 'data/places.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      // cache: 'reload' skips the browser HTTP cache (GitHub Pages allows 10 min), so a new version
      // can't be assembled from copies left over from the previous one.
      .then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => console.info('[sw] precached', PRECACHE.length, 'files', VERSION))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('geoformation-app-') && k !== APP_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trimTiles() {
  const cache = await caches.open(TILE_CACHE);
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(k);
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;

  if (TILE_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const hit = await cache.match(event.request);
        if (hit) return hit;
        try {
          const res = await fetch(event.request);
          if (res.ok || res.type === 'opaque') {
            cache.put(event.request, res.clone());
            trimTiles();
          }
          return res;
        } catch {
          return new Response('', { status: 504 }); // offline, tile never viewed
        }
      }),
    );
    return;
  }

  if (url.origin !== self.location.origin) return; // GSI freshness check etc. go straight to network

  // Cache-first from this version only. Updates arrive as a whole new version (new sw.js), never per file.
  event.respondWith(
    caches.open(APP_CACHE).then(async (cache) => {
      const key = event.request.mode === 'navigate' ? './' : event.request;
      const hit = await cache.match(key, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(event.request);
      } catch {
        return new Response('Offline and not cached', { status: 503 });
      }
    }),
  );
});
