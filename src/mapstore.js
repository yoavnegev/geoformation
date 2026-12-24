// The downloadable offline map (web only): israel.pmtiles in chunks, kept in Cache Storage.
// Chunks let an interrupted download resume, and keep each read small on a phone.
export const MAP_CACHE = 'geoformation-map'; // not 'geoformation-app-*': sw.js deletes old versions of those

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * `base`: URL of the folder with map.json { version, size, chunkSize, chunks: [sha256...] } and <version>/<n>.bin.
 * `caches` and `fetch` are injectable for tests.
 */
export function createMapStore({ base, caches = globalThis.caches, fetch = globalThis.fetch.bind(globalThis) }) {
  const manifestKey = new URL('installed.json', base).href; // written last: its presence means every chunk was saved
  const chunkUrl = (m, i) => new URL(`${m.version}/${String(i).padStart(3, '0')}.bin`, base).href;
  const chunkLength = (m, i) => Math.min(m.chunkSize, m.size - i * m.chunkSize);

  /** The saved manifest, or null when there is no complete map (never downloaded, or the browser evicted part of it). */
  async function installed() {
    const cache = await caches.open(MAP_CACHE);
    const hit = await cache.match(manifestKey);
    if (!hit) return null;
    const m = await hit.json();
    const have = new Set((await cache.keys()).map((r) => r.url));
    return m.chunks.every((_, i) => have.has(chunkUrl(m, i))) ? m : null;
  }

  /** Downloads what is missing; safe to call again after a failure. onProgress(savedBytes, totalBytes). */
  async function download({ onProgress = () => {}, signal } = {}) {
    const res = await fetch(new URL('map.json', base).href, { cache: 'no-store', signal });
    if (!res.ok) throw new Error(`map.json: HTTP ${res.status}`);
    const m = await res.json();
    const cache = await caches.open(MAP_CACHE);
    const wanted = new Set(m.chunks.map((_, i) => chunkUrl(m, i)));
    const have = new Set((await cache.keys()).map((r) => r.url));
    let saved = 0;
    for (let i = 0; i < m.chunks.length; i++) if (have.has(chunkUrl(m, i))) saved += chunkLength(m, i);
    onProgress(saved, m.size);
    for (let i = 0; i < m.chunks.length; i++) {
      const url = chunkUrl(m, i);
      if (have.has(url)) continue;
      signal?.throwIfAborted();
      // no-store: the browser's own cache would keep a second copy.
      const part = await fetch(url, { cache: 'no-store', signal });
      if (!part.ok) throw new Error(`map part ${i}: HTTP ${part.status}`);
      const buf = await part.arrayBuffer();
      if (hex(await crypto.subtle.digest('SHA-256', buf)) !== m.chunks[i]) throw new Error(`map part ${i} is damaged`);
      signal?.throwIfAborted();
      await cache.put(url, new Response(buf));
      saved += buf.byteLength;
      onProgress(saved, m.size);
    }
    await cache.put(manifestKey, new Response(JSON.stringify(m)));
    for (const r of await cache.keys()) if (!wanted.has(r.url) && r.url !== manifestKey) await cache.delete(r); // older map
    return m;
  }

  const remove = () => caches.delete(MAP_CACHE);

  /** A pmtiles.js Source reading the saved chunks. Keeps the last few in memory: neighbouring tiles share chunks. */
  function source(m, keep = 4) {
    const recent = new Map();
    const chunk = (i) => {
      let p = recent.get(i);
      if (p) recent.delete(i);
      else {
        p = caches.open(MAP_CACHE).then((c) => c.match(chunkUrl(m, i))).then((r) => {
          if (!r) throw new Error(`offline map part ${i} is missing`);
          return r.arrayBuffer();
        });
        p.catch(() => recent.delete(i));
      }
      recent.set(i, p);
      if (recent.size > keep) recent.delete(recent.keys().next().value);
      return p;
    };
    return {
      getKey: () => `geoformation-map-${m.version}`,
      async getBytes(offset, length) {
        const end = Math.min(offset + length, m.size);
        const out = new Uint8Array(Math.max(0, end - offset));
        for (let at = offset; at < end;) {
          const i = Math.floor(at / m.chunkSize);
          const from = at - i * m.chunkSize;
          const part = new Uint8Array(await chunk(i), from, Math.min(chunkLength(m, i) - from, end - at));
          out.set(part, at - offset);
          at += part.length;
        }
        return { data: out.buffer };
      },
    };
  }

  return { installed, download, remove, source };
}
