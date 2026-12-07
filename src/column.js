// Stratigraphic column for a lookup: the units of the GSI sheet the point is on, young (top) to old.
// Order comes from GSI's own legend order (`ordercode` in the 1:50k data). Pure, no DOM.
import { buildIndex, featuresAt } from './lookup.js';

// ordercode >= 8800: ruins, mining waste, landslides, slope material, loose gravel — not stratigraphy.
export const NON_STRAT_MIN = 8800;

const mid = (ageMa) => (Array.isArray(ageMa) && ageMa.length === 2 ? (ageMa[0] + ageMa[1]) / 2 : null);

/**
 * Builds { mapcode: [unit] } from 1:50k features. Each unit appears once, sorted by GSI ordercode.
 * Units with no ordercode (0) are slotted in by guide age (ageOf(code_geo50) -> [old, young] Ma);
 * units with neither go to the bottom.
 */
export function buildSheetColumns(features, ageOf = () => null) {
  const bySheet = new Map();
  for (const { properties: p } of features) {
    if (!p.mapcode || p.ordercode >= NON_STRAT_MIN) continue;
    if (!bySheet.has(p.mapcode)) bySheet.set(p.mapcode, new Map());
    bySheet.get(p.mapcode).set(p.code_geo50, p);
  }
  const out = {};
  for (const [sheet, units] of bySheet) {
    const known = [...units.values()].filter((u) => u.ordercode > 0).sort((a, b) => a.ordercode - b.ordercode);
    const keyed = known.map((u) => ({ u, key: u.ordercode }));
    for (const u of units.values()) {
      if (u.ordercode > 0) continue;
      const m = mid(ageOf(u.code_geo50));
      // Before the first known unit that is older than this one.
      const older = m === null ? null : known.find((k) => (mid(ageOf(k.code_geo50)) ?? -1) > m);
      keyed.push({ u, key: m === null ? Infinity : older ? older.ordercode - 0.5 : (known.at(-1)?.ordercode ?? 0) + 0.5 });
    }
    out[sheet] = keyed.sort((a, b) => a.key - b.key).map(({ u }) => unit50k(u));
  }
  return out;
}

const unit50k = (p) => ({ scale: '1:50,000', id: p.code_geo50, symbol: p.symbol, name_eng: p.name_eng, name_heb: p.name_heb });

/**
 * 1:200k column for a point outside 1:50k coverage: 1:200k units with a vertex inside the sheet,
 * ordered by guide age (midpoint), then by GSI code. Non-stratigraphic units (landslide) are dropped.
 */
export function column200k(geo200kIndex, sheetFeature, ageOf = () => null, skip = new Set(['ls'])) {
  const sheet = buildIndex({ features: [sheetFeature] });
  const [minX, minY, maxX, maxY] = sheet[0].bbox;
  const units = new Map();
  for (const { feature, bbox } of geo200kIndex) {
    const p = feature.properties;
    if (units.has(p.code) || skip.has(p.symbol)) continue;
    if (bbox[2] < minX || bbox[0] > maxX || bbox[3] < minY || bbox[1] > maxY) continue;
    const g = feature.geometry;
    const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
    if (rings.some((ring) => ring.some(([x, y]) => featuresAt(sheet, x, y).length))) units.set(p.code, p);
  }
  return [...units.values()]
    .map((p) => ({ p, m: mid(ageOf(p.code)) }))
    .sort((a, b) => (a.m ?? Infinity) - (b.m ?? Infinity) || a.p.code - b.p.code)
    .map(({ p }) => ({ scale: '1:200,000', id: p.code, symbol: p.symbol, name_eng: p.name_eng, name_heb: p.name_heb }));
}

/** Column + position of the looked-up unit. index is -1 when the unit isn't part of the column. */
export function columnFor(units, currentId) {
  return { units, index: units.findIndex((u) => u.id === currentId) };
}

/**
 * Short display name for the strip: drops 'Formation'/'Fm.'/'תצורת', keeps the first unit of
 * composites ("Hazeva Fm.; Hordos Fm." -> "Hazeva") and drops trailing ages in brackets.
 */
export function shortName(name) {
  return (name ?? '')
    .split(/;| - \(|,|\s\(/)[0]
    .replace(/^\s*(תצורות|תצורת|חבורת|חבורות)\s+/, '')
    .replace(/\s+(Fm\.|Formation|fms\.|Fms\.|Gr\.|Group|Mbr\.)(?=\s|$)/g, '')
    .trim();
}
