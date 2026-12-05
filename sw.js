// Offline support: precache app + data, stale-while-revalidate for them, cache-first for viewed map tiles.
const VERSION = 'v7';
const APP_CACHE = `geoformation-app-${VERSION}`;
const TILE_CACHE = 'geoformation-tiles';
const MAX_TILES = 3000; // shared by all base maps; oldest evicted first
const TILE_HOSTS = ['tile.openstreetmap.org', 'israelhiking.osm.org.il', 'server.arcgisonline.com'];

const PRECACHE = [
  './', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'src/app.js', 'src/app.css', 'src/lookup.js', 'src/geo.js', 'src/render.js', 'src/compact.js', 'src/dem.js', 'src/i18n.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png', 'vendor/leaflet/images/marker-shadow.png',
  'data/geo50k.json', 'data/geo200k.json', 'data/sheets.json', 'data/groups.json', 'data/litho.json', 'data/hydro.json',
  'data/faults50k.json', 'data/faults200k.json', 'data/activeFaults.json', 'data/dips.json',
  'data/styles.json', 'data/meta.json', 'data/formations.json', 'data/formations.he.json', 'data/symbol-map.json', 'data/dem.bin.gz',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then((c) => c.addAll(PRECACHE))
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

  // Stale-while-revalidate: instant offline, picks up new data on the next load.
  event.respondWith(
    caches.open(APP_CACHE).then(async (cache) => {
      const hit = await cache.match(event.request, { ignoreSearch: true });
      const network = fetch(event.request)
        .then((res) => {
          if (res.ok) cache.put(event.request, res.clone());
          return res;
        })
        .catch(() => null);
      if (hit) {
        event.waitUntil(network);
        return hit;
      }
      return (await network) ?? new Response('Offline and not cached', { status: 503 });
    }),
  );
});
