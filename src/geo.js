// Coordinate parsing and coverage checks. Pure, no DOM.

// Generous box around Israel incl. Golan and Eilat; finer "no data" comes from the polygons.
export const ISRAEL_BBOX = { minLat: 29.4, maxLat: 33.45, minLon: 34.2, maxLon: 35.95 };

export function inIsraelBBox(lat, lon) {
  return lat >= ISRAEL_BBOX.minLat && lat <= ISRAEL_BBOX.maxLat && lon >= ISRAEL_BBOX.minLon && lon <= ISRAEL_BBOX.maxLon;
}

// DMS component: 31°46'05.9"N, N31°46.1'. Requires the degree sign so "31.7 35.2" stays decimal.
const DMS = /([NSEW])?\s*(-?\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′]\s*)?(?:(\d+(?:\.\d+)?)\s*["″]\s*)?([NSEW])?/gi;
// Decimal component with optional hemisphere letter: 31.7683, N31.7683, 35.2E
const DEC = /([NSEW])?\s*(-?\d+(?:\.\d+)?)\s*([NSEW])?/gi;

function toDecimal([, pre, d, min, sec, post]) {
  let v = Math.abs(parseFloat(d)) + (min ? parseFloat(min) / 60 : 0) + (sec ? parseFloat(sec) / 3600 : 0);
  const hemi = (pre || post || '').toUpperCase();
  if (d.startsWith('-') || hemi === 'S' || hemi === 'W') v = -v;
  return { value: v, hemi };
}
function toDecimalSimple([, pre, d, post]) {
  return toDecimal([null, pre, d, undefined, undefined, post]);
}

/**
 * Parses "lat, lon" in decimal or DMS. Returns {lat, lon} or null.
 * If hemispheres are given (E/N) they decide the order; otherwise lat comes first.
 */
export function parseCoords(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim().replace(/,/g, ' ');
  const parts = s.includes('°') ? [...s.matchAll(DMS)].map(toDecimal) : [...s.matchAll(DEC)].map(toDecimalSimple);
  if (parts.length !== 2) return null;
  let [a, b] = parts;
  if (a.hemi === 'E' || a.hemi === 'W' || b.hemi === 'N' || b.hemi === 'S') [a, b] = [b, a];
  const lat = a.value;
  const lon = b.value;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/**
 * Coordinates from a page URL's query string, so other sites can link to a spot:
 * ?ll=31.7683,35.2137 or ?lat=31.7683&lon=35.2137. Returns {lat, lon} or null.
 */
export function coordsFromSearch(search) {
  const q = new URLSearchParams(search);
  const ll = q.get('ll') ?? (q.has('lat') && q.has('lon') ? `${q.get('lat')},${q.get('lon')}` : null);
  return ll === null ? null : parseCoords(ll);
}
