// Offline place-name search over data/places.json (built by scripts/build-places.mjs). Pure, no DOM.
// Row: [hebrew, english, group, lat, lon, rank, nearHebrew, nearEnglish]; lower rank = more prominent.

/** Folds case, Hebrew vowel marks, quotes and dashes, so 'Ma'ale' finds 'Maale' and 'בה"ד' finds 'בהד'. */
export function normalize(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-֑ͯ-ׇ]/g, '')
    .replace(/['"`׳״’‘“”]/g, '')
    .replace(/[-‐–—_.,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Prepares rows for search once: normalized Hebrew and English names. */
export function indexPlaces(rows) {
  return rows.map((r) => ({ he: r[0], en: r[1], group: r[2], lat: r[3], lon: r[4], rank: r[5], nearHe: r[6] || '', nearEn: r[7] || '', keys: [normalize(r[0]), normalize(r[1])] }));
}

// 0: the name starts with the query; 1: a word in it does; 2: it contains the query; -1: no match.
function matchScore(key, q) {
  if (!key) return -1;
  if (key.startsWith(q)) return 0;
  if (key.includes(' ' + q)) return 1;
  return key.includes(q) ? 2 : -1;
}

/** Best matches for `query`: by how well the name matches and how prominent the place is, then shorter names. */
export function searchPlaces(index, query, limit = 8) {
  const q = normalize(query);
  if (q.length < 2) return [];
  const hits = [];
  for (const p of index) {
    const scores = p.keys.map((k) => matchScore(k, q)).filter((s) => s >= 0);
    if (!scores.length) continue;
    const len = Math.min(...p.keys.filter(Boolean).map((k) => k.length));
    hits.push({ p, s: Math.min(...scores), len });
  }
  // Match quality and prominence together, so Mount Meron comes before a small 'Meron path'.
  const weight = (h) => h.s * 1.5 + h.p.rank;
  hits.sort((a, b) => weight(a) - weight(b) || a.len - b.len);
  // The same name in the same group close by is shown once (e.g. a trail mapped as several paths).
  const out = [];
  for (const { p } of hits) {
    if (out.some((o) => o.group === p.group && (o.he || o.en) === (p.he || p.en) && Math.abs(o.lat - p.lat) + Math.abs(o.lon - p.lon) < 0.05)) continue;
    out.push(p);
    if (out.length === limit) break;
  }
  return out;
}

/** Map zoom to show a place at: whole town, closer for a peak or site. */
export function zoomFor(group) {
  return { town: 14, peak: 15, site: 16, trail: 15, water: 14, nature: 14 }[group] ?? 14;
}
