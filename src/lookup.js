// Offline point-in-polygon lookup over GSI GeoJSON layers. Pure, no DOM.

const M_PER_DEG_LAT = 111_320;
export const MAX_NEARBY_M = 200;

function ringsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return geometry.coordinates;
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat();
  return [];
}

function bboxOf(geometry) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of ringsOf(geometry)) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return [minX, minY, maxX, maxY];
}

/** Builds a bbox index over a FeatureCollection. */
export function buildIndex(fc) {
  return fc.features.map((feature) => ({ feature, bbox: bboxOf(feature.geometry) }));
}

/**
 * Even-odd ray casting over every ring, so holes and multipolygons work without
 * tracking ring roles. A point exactly on an edge may land on either side.
 */
export function pointInGeometry(lon, lat, geometry) {
  let inside = false;
  for (const ring of ringsOf(geometry)) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

const inBbox = ([minX, minY, maxX, maxY], lon, lat, padX = 0, padY = 0) =>
  lon >= minX - padX && lon <= maxX + padX && lat >= minY - padY && lat <= maxY + padY;

/** Features containing the point. */
export function featuresAt(index, lon, lat) {
  const out = [];
  for (const { feature, bbox } of index) {
    if (inBbox(bbox, lon, lat) && pointInGeometry(lon, lat, feature.geometry)) out.push(feature);
  }
  return out;
}

// Distance in metres from point to segment, in a local equirectangular frame (fine at <1 km).
function segDistM(lon, lat, [x1, y1], [x2, y2], kx) {
  const ax = (x1 - lon) * kx, ay = (y1 - lat) * M_PER_DEG_LAT;
  const bx = (x2 - lon) * kx, by = (y2 - lat) * M_PER_DEG_LAT;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Distance in metres from the point to the nearest edge of the geometry. */
export function distanceToEdgeM(lon, lat, geometry) {
  const kx = M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const ring of ringsOf(geometry)) {
    for (let i = 1; i < ring.length; i++) {
      const d = segDistM(lon, lat, ring[i - 1], ring[i], kx);
      if (d < best) best = d;
    }
  }
  return best;
}

/** Features not containing the point but within radiusM of it, nearest first. */
export function featuresNear(index, lon, lat, radiusM) {
  if (!(radiusM > 0)) return [];
  const padY = radiusM / M_PER_DEG_LAT;
  const padX = radiusM / (M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  const out = [];
  for (const { feature, bbox } of index) {
    if (!inBbox(bbox, lon, lat, padX, padY)) continue;
    if (pointInGeometry(lon, lat, feature.geometry)) continue;
    const d = distanceToEdgeM(lon, lat, feature.geometry);
    if (d <= radiusM) out.push({ feature, distanceM: Math.round(d) });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
}

const props = (fs) => fs[0]?.properties ?? null;

/**
 * Resolves guide entry keys for a mapped unit, by GSI legend code: 1:50k first, then 1:200k.
 * A unit can map to several formations ("Mor & Nizzana fms.").
 * symbolMap = { geo50k: {code_geo50: [key]}, geo200k: {code: [key]} }.
 */
export function resolveFormationKeys(symbolMap, unit50k, unit200k) {
  const k50 = unit50k ? symbolMap.geo50k?.[unit50k.code_geo50] : null;
  if (k50?.length) return k50;
  const k200 = unit200k ? symbolMap.geo200k?.[unit200k.code] : null;
  return k200?.length ? k200 : [];
}

/**
 * Identifies everything known at a point.
 * layers: { geo50k, geo200k, sheets, groups, litho, hydro } as built by buildIndex().
 * Returns null fields where a layer has no polygon at the point.
 */
export function identify(layers, guide, lat, lon, { accuracyM = 0 } = {}) {
  const t0 = Date.now();
  const unit50k = props(featuresAt(layers.geo50k, lon, lat));
  const unit200k = props(featuresAt(layers.geo200k, lon, lat));
  const keys = resolveFormationKeys(guide.symbolMap, unit50k, unit200k);

  const radius = Math.min(accuracyM, MAX_NEARBY_M);
  const primary = unit50k ? layers.geo50k : layers.geo200k;
  const here = unit50k ?? unit200k;
  const seen = new Set([here?.symbol]);
  const nearby = [];
  for (const { feature, distanceM } of featuresNear(primary, lon, lat, radius)) {
    if (seen.has(feature.properties.symbol)) continue;
    seen.add(feature.properties.symbol);
    nearby.push({ ...feature.properties, distanceM });
  }

  return {
    lat, lon,
    scale: unit50k ? '1:50,000' : unit200k ? '1:200,000' : null,
    unit50k, unit200k,
    sheet: props(featuresAt(layers.sheets, lon, lat)),
    group: props(featuresAt(layers.groups, lon, lat))?.code_gr200 ?? null,
    litho: props(featuresAt(layers.litho, lon, lat))?.code_litho ?? null,
    hydro: props(featuresAt(layers.hydro, lon, lat))?.code_hydro ?? null,
    formationKeys: keys,
    formations: keys.map((k) => guide.formations[k]).filter(Boolean),
    missingKeys: keys.filter((k) => !guide.formations[k]),
    nearby,
    ms: Date.now() - t0,
  };
}
