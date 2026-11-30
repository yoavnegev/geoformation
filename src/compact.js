// Compact polygon encoding: integer coords (1e-5 deg ≈ 1 m) stored as deltas per ring.
// ~3x smaller than GeoJSON and gzips well. decode() returns a normal GeoJSON FeatureCollection.

export const SCALE = 1e5;

function encodeRing(ring) {
  const out = new Array(ring.length * 2);
  let px = 0, py = 0;
  ring.forEach(([x, y], i) => {
    const ix = Math.round(x * SCALE), iy = Math.round(y * SCALE);
    out[2 * i] = ix - px;
    out[2 * i + 1] = iy - py;
    px = ix;
    py = iy;
  });
  return out;
}

function decodeRing(flat) {
  const ring = new Array(flat.length / 2);
  let x = 0, y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    ring[i / 2] = [x / SCALE, y / SCALE];
  }
  return ring;
}

/** GeoJSON FeatureCollection (Polygon/MultiPolygon) -> compact object. */
export function encode(fc) {
  return {
    type: 'CompactFC', v: 1, scale: SCALE,
    features: fc.features.map((f) => {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      return { p: f.properties, g: polys.map((poly) => poly.map(encodeRing)) };
    }),
  };
}

/** Compact object -> GeoJSON FeatureCollection. Single-part features come back as Polygon. */
export function decode(c) {
  if (c.type !== 'CompactFC' || c.v !== 1 || c.scale !== SCALE) throw new Error('Unsupported compact data format');
  return {
    type: 'FeatureCollection',
    features: c.features.map(({ p, g }) => {
      const polys = g.map((poly) => poly.map(decodeRing));
      const geometry = polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
      return { type: 'Feature', properties: p, geometry };
    }),
  };
}
