import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createMapStore, MAP_CACHE } from '../src/mapstore.js';

const base = 'https://example.test/map/';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const bytes = Uint8Array.from({ length: 25 }, (_, i) => i);
const manifest = (version = 'v1') => ({ version, size: 25, chunkSize: 10, chunks: [0, 10, 20].map((a) => sha(bytes.subarray(a, a + 10))) });

function fakeCaches() {
  const all = new Map();
  return {
    all,
    async open(name) {
      if (!all.has(name)) all.set(name, new Map());
      const m = all.get(name);
      return {
        match: async (u) => m.get(u.url ?? u)?.clone(), put: async (u, r) => void m.set(u, r),
        keys: async () => [...m.keys()].map((url) => ({ url })), delete: async (r) => m.delete(r.url ?? r),
      };
    },
    delete: async (name) => all.delete(name),
  };
}
function server({ m = manifest(), fail = () => false } = {}) {
  const seen = [];
  const fetch = async (url) => {
    seen.push(url.slice(base.length));
    if (fail(url)) throw new TypeError('network');
    if (url.endsWith('map.json')) return Response.json(m);
    const i = Number(url.match(/(\d+)\.bin$/)[1]);
    return new Response(bytes.slice(i * 10, i * 10 + 10));
  };
  return { fetch, seen };
}

test('downloads every part, reports progress, and reads ranges across parts', async () => {
  const caches = fakeCaches();
  const store = createMapStore({ base, caches, fetch: server().fetch });
  assert.equal(await store.installed(), null);
  const progress = [];
  const m = await store.download({ onProgress: (a) => progress.push(a) });
  assert.deepEqual(progress, [0, 10, 20, 25]);
  assert.equal((await store.installed()).version, 'v1');
  const src = store.source(m, 1);
  const read = async (o, l) => [...new Uint8Array((await src.getBytes(o, l)).data)];
  assert.deepEqual(await read(8, 14), [...bytes.subarray(8, 22)]);
  assert.deepEqual(await read(20, 100), [...bytes.subarray(20)], 'a range past the end is cut');
  assert.deepEqual(await read(0, 1), [0]);
});

test('an interrupted download is not installed, and resumes with the missing parts only', async () => {
  const caches = fakeCaches();
  await assert.rejects(createMapStore({ base, caches, fetch: server({ fail: (u) => u.endsWith('002.bin') }).fetch }).download(), /network/);
  const s = server();
  const store = createMapStore({ base, caches, fetch: s.fetch });
  assert.equal(await store.installed(), null);
  await store.download();
  assert.deepEqual(s.seen, ['map.json', 'v1/002.bin']);
  assert.ok(await store.installed());
});

test('a damaged part is refused, and an evicted part means not installed', async () => {
  const caches = fakeCaches();
  const bad = { ...manifest(), chunks: ['00', ...manifest().chunks.slice(1)] };
  await assert.rejects(createMapStore({ base, caches, fetch: server({ m: bad }).fetch }).download(), /damaged/);
  const store = createMapStore({ base, caches, fetch: server().fetch });
  await store.download();
  caches.all.get(MAP_CACHE).delete(`${base}v1/001.bin`);
  assert.equal(await store.installed(), null);
});

test('a new version replaces the old one; remove and cancel work', async () => {
  const caches = fakeCaches();
  await createMapStore({ base, caches, fetch: server().fetch }).download();
  const store = createMapStore({ base, caches, fetch: server({ m: manifest('v2') }).fetch });
  await store.download();
  assert.ok([...caches.all.get(MAP_CACHE).keys()].every((u) => !u.includes('/v1/')));
  await store.remove();
  assert.equal(await store.installed(), null);
  const ac = new AbortController(); ac.abort();
  await assert.rejects(store.download({ signal: ac.signal }), { name: 'AbortError' });
});
