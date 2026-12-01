// Compact geometry encoding: integer coords (1e-5 deg ≈ 1 m) stored as deltas per ring/line.
// ~3x smaller than GeoJSON and gzips well. decode() returns a normal GeoJSON FeatureCollection.
// v1: polygons only. v2 adds `kind`: 'polygon' | 'line' | 'point'. decode() reads both, so a phone
// holding a mix of old and new cached files during an update still works.

export const SCALE = 1e5;

function encodePath(path) {
  const out = new Array(path.length * 2);
  let px = 0, py = 0;
  path.forEach(([x, y], i) => {
    const ix = Math.round(x * SCALE), iy = Math.round(y * SCALE);
    out[2 * i] = ix - px;
    out[2 * i + 1] = iy - py;
    px = ix;
    py = iy;
  });
  return out;
}

function decodePath(flat) {
  const path = new Array(flat.length / 2);
  let x = 0, y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    path[i / 2] = [x / SCALE, y / SCALE];
  }
  return path;
}

const KIND = { Polygon: 'polygon', MultiPolygon: 'polygon', LineString: 'line', MultiLineString: 'line', Point: 'point' };

/** GeoJSON FeatureCollection (one geometry family) -> compact object. */
export function encode(fc) {
  const kinds = new Set(fc.features.map((f) => KIND[f.geometry.type]));
  if (kinds.size !== 1 || kinds.has(undefined)) throw new Error(`encode: need one supported geometry family, got ${[...kinds]}`);
  const [kind] = kinds;
  return {
    type: 'CompactFC', v: 2, kind, scale: SCALE,
    features: fc.features.map((f) => {
      const g = f.geometry;
      let parts;
      if (kind === 'polygon') parts = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((poly) => poly.map(encodePath));
      else if (kind === 'line') parts = (g.type === 'LineString' ? [g.coordinates] : g.coordinates).map(encodePath);
      else parts = [Math.round(g.coordinates[0] * SCALE), Math.round(g.coordinates[1] * SCALE)];
      return { p: f.properties, g: parts };
    }),
  };
}

/** Compact object -> GeoJSON FeatureCollection. Single-part features come back as Polygon / LineString. */
export function decode(c) {
  if (c.type !== 'CompactFC' || c.scale !== SCALE || ![1, 2].includes(c.v)) throw new Error('Unsupported compact data format');
  const kind = c.v === 1 ? 'polygon' : c.kind;
  return {
    type: 'FeatureCollection',
    features: c.features.map(({ p, g }) => {
      let geometry;
      if (kind === 'polygon') {
        const polys = g.map((poly) => poly.map(decodePath));
        geometry = polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
      } else if (kind === 'line') {
        const lines = g.map(decodePath);
        geometry = lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines };
      } else if (kind === 'point') {
        geometry = { type: 'Point', coordinates: [g[0] / SCALE, g[1] / SCALE] };
      } else throw new Error(`Unsupported geometry kind ${kind}`);
      return { type: 'Feature', properties: p, geometry };
    }),
  };
}
