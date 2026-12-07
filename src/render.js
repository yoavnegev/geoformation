// Builds the result card HTML from an identify() result. Pure: no DOM, testable in node.
import { shortName } from './column.js';
import { STRINGS, FAULT_TYPES, GROUP_HE, LITHO_HE, LITHO_EN_FIX, HYDRO_HE, HYDRO_EN_FIX } from './i18n.js';

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const row = (label, value) => (value === null || value === undefined || value === '' ? '' : `<dt>${esc(label)}</dt><dd>${value}</dd>`);
// Text in the other script keeps its own direction inside the page direction.
const he = (text) => (text ? `<span class="he" lang="he" dir="rtl">${esc(text)}</span>` : '');
const en = (text) => (text ? `<span lang="en" dir="ltr">${esc(text)}</span>` : '');
const ltr = (html) => `<span dir="ltr">${html}</span>`;
// Number isolated LTR (keeps minus signs and ± in place), unit in the page direction: "779 מ׳" reads right in Hebrew.
const qty = (n, unit) => `${ltr(esc(n))} ${esc(unit)}`;
const dist = (m, T) => (m >= 1000 ? qty(m / 1000, T === STRINGS.he ? 'ק״מ' : 'km') : qty(m, T.m));

function styleOf(styles, layer, code) {
  return styles?.[layer]?.values?.[code] ?? null;
}

// Strips the "CODE , " prefix GSI puts in derivative labels: "LDM , Limestone and dolostone".
export function cleanLabel(label) {
  return label ? label.replace(/^\s*[\w.]+\s*,\s*/, '').trim() : null;
}

function ageMa(a, T) {
  if (!Array.isArray(a) || a.length !== 2) return null;
  const f = (x) => (x >= 10 ? Math.round(x) : x);
  return `${f(a[0])}–${f(a[1])} ${T.ma}`;
}

function guideEntry(f, showName, T, lang) {
  const sources = (f.sources ?? []).map(esc).join('; ');
  const heading = lang === 'he' ? `${he(f.name_he ?? f.name_en)} ${f.name_he ? `<span class="muted">${en(f.name_en)}</span>` : ''}` : `${esc(f.name_en)} ${he(f.name_he)}`;
  return `
    ${showName ? `<h4>${heading}</h4>` : ''}
    <dl>
      ${row(T.age, f.age ? esc(f.age) + (ageMa(f.age_ma, T) ? ` <span class="muted">(${ageMa(f.age_ma, T)})</span>` : '') : null)}
      ${row(T.group, esc(f.group))}
      ${row(T.rockTypes, esc(f.lithology))}
      ${row(T.thickness, esc(f.thickness_m))}
      ${row(T.fossils, esc(f.fossils))}
      ${row(T.environment, esc(f.environment))}
      ${row(T.typeLocality, esc(f.type_locality))}
      ${row(T.notes, esc(f.notes))}
    </dl>
    ${sources ? `<p class="cite" dir="ltr">${esc(T.sources)}: ${sources}</p>` : ''}`;
}

function guideSection(formations, T, lang) {
  if (!formations.length) return `<h3>${esc(T.guide)}</h3><p class="muted">${esc(T.noGuide)}</p>`;
  const badge = `<span class="badge" title="${esc(T.unverifiedTitle)}">${esc(T.unverified)}</span>`;
  return `<h3>${esc(T.guide)} ${badge}</h3>${formations.map((f) => guideEntry(f, formations.length > 1, T, lang)).join('')}`;
}

export const FAULT_RADII_M = [250, 500, 1000, 2000, 5000];

export function faultTypeLabel(h, lang = 'en') {
  const code = h.fault ?? h.code;
  return FAULT_TYPES[code]?.[lang] ?? (lang === 'en' ? h.name_eng : null) ?? STRINGS[lang].fault;
}

export function faultsSection(f, styles, lang = 'en') {
  if (!f) return '';
  const T = STRINGS[lang];
  // Direction is meaningless when you're standing on the fault.
  const where = (h) => (h.distanceM < 20 ? esc(T.onIt) : `${dist(h.distanceM, T)} ${esc(T.compass[h.compass] ?? h.compass)}`);
  const options = FAULT_RADII_M.map((m) => `<option value="${m}"${m === f.radiusM ? ' selected' : ''}>${T.km(m)}</option>`).join('');
  const mapped = f.mapped.map((h) => `<li>${esc(faultTypeLabel(h, lang))} <span class="muted">· ${where(h)}</span></li>`);
  const active = f.active.map((h) => `<li class="active-fault">⚠ ${esc(h.activity === 'Active' ? T.activeFault : T.potentiallyActive)}${h.fault_name ? `: <b>${en(h.fault_name)}</b>` : ''} <span class="muted">· ${where(h)}</span>${h.source ? `<div class="cite" dir="ltr">${esc(h.source)}</div>` : ''}</li>`);
  const none = !mapped.length && !active.length ? `<p class="muted">${esc(T.noFaults(f.radiusM))}</p>` : '';
  return `
    <h3>${esc(T.faultsWithin)} <select data-fault-radius aria-label="${esc(T.faultRadiusLabel)}">${options}</select> <span class="badge ok">${esc(f.scale)}</span></h3>
    ${none}${active.length ? `<ul class="faults">${active.join('')}</ul>` : ''}${mapped.length ? `<ul class="faults">${mapped.join('')}</ul>` : ''}`;
}

export function elevationLine(r, lang = 'en') {
  const T = STRINGS[lang];
  const e = r.elevation?.m;
  const g = r.gpsAltitude;
  const m = (v) => qty(v, T.m);
  const pm = (acc) => (acc ? ` ${ltr(`± ${acc}`)} ${esc(T.m)}` : '');
  if (e === null || e === undefined) {
    return g ? `<p class="elev">⛰ ${esc(T.gpsAlt)} <b>${m(g.m)}</b>${pm(g.accM)}</p>` : '';
  }
  const gps = g ? ` · ${T.gps} ${m(g.m)}${pm(g.accM)}` : '';
  return `<p class="elev" title="${esc(T.elevTitle(r.elevation.resM))}">⛰ ${esc(T.elevation)} <b>${m(e)}</b> <span class="muted">(${esc(T.terrainModel(r.elevation.resM))}${gps})</span></p>`;
}

function derivedLabels(r, styles, lang) {
  const groupEn = cleanLabel(styleOf(styles, 'groups', r.group)?.label);
  const lithoEn = LITHO_EN_FIX[r.litho] ?? cleanLabel(styleOf(styles, 'litho', r.litho)?.label);
  // Hydro labels are "P Permeable" (code, space, label) — no comma.
  const hydroEn = HYDRO_EN_FIX[r.hydro] ?? styleOf(styles, 'hydro', r.hydro)?.label?.trim().replace(/^\S+\s+/, '') ?? null;
  if (lang !== 'he') return { group: groupEn, litho: lithoEn, hydro: hydroEn };
  return { group: GROUP_HE[r.group] ?? groupEn, litho: LITHO_HE[r.litho] ?? lithoEn, hydro: HYDRO_HE[r.hydro] ?? hydroEn };
}

/**
 * @param r  identify() result (+ elevation, faults; formations already localised by the caller)
 * @param ctx { styles, online, accuracyM, lang }
 */
// Stratigraphic column strip (issue: show which formations lie above and below).
// column: { units: [{ id, scale, symbol, name_eng, name_heb, age }], index, sheet, scale }; peekId: unit being viewed.
export function columnStrip(column, styles, lang = 'en', peekId = null) {
  if (!column?.units?.length) return '';
  const T = STRINGS[lang];
  const layer = column.scale === '1:200,000' ? 'geo200k' : 'geo50k';
  const rows = column.units.map((u, i) => {
    const name = lang === 'he' ? (u.name_heb?.trim() || u.name_eng) : u.name_eng;
    const cls = [i === column.index ? 'here' : '', u.id === peekId ? 'peek' : ''].join(' ').trim();
    const title = `${name ?? ''}${u.age ? ` — ${u.age}` : ''}`;
    return `<li><button type="button" class="${cls}" data-unit-id="${esc(u.id)}" title="${esc(title)}"${i === column.index ? ' aria-current="true"' : ''}>`
      + `<span class="sw" style="background:${esc(styleOf(styles, layer, u.id)?.color ?? '#eee')}"></span>`
      + `<span class="tx"><span class="sy" dir="ltr">${esc(u.symbol || '—')}</span><span class="nm">${esc(shortName(name))}</span></span></button></li>`;
  });
  return `<aside class="strat" aria-label="${esc(T.columnLabel)}">
    <div class="strat-title">${esc(T.columnTitle(column.sheet, column.scale))}</div>
    <div class="strat-dir">↑ ${esc(T.younger)}</div><ol>${rows.join('')}</ol><div class="strat-dir">↓ ${esc(T.older)}</div></aside>`;
}

/**
 * @param r  identify() result (+ elevation, faults; formations already localised by the caller)
 * @param ctx { styles, online, accuracyM, lang, column, peek }
 *   peek: { id, name, formations } — another unit of the column whose description replaces the guide.
 */
export function renderResult(r, { styles, online = true, accuracyM = null, lang = 'en', column = null, peek = null } = {}) {
  const T = STRINGS[lang];
  const coords = ltr(esc(`${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}${accuracyM ? ` ± ${Math.round(accuracyM)} ${T.m}` : ''}`));
  if (!r.scale) {
    return `<p class="error">${esc(T.noGeology)}</p><p class="coords">${coords}</p>`;
  }
  const unit = r.unit50k ?? r.unit200k;
  const f = r.formations.length === 1 ? r.formations[0] : null;
  const color = r.unit50k
    ? styleOf(styles, 'geo50k', r.unit50k.code_geo50)?.color
    : styleOf(styles, 'geo200k', r.unit200k.code)?.color;
  const nameEn = f?.name_en ?? unit.name_eng;
  const nameHe = f?.name_he ?? unit.name_heb;
  const { group, litho, hydro } = derivedLabels(r, styles, lang);
  // Cite a 1:50k sheet only when the answer came from it; in 1:50k gaps the data is the 1:200k map.
  const s = r.unit50k ? r.sheet : null;
  // Bilingual pair, page language first.
  const pair = (enText, heText) => (lang === 'he' ? `${he(heText)} ${heText && enText ? `<span class="muted">${en(enText)}</span>` : en(enText)}` : `${esc(enText)} ${he(heText)}`);

  const nearby = r.nearby.length
    ? `<h3>${esc(T.alsoNearby)}</h3><ul class="nearby">${r.nearby
        .map((n) => `<li><span class="chip">${esc(n.symbol)}</span> ${esc(lang === 'he' ? n.name_heb || n.name_eng : n.name_eng)} <span class="muted">~${qty(n.distanceM, T.m)}</span></li>`)
        .join('')}</ul>`
    : '';

  const links = s && online
    ? `<p class="cite">${s.legend ? `<a href="${esc(s.legend)}" target="_blank" rel="noopener">${esc(T.sheetLegend)}</a>` : ''}${s.mapdown ? ` · <a href="${esc(s.mapdown)}" target="_blank" rel="noopener">${esc(T.downloadSheet)}</a>` : ''}</p>`
    : '';
  const titleMain = lang === 'he' && nameHe ? he(nameHe) : esc(nameEn);
  const titleSub = lang === 'he' && nameHe ? en(nameEn) : he(nameHe);

  const guide = peek
    ? `<h3>${esc(T.guide)} <span class="badge" title="${esc(T.unverifiedTitle)}">${esc(T.unverified)}</span></h3>
       <div class="viewing">${esc(T.viewing(peek.name))} · <button type="button" class="link" data-unit-back>${esc(T.back(lang === 'he' ? nameHe || nameEn : nameEn))}</button></div>
       ${peek.formations.length ? peek.formations.map((pf) => guideEntry(pf, peek.formations.length > 1, T, lang)).join('') : `<p class="muted">${esc(T.noGuide)}</p>`}`
    : guideSection(r.formations, T, lang);
  const strip = columnStrip(column, styles, lang, peek?.id ?? null);

  return `
    <div class="title">
      <span class="chip" dir="ltr" style="background:${esc(color ?? '#eee')}">${esc(unit.symbol)}</span>
      <h2>${titleMain}</h2>
    </div>
    <p class="subtitle">${titleSub}</p>
    ${elevationLine(r, lang)}
    <div class="${strip ? 'card-body' : ''}">${strip}<div class="details">
    <h3>${esc(T.mappedByGsi)} <span class="badge ok">${esc(r.scale)}</span></h3>
    <dl>
      ${r.unit50k ? row(T.mapUnit, pair(r.unit50k.name_eng, r.unit50k.name_heb)) : ''}
      ${row(r.unit50k ? T.unit200k : T.mapUnit, r.unit200k ? (lang === 'he' && r.unit200k.name_heb ? pair(r.unit200k.name_eng, r.unit200k.name_heb) : esc(r.unit200k.name_eng)) : null)}
      ${row(T.rockGroup, group ? esc(group) : null)}
      ${row(T.rockClass, litho ? esc(litho) : null)}
      ${row(T.permeability, hydro ? esc(hydro) : null)}
      ${row(T.sheet, s ? `${ltr(esc(s.mapcode))} ${pair(s.mapname_en, s.mapname_he)}` : null)}
    </dl>
    ${s ? (lang === 'he' ? `<p class="cite he" lang="he" dir="rtl">${esc(s.referenceh)}</p><p class="cite" dir="ltr">${esc(s.referencee)}</p>` : `<p class="cite">${esc(s.referencee)}</p><p class="cite he" lang="he" dir="rtl">${esc(s.referenceh)}</p>`) : ''}
    ${links}
    ${nearby}
    ${faultsSection(r.faults, styles, lang)}
    ${guide}
    <p class="coords">${coords} · ${esc(T.lookupMs(r.ms))}</p>
    </div></div>`;
}
