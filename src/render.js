// Builds the result card HTML from an identify() result. Pure: no DOM, testable in node.

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const row = (label, value) => (value === null || value === undefined || value === '' ? '' : `<dt>${esc(label)}</dt><dd>${value}</dd>`);
const he = (text) => (text ? `<span class="he" lang="he">${esc(text)}</span>` : '');

function styleOf(styles, layer, code) {
  return styles?.[layer]?.values?.[code] ?? null;
}

// Strips the "CODE , " prefix GSI puts in derivative labels: "LDM , Limestone and dolostone".
export function cleanLabel(label) {
  return label ? label.replace(/^\s*[\w.]+\s*,\s*/, '').trim() : null;
}

function ageMa(a) {
  if (!Array.isArray(a) || a.length !== 2) return null;
  const f = (x) => (x >= 10 ? Math.round(x) : x);
  return `${f(a[0])}–${f(a[1])} Ma`;
}

function guideEntry(f, showName) {
  const sources = (f.sources ?? []).map(esc).join('; ');
  return `
    ${showName ? `<h4>${esc(f.name_en)} ${he(f.name_he)}</h4>` : ''}
    <dl>
      ${row('Age', f.age ? esc(f.age) + (ageMa(f.age_ma) ? ` <span class="muted">(${ageMa(f.age_ma)})</span>` : '') : null)}
      ${row('Group', esc(f.group))}
      ${row('Rock types', esc(f.lithology))}
      ${row('Thickness', esc(f.thickness_m))}
      ${row('Fossils', esc(f.fossils))}
      ${row('Environment', esc(f.environment))}
      ${row('Type locality', esc(f.type_locality))}
      ${row('Notes', esc(f.notes))}
    </dl>
    ${sources ? `<p class="cite">Sources: ${sources}</p>` : ''}`;
}

function guideSection(formations) {
  if (!formations.length) return `<h3>Formation guide</h3><p class="muted">No description for this unit yet.</p>`;
  const badge = `<span class="badge" title="Summary of published stratigraphy, not GSI data. Not yet reviewed.">unverified</span>`;
  return `<h3>Formation guide ${badge}</h3>${formations.map((f) => guideEntry(f, formations.length > 1)).join('')}`;
}

export const FAULT_RADII_M = [250, 500, 1000, 2000, 5000];
const km = (m) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);
// Direction is meaningless when you're standing on the fault.
const where = (h) => (h.distanceM < 20 ? 'you are on it' : `${km(h.distanceM)} ${h.compass}`);
// GSI legend typo fix for display.
const faultLabel = (s) => (s === 'Conceale fault' ? 'Concealed fault' : s);

export function faultsSection(f, styles) {
  if (!f) return '';
  const options = FAULT_RADII_M.map((m) => `<option value="${m}"${m === f.radiusM ? ' selected' : ''}>${km(m)}</option>`).join('');
  const mapped = f.mapped.map((h) => {
    const type = h.fault !== undefined ? styles?.faults50k?.values?.[h.fault]?.label ?? 'Fault (unclassified)' : h.name_eng ?? 'Fault';
    return `<li>${esc(faultLabel(type))} <span class="muted">· ${where(h)}</span></li>`;
  });
  const active = f.active.map((h) => `<li class="active-fault">⚠ ${esc(h.activity === 'Active' ? 'Active fault' : 'Potentially active fault')}${h.fault_name ? `: <b>${esc(h.fault_name)}</b>` : ''} <span class="muted">· ${where(h)}</span>${h.source ? `<div class="cite">${esc(h.source)}</div>` : ''}</li>`);
  const none = !mapped.length && !active.length ? `<p class="muted">No mapped faults within ${km(f.radiusM)}.</p>` : '';
  return `
    <h3>Faults within <select data-fault-radius aria-label="Fault search radius">${options}</select> <span class="badge ok">${esc(f.scale)}</span></h3>
    ${none}${active.length ? `<ul class="faults">${active.join('')}</ul>` : ''}${mapped.length ? `<ul class="faults">${mapped.join('')}</ul>` : ''}`;
}

export function elevationLine(r) {
  const e = r.elevation?.m;
  const g = r.gpsAltitude;
  if (e === null || e === undefined) {
    return g ? `<p class="elev">⛰ GPS altitude <b>${g.m} m</b>${g.accM ? ` ± ${g.accM} m` : ''}</p>` : '';
  }
  const gps = g ? ` · GPS ${g.m} m${g.accM ? ` ± ${g.accM}` : ''}` : '';
  return `<p class="elev" title="From a ${r.elevation.resM} m terrain grid (AWS Terrain Tiles, SRTM-based). Sharp peaks read lower.">⛰ Elevation <b>${e} m</b> <span class="muted">(terrain model, ~${r.elevation.resM} m grid${gps})</span></p>`;
}

/**
 * @param r  identify() result
 * @param ctx { styles, online, accuracyM }
 */
export function renderResult(r, { styles, online = true, accuracyM = null } = {}) {
  const coords = `${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}${accuracyM ? ` ± ${Math.round(accuracyM)} m` : ''}`;
  if (!r.scale) {
    return `<p class="error">No mapped geology at this point (sea, outside coverage, or a gap in the map).</p><p class="coords">${esc(coords)}</p>`;
  }
  const unit = r.unit50k ?? r.unit200k;
  const f = r.formations.length === 1 ? r.formations[0] : null;
  const color = r.unit50k
    ? styleOf(styles, 'geo50k', r.unit50k.code_geo50)?.color
    : styleOf(styles, 'geo200k', r.unit200k.code)?.color;
  const title = f?.name_en ?? unit.name_eng;
  const titleHe = f?.name_he ?? unit.name_heb;
  const group = cleanLabel(styleOf(styles, 'groups', r.group)?.label);
  const litho = cleanLabel(styleOf(styles, 'litho', r.litho)?.label);
  // Hydro labels are "P Permeable" (code, space, label) — no comma.
  const hydro = styleOf(styles, 'hydro', r.hydro)?.label?.trim().replace(/^\S+\s+/, '') ?? null;
  // Cite a 1:50k sheet only when the answer came from it; in 1:50k gaps the data is the 1:200k map.
  const s = r.unit50k ? r.sheet : null;

  const nearby = r.nearby.length
    ? `<h3>Also within GPS error</h3><ul class="nearby">${r.nearby
        .map((n) => `<li><span class="chip">${esc(n.symbol)}</span> ${esc(n.name_eng)} <span class="muted">~${n.distanceM} m</span></li>`)
        .join('')}</ul>`
    : '';

  const links = s && online
    ? `<p class="cite">${s.legend ? `<a href="${esc(s.legend)}" target="_blank" rel="noopener">Sheet legend</a>` : ''}${s.mapdown ? ` · <a href="${esc(s.mapdown)}" target="_blank" rel="noopener">Download sheet</a>` : ''}</p>`
    : '';

  return `
    <div class="title">
      <span class="chip" style="background:${esc(color ?? '#eee')}">${esc(unit.symbol)}</span>
      <h2>${esc(title)}</h2>
    </div>
    <p class="subtitle">${he(titleHe)}</p>
    ${elevationLine(r)}

    <h3>Mapped by GSI <span class="badge ok">${esc(r.scale)}</span></h3>
    <dl>
      ${r.unit50k ? row('Map unit', `${esc(r.unit50k.name_eng)} ${he(r.unit50k.name_heb)}`) : ''}
      ${row(r.unit50k ? '1:200k unit' : 'Map unit', r.unit200k ? `${esc(r.unit200k.name_eng)}` : null)}
      ${row('Rock group (1:200k)', group ? esc(group) : null)}
      ${row('Rock class (1:200k)', litho ? esc(litho) : null)}
      ${row('Permeability (1:200k)', hydro ? esc(hydro) : null)}
      ${row('Sheet', s ? `${esc(s.mapcode)} ${esc(s.mapname_en)} ${he(s.mapname_he)}` : null)}
    </dl>
    ${s ? `<p class="cite">${esc(s.referencee)}</p><p class="cite he" lang="he">${esc(s.referenceh)}</p>` : ''}
    ${links}
    ${nearby}
    ${faultsSection(r.faults, styles)}
    ${guideSection(r.formations)}
    <p class="coords">${esc(coords)} · lookup ${r.ms} ms</p>`;
}
