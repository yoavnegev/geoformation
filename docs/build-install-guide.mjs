#!/usr/bin/env node
// Builds docs/install-guide.html and docs/Geoformation-install-guide.pdf (EN + HE, iPhone + Android).
// PDF rendering needs puppeteer-core + Chrome: PUP=/path/to/node_modules node docs/build-install-guide.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const URL_ = 'https://yoavnegev.github.io/geoformation/';
const HOST = 'yoavnegev.github.io';
const APK = 'https://github.com/yoavnegev/geoformation/releases/latest';
const img = (f, type = 'png') => `data:image/${type === 'svg' ? 'svg+xml' : type};base64,${readFileSync(join(DIR, f)).toString('base64')}`;
const ICON = img('../icons/icon-192.png');
const QR = img('img/qr.svg', 'svg');

// ---------- phone illustrations (simplified, not real OS screenshots) ----------
const HL = '#e8590c';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Text helper: in RTL mockups, mirror x and anchor so rows read right-to-left.
const mk = (rtl) => ({
  t: (x, y, s, { size = 7, weight = 400, fill = '#222', anchor = 'start' } = {}) => {
    const X = rtl ? 160 - x : x;
    const A = anchor; // with direction="rtl", SVG start/end already flip
    return `<text x="${X}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${A}"${rtl ? ' direction="rtl"' : ''}>${esc(s)}</text>`;
  },
  x: (x) => (rtl ? 160 - x : x),
});
const ring = (cx, cy, r = 11) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${HL}" stroke-width="2.5"/><circle cx="${cx}" cy="${cy}" r="${r + 5}" fill="none" stroke="${HL}" stroke-width="1" opacity=".45"/>`;
const box = (x, y, w, h) => `<rect x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${h + 4}" rx="6" fill="none" stroke="${HL}" stroke-width="2.5"/>`;
const phone = (inner, { android = false } = {}) => `
<svg viewBox="0 0 160 320" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system, Helvetica, Arial, sans-serif">
  <rect x="1" y="1" width="158" height="318" rx="${android ? 16 : 24}" fill="#1d1d1f"/>
  <clipPath id="scr${android ? 'a' : 'i'}"><rect x="7" y="7" width="146" height="306" rx="${android ? 11 : 18}"/></clipPath>
  <g clip-path="url(#scr${android ? 'a' : 'i'})"><rect x="7" y="7" width="146" height="306" fill="#fff"/>${inner}</g>
  ${android ? '<circle cx="80" cy="13" r="3" fill="#1d1d1f"/>' : '<rect x="58" y="11" width="44" height="11" rx="5.5" fill="#1d1d1f"/>'}
</svg>`;
// Mini app page used as background
const appPage = (top = 24, h = 240) => `
  <rect x="7" y="${top}" width="146" height="16" fill="#5b3a1e"/>
  <text x="14" y="${top + 11}" font-size="7.5" font-weight="700" fill="#fff">Geoformation</text>
  <rect x="7" y="${top + 16}" width="146" height="${h * 0.55}" fill="#b5e48c"/>
  <path d="M7 ${top + 60} Q50 ${top + 40} 80 ${top + 75} T153 ${top + 70} V${top + 16 + h * 0.55} H7Z" fill="#76b041"/>
  <path d="M60 ${top + 16} Q75 ${top + 60} 70 ${top + 16 + h * 0.55} L84 ${top + 16 + h * 0.55} Q88 ${top + 60} 74 ${top + 16}Z" fill="#f2c46b"/>
  <circle cx="78" cy="${top + 80}" r="4" fill="#1a73e8" stroke="#fff" stroke-width="1.5"/>
  <rect x="7" y="${top + 16 + h * 0.55}" width="146" height="${h * 0.45}" fill="#fff"/>
  <rect x="14" y="${top + 24 + h * 0.55}" width="20" height="10" rx="2" fill="#ffd36e" stroke="#555" stroke-width=".5"/>
  <rect x="40" y="${top + 26 + h * 0.55}" width="80" height="6" rx="3" fill="#333"/>
  ${[0, 1, 2, 3].map((i) => `<rect x="14" y="${top + 44 + h * 0.55 + i * 10}" width="${110 - i * 14}" height="4" rx="2" fill="#ccc"/>`).join('')}`;
const dim = '<rect x="7" y="7" width="146" height="306" fill="#000" opacity=".35"/>';
const shareIcon = (cx, cy, c = '#0a84ff') => `<path d="M${cx - 5} ${cy - 2} h-2 v10 h14 v-10 h-2" fill="none" stroke="${c}" stroke-width="1.4"/><path d="M${cx} ${cy + 3} V${cy - 8} M${cx - 3.5} ${cy - 4.5} L${cx} ${cy - 8} L${cx + 3.5} ${cy - 4.5}" fill="none" stroke="${c}" stroke-width="1.4"/>`;
const status = (dark = false) => `<text x="20" y="18" font-size="6" font-weight="600" fill="${dark ? '#fff' : '#000'}">9:41</text>`;

const ios = {
  safari: (L) => phone(`${status()}${appPage(24, 230)}
    <rect x="7" y="258" width="146" height="55" fill="#f2f2f7"/>
    <rect x="16" y="263" width="128" height="16" rx="8" fill="#e3e3e8"/>
    <text x="80" y="274" font-size="6.5" fill="#333" text-anchor="middle">${HOST}</text>
    <path d="M28 293 l-4 4 l4 4" stroke="#0a84ff" fill="none" stroke-width="1.4"/><path d="M52 293 l4 4 l-4 4" stroke="#bbb" fill="none" stroke-width="1.4"/>
    ${shareIcon(80, 297)}
    <rect x="101" y="291" width="10" height="11" rx="1.5" fill="none" stroke="#0a84ff" stroke-width="1.3"/>
    <rect x="126" y="291" width="10" height="10" rx="2" fill="none" stroke="#0a84ff" stroke-width="1.3"/>
    ${ring(80, 296)}`),
  sheet: (L, rtl) => {
    const m = mk(rtl);
    const row = (y, label, icon, hl) => `<rect x="14" y="${y}" width="132" height="17" rx="${hl ? 4 : 0}" fill="#fff"/>${m.t(22, y + 11.5, label, { size: 7, weight: hl ? 700 : 400 })}<g transform="translate(${m.x(132)},${y + 8.5})">${icon}</g>${hl ? box(14, y, 132, 17) : ''}`;
    const plus = '<rect x="-5" y="-5" width="10" height="10" rx="2" fill="none" stroke="#333" stroke-width="1"/><path d="M0 -2.5 V2.5 M-2.5 0 H2.5" stroke="#333" stroke-width="1"/>';
    const plain = '<circle r="3.5" fill="none" stroke="#333" stroke-width="1"/>';
    return phone(`${status()}${appPage(24, 230)}${dim}
      <rect x="7" y="140" width="146" height="175" rx="12" fill="#f2f2f7"/>
      <image href="${ICON}" x="${m.x(rtl ? 34 : 16)}" y="150" width="18" height="18"/>
      ${m.t(40, 158, 'Geoformation', { size: 7.5, weight: 700 })}${m.t(40, 166, HOST, { size: 5.5, fill: '#777' })}
      <rect x="14" y="176" width="132" height="22" rx="5" fill="#fff"/>
      ${[0, 1, 2, 3, 4].map((i) => `<circle cx="${30 + i * 25}" cy="187" r="7" fill="${['#34c759', '#0a84ff', '#ff9f0a', '#5e5ce6', '#ff375f'][i]}"/>`).join('')}
      ${row(206, L.copy, plain)}${row(224, L.fav, plain)}${row(245, L.addHome, plus, true)}${row(266, L.find, plain)}`);
  },
  add: (L, rtl) => {
    const m = mk(rtl);
    return phone(`${status()}<rect x="7" y="7" width="146" height="306" fill="#f2f2f7"/>
      ${m.t(14, 40, L.cancel, { size: 7.5, fill: '#0a84ff' })}
      ${m.t(80, 40, L.addHome, { size: 7.5, weight: 700, anchor: 'middle' })}
      ${m.t(146, 40, L.add, { size: 7.5, weight: 700, fill: '#0a84ff', anchor: 'end' })}
      ${ring(m.x(138), 37, 10)}
      <rect x="14" y="54" width="132" height="44" rx="6" fill="#fff"/>
      <image href="${ICON}" x="${m.x(rtl ? 46 : 20)}" y="61" width="26" height="26"/>
      ${m.t(54, 72, 'Geoformation', { size: 7.5 })}<line x1="${m.x(54)}" y1="76" x2="${m.x(140)}" y2="76" stroke="#ddd" stroke-width=".7"/>
      ${m.t(54, 86, HOST, { size: 5.5, fill: '#888' })}
      <rect x="7" y="210" width="146" height="103" fill="#d1d3d9"/>
      ${[0, 1, 2].map((r) => [...Array(r === 2 ? 7 : 10 - r)].map((_, i) => `<rect x="${(r === 1 ? 17 : r === 2 ? 30 : 10) + i * 14}" y="${218 + r * 22}" width="11" height="16" rx="2" fill="#fff"/>`).join('')).join('')}
      <rect x="45" y="285" width="70" height="16" rx="2" fill="#fff"/>`);
  },
  home: (L, rtl) => homeScreen(L, rtl, false),
  location: (L, rtl) => {
    const m = mk(rtl);
    return phone(`${status(true)}${appPage(24, 230)}${dim}
      <rect x="22" y="110" width="116" height="92" rx="10" fill="#f2f2f7" opacity=".97"/>
      ${wrap(L.iosLocTitle, 26).map((line, i) => `<text x="80" y="${128 + i * 9}" font-size="6.8" font-weight="700" text-anchor="middle"${rtl ? ' direction="rtl"' : ''}>${esc(line)}</text>`).join('')}
      <line x1="22" y1="176" x2="138" y2="176" stroke="#ccc" stroke-width=".6"/><line x1="80" y1="176" x2="80" y2="202" stroke="#ccc" stroke-width=".6"/>
      ${m.t(51, 192, L.dontAllow, { size: 7, fill: '#0a84ff', anchor: 'middle' })}
      ${m.t(109, 192, L.allow, { size: 7, weight: 700, fill: '#0a84ff', anchor: 'middle' })}
      ${box(rtl ? 24 : 82, 178, 54, 22)}`);
  },
};

function wrap(s, n) {
  const words = s.split(' ');
  const lines = [''];
  for (const w of words) {
    if ((lines.at(-1) + ' ' + w).trim().length > n) lines.push(w);
    else lines[lines.length - 1] = (lines.at(-1) + ' ' + w).trim();
  }
  return lines;
}

function homeScreen(L, rtl, android) {
  const cols = 4;
  const apps = [];
  const colours = ['#34c759', '#0a84ff', '#ff9f0a', '#5e5ce6', '#ff375f', '#64d2ff', '#30b0c7', '#ffd60a', '#bf5af2', '#8e8e93', '#ac8e68'];
  for (let i = 0; i < 12; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const x = 18 + c * 33, y = 40 + r * 42;
    if (i === 9) {
      apps.push(`<image href="${ICON}" x="${x}" y="${y}" width="24" height="24"/><text x="${x + 12}" y="${y + 32}" font-size="5" fill="#fff" text-anchor="middle">Geoformation</text>${ring(x + 12, y + 13, 16)}`);
    } else {
      apps.push(`<rect x="${x}" y="${y}" width="24" height="24" rx="${android ? 12 : 6}" fill="${colours[i % colours.length]}"/><rect x="${x + 4}" y="${y + 29}" width="16" height="3" rx="1.5" fill="#fff" opacity=".7"/>`);
    }
  }
  return phone(`<defs><linearGradient id="wp${android ? 'a' : 'i'}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b5876"/><stop offset="1" stop-color="#4e4376"/></linearGradient></defs>
    <rect x="7" y="7" width="146" height="306" fill="url(#wp${android ? 'a' : 'i'})"/>${status(true)}${apps.join('')}
    <rect x="14" y="270" width="132" height="32" rx="${android ? 16 : 12}" fill="#fff" opacity=".25"/>`, { android });
}

const andr = {
  chrome: (L, rtl) => phone(`<rect x="7" y="7" width="146" height="40" fill="#f1f3f4"/>${status()}
    <path d="M17 32 l5 -5 l5 5 v6 h-10z" fill="none" stroke="#555" stroke-width="1.2"/>
    <rect x="33" y="25" width="86" height="15" rx="7.5" fill="#fff"/>
    <text x="40" y="35" font-size="6" fill="#333">${HOST}</text>
    <rect x="124" y="27" width="10" height="10" rx="2" fill="none" stroke="#555" stroke-width="1.1"/><text x="129" y="35" font-size="5.5" fill="#555" text-anchor="middle">1</text>
    <circle cx="145" cy="28" r="1.3" fill="#333"/><circle cx="145" cy="32.5" r="1.3" fill="#333"/><circle cx="145" cy="37" r="1.3" fill="#333"/>
    ${ring(145, 32.5, 8)}
    ${appPage(47, 240)}`, { android: true }),
  menu: (L, rtl) => {
    const m = mk(rtl);
    const items = [L.newTab, L.history, L.downloads, L.install, L.settings];
    return phone(`<rect x="7" y="7" width="146" height="40" fill="#f1f3f4"/>${status()}${appPage(47, 240)}
      <rect x="${rtl ? 9 : 58}" y="20" width="93" height="150" rx="6" fill="#fff" stroke="#ddd" stroke-width=".6"/>
      ${['→', '☆', '⬇', 'ⓘ', '↻'].map((s, i) => `<text x="${(rtl ? 18 : 67) + i * 17}" y="36" font-size="8" fill="#444">${s}</text>`).join('')}
      <line x1="${rtl ? 9 : 58}" y1="44" x2="${rtl ? 102 : 151}" y2="44" stroke="#eee"/>
      ${items.map((s, i) => {
        const y = 58 + i * 22;
        const x = rtl ? 96 : 66;
        const hl = i === 3;
        return `<text x="${x}" y="${y}" font-size="7" font-weight="${hl ? 700 : 400}" fill="#222" text-anchor="start"${rtl ? ' direction="rtl"' : ''}>${esc(s)}</text>${hl ? box(rtl ? 11 : 60, y - 11, 89, 16) : ''}`;
      }).join('')}`, { android: true });
  },
  install: (L, rtl) => {
    const m = mk(rtl);
    return phone(`<rect x="7" y="7" width="146" height="40" fill="#f1f3f4"/>${status()}${appPage(47, 240)}${dim}
      <rect x="17" y="110" width="126" height="92" rx="12" fill="#fff"/>
      ${m.t(28, 128, L.installTitle, { size: 8, weight: 700 })}
      <image href="${ICON}" x="${m.x(rtl ? 50 : 28)}" y="138" width="22" height="22"/>
      ${m.t(56, 148, 'Geoformation', { size: 7, weight: 600 })}${m.t(56, 156, HOST, { size: 5.5, fill: '#777' })}
      <text x="${rtl ? 100 : 70}" y="189" font-size="7" fill="#1a73e8" text-anchor="middle"${rtl ? ' direction="rtl"' : ''}>${esc(L.cancel)}</text>
      <rect x="${rtl ? 34 : 88}" y="178" width="38" height="16" rx="8" fill="#1a73e8"/>
      <text x="${rtl ? 53 : 107}" y="189" font-size="7" font-weight="700" fill="#fff" text-anchor="middle"${rtl ? ' direction="rtl"' : ''}>${esc(L.installBtn)}</text>
      ${box(rtl ? 34 : 88, 178, 38, 16)}`, { android: true });
  },
  home: (L, rtl) => homeScreen(L, rtl, true),
  location: (L, rtl) => {
    const m = mk(rtl);
    return phone(`<rect x="7" y="7" width="146" height="40" fill="#f1f3f4"/>${status()}${appPage(47, 240)}${dim}
      <rect x="17" y="100" width="126" height="112" rx="12" fill="#fff"/>
      <circle cx="80" cy="117" r="6" fill="#e8f0fe"/><path d="M80 113 a3 3 0 0 1 3 3 c0 2.5 -3 5.5 -3 5.5 s-3 -3 -3 -5.5 a3 3 0 0 1 3 -3z" fill="#1a73e8"/>
      ${wrap(L.andLocTitle, 28).map((line, i) => `<text x="80" y="${136 + i * 9}" font-size="6.6" font-weight="600" text-anchor="middle"${rtl ? ' direction="rtl"' : ''}>${esc(line)}</text>`).join('')}
      ${[L.whileVisiting, L.thisTime, L.never].map((s, i) => `<rect x="27" y="${160 + i * 16}" width="106" height="13" rx="6.5" fill="${i === 0 ? '#1a73e8' : '#e8f0fe'}"/><text x="80" y="${169 + i * 16}" font-size="6.3" font-weight="${i === 0 ? 700 : 400}" fill="${i === 0 ? '#fff' : '#1a73e8'}" text-anchor="middle"${rtl ? ' direction="rtl"' : ''}>${esc(s)}</text>`).join('')}
      ${box(27, 160, 106, 13)}`, { android: true });
  },
};

// ---------- copy ----------
const T = {
  en: {
    dir: 'ltr', lang: 'en',
    // mockup labels
    copy: 'Copy', fav: 'Add to Favorites', addHome: 'Add to Home Screen', find: 'Find on Page', cancel: 'Cancel', add: 'Add',
    iosLocTitle: `“${HOST}” Would Like to Use Your Current Location`, dontAllow: "Don't Allow", allow: 'Allow',
    newTab: 'New tab', history: 'History', downloads: 'Downloads', install: 'Install app', settings: 'Settings',
    installTitle: 'Install app?', installBtn: 'Install', andLocTitle: `Allow ${HOST} to know your location?`,
    whileVisiting: 'While visiting the site', thisTime: 'This time', never: 'Never allow',
    // pages
    iphoneTitle: 'Install on iPhone', androidTitle: 'Install on Android', useTitle: 'Using Geoformation',
    open: (b) => `Open <b>${URL_}</b> in <b>${b}</b> (or scan the QR code on the cover).`,
    iosSteps: [
      ['Open the site in Safari', `Open the link in <b>Safari</b> and wait until the map appears. Then tap the <b>Share</b> button <span class="k">□↑</span> at the bottom. On iOS 26, tap <b>•••</b> first, then <b>Share</b>.`],
      ['Add to Home Screen', 'Scroll down the share menu and tap <b>Add to Home Screen</b> <span class="k">⊞</span>. If you don’t see it, tap <b>View More</b> / <b>Edit Actions</b>.'],
      ['Confirm', 'Keep the name <b>Geoformation</b> and tap <b>Add</b> (top right).'],
      ['Open from the Home Screen', 'The app icon now appears on your Home Screen. Always open the app from here; it works like a regular app.'],
      ['Allow location', 'Tap <b>📍 My location</b> and allow access. If you tapped “Don’t Allow”: <i>Settings → Privacy &amp; Security → Location Services → Safari Websites → While Using the App</i>.'],
    ],
    andSteps: [
      ['Open the site in Chrome', 'Open the link in <b>Chrome</b> and wait until the map appears. Tap the <b>⋮</b> menu at the top right. Chrome may also offer an “Install app” bar at the bottom by itself; you can tap that instead.'],
      ['Install app', 'Tap <b>Install app</b>. On some phones it is called <b>Add to Home screen</b>.'],
      ['Confirm', 'Tap <b>Install</b> in the dialog. After a few seconds the app is added to your home screen and app drawer.'],
      ['Open from the home screen', 'Open <b>Geoformation</b> from its icon; it runs full screen like a regular app.'],
      ['Allow location', 'Tap <b>📍 My location</b> and choose <b>While visiting the site</b> (or <b>Allow</b>). If you blocked it: long-press the app icon → <i>App info → Permissions → Location → Allow</i>.'],
    ],
    firstRun: `<b>Before a trip, on Wi-Fi:</b><ol>
      <li>Open the app and wait until the map appears. This saves the whole geological map and the elevation data (about 18&nbsp;MB) on the phone; from then on they work with no reception.</li>
      <li>Tap <b>⬇️ Download the offline map (96&nbsp;MB)</b> under the map. It adds roads, towns and trails of the whole country with no reception. If it stops, tap <b>Continue</b>.</li>
      <li>Open the app on Wi-Fi again shortly before each trip, so it updates, and check that the offline map is still there: phones may delete saved data when space runs low.</li></ol>`,
    note: 'The illustrations are simplified; screens may look slightly different on your phone or system version.',
    use: [
      ['📍 Where am I?', 'Tap <b>📍 My location</b>. A blue dot shows your position on the geological map, and the card below names the formation under your feet. The card updates as you walk; tap the button again to re-center.'],
      ['🔍 Any other place', 'Tap anywhere on the map, or type a name in the search box, in Hebrew or English: towns, peaks, streams, nature reserves, sites and trails. Search works offline. You can also type coordinates such as <b>31.7683, 35.2137</b> (degrees-minutes-seconds also work) and tap <b>Go</b>.'],
      ['🪨 What the card shows', '<b>Mapped by GSI</b> is the official Geological Survey of Israel map: formation, sheet and citation. <b>Faults within</b> lists the nearest faults (choose 250 m to 5 km) with type, distance and direction; active faults come first, in red. <b>Formation guide</b> adds age, rock types, fossils, thickness and environment; it summarises the scientific literature, is marked <b>unverified</b> and has not been checked by a geologist.'],
      ['📚 Stratigraphic column', 'The strip beside the card lists the formations of the map sheet you are on, youngest at the top, in the Geological Survey\'s own legend order. Yours is highlighted. Tap any unit to read its description, and <b>back</b> to return. Where there is no 1:50,000 map, it lists the area\'s 1:200,000 units by age.'],
      ['⛰ Elevation', 'Every result shows the elevation of the point, from a terrain model stored on the phone (~65 m grid), so it also works offline. Sharp peaks read 10–30 m low. While tracking, your phone\'s GPS altitude is shown next to it.'],
    ],
    use2: [
      ['🗺 Map layers', 'The layers button (top right) chooses the background (offline map, street, topographic, satellite or none) and the layers on top: <b>Geology</b>, shown at 1:200,000 when zoomed out and at 1:50,000 when zoomed in (1:200,000 only where 1:50,000 is missing); <b>Faults</b> (dashed = concealed or inferred); <b>Active faults</b> in red; <b>Dip &amp; strike</b> from zoom 12, with the dip angle; <b>Hillshade</b> and <b>Contours</b> (from zoom 12; every 20 m, bold every 100 m), which show the terrain; and <b>sheet outlines</b>. The 🪨 slider makes the geology see-through.'],
      ['🌐 עברית / English', 'The <b>עב / EN</b> button at the top switches the whole app, formation descriptions included, and remembers your choice. The app starts in Hebrew on phones set to Hebrew.'],
      ['📶 Offline', 'Always offline: geology, faults, dip &amp; strike, formation details, the column, place search, elevation, contours, hillshade and GPS. After <b>Download the offline map</b> you also have roads, towns and trails for the whole country. If you closed the bar, the download is at the bottom of the page, under <b>Data source</b>; the map can be deleted there too. On iPhone, download it inside the app opened from the Home Screen, not in Safari. The other backgrounds work offline only for areas you already viewed.'],
      ['🎯 Near a contact', 'If the GPS accuracy is low and you are close to the boundary between two formations, the card also lists the other formations within the error range.'],
      ['🔄 Updates', 'The app updates itself when it has reception. If a bar says a new version is ready, tap <b>Reload</b>.'],
      ['🤖 Android app file (APK), optional', `The same app as one file, with the offline map already inside (115&nbsp;MB). Most people do not need it: the version above updates itself, the file does not. On the phone, open <b>${APK}</b>, tap the <b>.apk</b> file, and when Android asks, allow your browser to install unknown apps. To update, install the newer file over the old one.`],
    ],
    useTitle2: 'Using Geoformation (continued)',
    disclaimer: 'Data: Geological Survey of Israel (GSI), 1:50,000 geological map; 1:200,000 where 1:50,000 is not available. The sheets were compiled by different authors, with different approaches, over the last 50 years, and the map is updated from time to time. Check that you have current information before relying on it. Citation: Geological Survey of Israel. Geological map at 1:50,000, Israel. The app is not an official GSI product and is not for safety or navigation decisions.',
    coverTag: 'What rock am I standing on?',
    coverLead: 'A free app that shows your location on the Geological Survey of Israel map and tells you which geological formation you are standing on, with its age, rock types, fossils and more. <b>Works with no reception.</b>',
    toc: 'Installation and usage in English: pages 2–5 · in Hebrew: pages 6–9',
  },
  he: {
    dir: 'rtl', lang: 'he',
    copy: 'העתקה', fav: 'הוספה למועדפים', addHome: 'הוספה למסך הבית', find: 'חיפוש בעמוד', cancel: 'ביטול', add: 'הוספה',
    iosLocTitle: `‏״${HOST}״ מבקש להשתמש במיקום הנוכחי שלך`, dontAllow: 'אל תאפשר', allow: 'אפשר',
    newTab: 'כרטיסייה חדשה', history: 'היסטוריה', downloads: 'הורדות', install: 'התקנת האפליקציה', settings: 'הגדרות',
    installTitle: 'להתקין את האפליקציה?', installBtn: 'התקנה', andLocTitle: `לאפשר ל-${HOST} לדעת את המיקום שלך?`,
    whileVisiting: 'בזמן הביקור באתר', thisTime: 'רק הפעם', never: 'אף פעם',
    iphoneTitle: 'התקנה באייפון', androidTitle: 'התקנה באנדרואיד', useTitle: 'שימוש באפליקציה',
    iosSteps: [
      ['פותחים את האתר בספארי', 'פותחים את הקישור ב-<b>Safari</b> ומחכים שהמפה תופיע. לוחצים על כפתור <b>השיתוף</b> <span class="k">□↑</span> בתחתית המסך. ב-iOS 26 לוחצים קודם על <b>•••</b> ואז על <b>שיתוף</b>.'],
      ['הוספה למסך הבית', 'גוללים מטה בתפריט השיתוף ולוחצים על <b>הוספה למסך הבית</b> (Add to Home Screen) <span class="k">⊞</span>. אם האפשרות לא מופיעה, לוחצים על <b>עוד</b> / <b>עריכת פעולות</b>.'],
      ['אישור', 'משאירים את השם <b>Geoformation</b> ולוחצים על <b>הוספה</b> (Add) בפינה העליונה.'],
      ['פותחים ממסך הבית', 'סמל האפליקציה מופיע עכשיו במסך הבית. פותחים את האפליקציה תמיד מכאן; היא עובדת כמו אפליקציה רגילה.'],
      ['מאשרים מיקום', 'לוחצים על <b>📍 המיקום שלי</b> ומאשרים גישה. אם נלחץ ״אל תאפשר״: <i>הגדרות ← פרטיות ואבטחה ← שירותי מיקום ← אתרי Safari ← בעת השימוש ביישום</i>.'],
    ],
    andSteps: [
      ['פותחים את האתר בכרום', 'פותחים את הקישור ב-<b>Chrome</b> ומחכים שהמפה תופיע. לוחצים על התפריט <b>⋮</b> בפינה העליונה. לפעמים Chrome מציע לבד פס ״התקנת האפליקציה״ בתחתית המסך; אפשר ללחוץ עליו במקום.'],
      ['התקנת האפליקציה', 'לוחצים על <b>התקנת האפליקציה</b> (Install app). בחלק מהמכשירים האפשרות נקראת <b>הוספה למסך הבית</b> (Add to Home screen).'],
      ['אישור', 'לוחצים על <b>התקנה</b> (Install). אחרי כמה שניות האפליקציה מתווספת למסך הבית ולמגירת האפליקציות.'],
      ['פותחים ממסך הבית', 'פותחים את <b>Geoformation</b> מהסמל שלה; היא נפתחת במסך מלא כמו אפליקציה רגילה.'],
      ['מאשרים מיקום', 'לוחצים על <b>📍 המיקום שלי</b> ובוחרים <b>בזמן הביקור באתר</b> (או <b>אישור</b>). אם נחסם: לחיצה ארוכה על סמל האפליקציה ← <i>פרטי האפליקציה ← הרשאות ← מיקום ← אישור</i>.'],
    ],
    firstRun: `<b>לפני טיול, ב-Wi-Fi:</b><ol>
      <li>פותחים את האפליקציה ומחכים שהמפה תופיע. כך כל המפה הגיאולוגית ונתוני הגובה (כ-18&nbsp;MB) נשמרים בטלפון, ומאותו רגע עובדים גם בלי קליטה.</li>
      <li>לוחצים על <b>⬇️ הורדת המפה ללא רשת (96&nbsp;MB)</b> מתחת למפה. כך יש כבישים, יישובים ושבילים בכל הארץ גם בלי קליטה. אם ההורדה נעצרה, לוחצים על <b>המשך</b>.</li>
      <li>פותחים את האפליקציה שוב ב-Wi-Fi זמן קצר לפני כל טיול, כדי שתתעדכן, ובודקים שהמפה ללא רשת עדיין שמורה: טלפונים עלולים למחוק נתונים כשנגמר המקום.</li></ol>`,
    note: 'האיורים מפושטים; המסכים בטלפון שלכם עשויים להיראות מעט אחרת, בהתאם לדגם ולגרסת המערכת.',
    use: [
      ['📍 איפה אני?', 'לוחצים על <b>📍 המיקום שלי</b>. נקודה כחולה מסמנת את המיקום על המפה הגיאולוגית, והכרטיס למטה מציג את התצורה שעליה אתם עומדים. הכרטיס מתעדכן תוך כדי הליכה; לחיצה נוספת על הכפתור ממרכזת את המפה מחדש.'],
      ['🔍 כל מקום אחר', 'לוחצים על כל מקום במפה, או מקלידים שם בתיבת החיפוש, בעברית או באנגלית: יישובים, פסגות, נחלים, שמורות טבע, אתרים ושבילים. החיפוש עובד גם בלי קליטה. אפשר גם להקליד קואורדינטות כמו <b dir="ltr">31.7683, 35.2137</b> (אפשר גם מעלות-דקות-שניות) ולוחצים <b>הצג</b>.'],
      ['🪨 מה מופיע בכרטיס', '<b>מיפוי המכון הגיאולוגי</b> הוא המידע הרשמי מהמפה של המכון הגיאולוגי לישראל: התצורה, הגיליון והציטוט. <b>העתקים בטווח</b> מציג את ההעתקים הקרובים (בטווח שבוחרים, 250 מ׳ עד 5 ק״מ) עם סוג, מרחק וכיוון; העתקים פעילים מופיעים ראשונים, באדום. <b>מדריך התצורה</b> מוסיף גיל, סוגי סלעים, מאובנים, עובי וסביבת שקיעה; הוא סיכום של הספרות המדעית, מסומן <b>לא מאומת</b> ולא נבדק על ידי גיאולוג.'],
      ['📚 עמודה סטרטיגרפית', 'הפס שליד הכרטיס מציג את התצורות של גיליון המפה שבו אתם נמצאים, הצעירות למעלה, לפי סדר המקרא של המכון הגיאולוגי. התצורה שלכם מודגשת. לחיצה על יחידה מציגה את התיאור שלה, ו<b>חזרה</b> מחזירה לתצורה שלכם. היכן שאין מפה בקנ״מ 1:50,000 מוצגות יחידות 1:200,000 של האזור לפי גיל.'],
      ['⛰ גובה', 'כל תוצאה מציגה את גובה הנקודה, ממודל פני שטח השמור בטלפון (רשת של כ-65 מ׳), ולכן עובד גם בלי קליטה. בפסגות חדות הגובה נמוך ב-10–30 מ׳. בזמן מעקב מוצג לידו גם גובה ה-GPS של הטלפון.'],
    ],
    use2: [
      ['🗺 שכבות מפה', 'כפתור השכבות (בפינה העליונה) בוחר את הרקע (מפה ללא רשת, רחובות, טופוגרפית, לוויין או ללא) ואת השכבות שמעליו: <b>גיאולוגיה</b>, בקנ״מ 1:200,000 בתצוגה רחוקה ובקנ״מ 1:50,000 בהגדלה (1:200,000 רק היכן שאין 1:50,000); <b>העתקים</b> (קו מקווקו = מכוסה או משוער); <b>העתקים פעילים</b> באדום; <b>נטיית שכבות</b> מהגדלה 12, עם זווית הנטייה; <b>הצללת תבליט</b> ו<b>קווי גובה</b> (מהגדלה 12; כל 20 מ׳, קו עבה כל 100 מ׳) שמראים את פני השטח; ו<b>גבולות גיליונות</b>. המחוון 🪨 הופך את הגיאולוגיה לשקופה.'],
      ['🌐 עברית / English', 'הכפתור <b>EN / עב</b> בראש המסך מחליף את שפת האפליקציה כולה, כולל תיאורי התצורות, וזוכר את הבחירה. בטלפון בעברית האפליקציה נפתחת בעברית.'],
      ['📶 בלי קליטה', 'זמינים תמיד: גיאולוגיה, העתקים, נטיית שכבות, פרטי התצורה, העמודה הסטרטיגרפית, חיפוש מקומות, גובה, קווי גובה, הצללה ו-GPS. אחרי <b>הורדת המפה ללא רשת</b> יש גם כבישים, יישובים ושבילים בכל הארץ. אם סגרתם את הפס, ההורדה נמצאת בתחתית הדף, תחת <b>מקור הנתונים</b>, ושם אפשר גם למחוק את המפה. באייפון מורידים אותה מתוך האפליקציה שנפתחה ממסך הבית, ולא בספארי. שאר מפות הרקע עובדות בלי קליטה רק באזורים שכבר צפיתם בהם.'],
      ['🎯 ליד מגע בין תצורות', 'אם דיוק ה-GPS נמוך ואתם קרובים לגבול בין שתי תצורות, הכרטיס יציג גם את התצורות הנוספות שבטווח השגיאה.'],
      ['🔄 עדכונים', 'האפליקציה מתעדכנת לבד כשיש קליטה. אם מופיע פס שאומר שגרסה חדשה מוכנה, לוחצים <b>טעינה מחדש</b>.'],
      ['🤖 קובץ התקנה לאנדרואיד (APK), לא חובה', `אותה אפליקציה בקובץ אחד, והמפה ללא רשת כבר בפנים (115&nbsp;MB). רוב האנשים לא צריכים אותו: הגרסה הרגילה מתעדכנת לבד, והקובץ לא. פותחים בטלפון את <b dir="ltr">${APK}</b>, לוחצים על קובץ ה-<b>apk</b>, וכשאנדרואיד שואל מאשרים לדפדפן להתקין אפליקציות לא מוכרות. לעדכון מתקינים את הקובץ החדש מעל הישן.`],
    ],
    useTitle2: 'שימוש באפליקציה (המשך)',
    disclaimer: 'מקור הנתונים: המכון הגיאולוגי לישראל, המפה הגיאולוגית בקנ״מ 1:50,000, ובקנ״מ 1:200,000 היכן שאין כיסוי של 1:50,000. גיליונות המפה הגיאולוגית בקנ״מ 1:50,000 של ישראל נוצרו בידי מחברים שונים, בגישות שונות, במהלך 50 השנים האחרונות. המפה מתעדכנת מעת לעת, ועל המשתמש לוודא שברשותו המידע העדכני. ציטוט: המכון הגיאולוגי לישראל. מפה גיאולוגית בקנ״מ 1:50,000, ישראל. האפליקציה אינה מוצר רשמי של המכון, ואין להסתמך עליה להחלטות בטיחות או ניווט.',
  },
};

// ---------- page builders ----------
const header = (title, sub, L) => `<header class="ph"><img src="${ICON}" alt=""><div><h1>${title}</h1><p>${sub}</p></div></header>`;
const footer = (n, L) => `<footer><span>Geoformation · ${URL_}</span><span>${n}</span></footer>`;
const steps = (list, mocks, L) => `<div class="steps">${list.map(([h, p], i) => `
  <section class="step"><div class="mock" dir="ltr">${mocks[i](L, L.dir === 'rtl')}</div>
  <div class="txt"><div class="num">${i + 1}</div><h3>${h}</h3><p>${p}</p></div></section>`).join('')}</div>`;
const platformPage = (L, which, n) => {
  const isIos = which === 'ios';
  return `<div class="page" dir="${L.dir}" lang="${L.lang}">
  ${header(isIos ? L.iphoneTitle : L.androidTitle, `<span dir="ltr">${URL_}</span>`, L)}
  ${steps(isIos ? L.iosSteps : L.andSteps, isIos ? [ios.safari, ios.sheet, ios.add, ios.home, ios.location] : [andr.chrome, andr.menu, andr.install, andr.home, andr.location], L)}
  <div class="tip">${L.firstRun}</div>
  <p class="note">${L.note}</p>
  ${footer(n, L)}</div>`;
};
const usePage = (L, n, part) => {
  const shots = part === 1 ? [`gps-${L.lang}`, `column-${L.lang}`] : [`download-${L.lang}`, `search-${L.lang}`, 'layers'];
  const items = part === 1 ? L.use : L.use2;
  return `<div class="page" dir="${L.dir}" lang="${L.lang}">
  ${header(part === 1 ? L.useTitle : L.useTitle2, `<span dir="ltr">${URL_}</span>`, L)}
  <div class="use">
    <div class="shots">${shots.map((f) => `<img src="${img(`img/${f}.png`)}" alt="">`).join('')}</div>
    <div class="items">${items.map(([h, p]) => `<div class="item"><h3>${h}</h3><p>${p}</p></div>`).join('')}</div>
  </div>
  ${part === 2 ? `<div class="disc">${L.disclaimer}</div>` : ''}
  ${footer(n, L)}</div>`;
};
const cover = () => `<div class="page cover">
  <div class="brand"><img src="${ICON}" alt=""><div><h1>Geoformation</h1><p class="he" dir="rtl">על איזה סלע אני עומד?</p><p>${T.en.coverTag}</p></div></div>
  <div class="cv">
    <div class="cv-shot"><img src="${img('img/gps-en.png')}" alt=""></div>
    <div class="cv-txt">
      <p>${T.en.coverLead}</p>
      <p dir="rtl" class="he">אפליקציה חינמית שמציגה את המיקום שלכם על המפה הגיאולוגית של המכון הגיאולוגי לישראל, ואומרת על איזו תצורה גיאולוגית אתם עומדים: הגיל שלה, סוגי הסלעים, המאובנים ועוד. <b>עובדת גם בלי קליטה.</b></p>
      <div class="qr"><img src="${QR}" alt="QR"><div><b>Scan to open · סרקו לפתיחה</b><span dir="ltr">${URL_}</span><small>iPhone: Safari · Android: Chrome</small></div></div>
    </div>
  </div>
  <div class="toc"><p>${T.en.toc}</p><p dir="rtl">התקנה ושימוש בעברית: עמודים <span dir="ltr">6–9</span> · באנגלית: עמודים <span dir="ltr">2–5</span></p></div>
  ${footer(1)}</div>`;

const css = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: -apple-system, "Helvetica Neue", Arial, "Arial Hebrew", sans-serif; color: #222; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 210mm; height: 297mm; padding: 12mm 13mm 14mm; position: relative; overflow: hidden; page-break-after: always; background: #fff; }
.page:last-child { page-break-after: auto; }
.ph { display: flex; align-items: center; gap: 4mm; border-bottom: 1.2mm solid #5b3a1e; padding-bottom: 3mm; margin-bottom: 5mm; }
.ph img { width: 13mm; height: 13mm; }
.ph h1 { margin: 0; font-size: 21pt; color: #5b3a1e; }
.ph p { margin: 1mm 0 0; color: #777; font-size: 9pt; }
.steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm 5mm; }
.step { display: flex; flex-direction: column; align-items: center; }
.mock { width: 33mm; }
.mock svg { width: 100%; display: block; filter: drop-shadow(0 1mm 1.5mm rgba(0,0,0,.2)); }
.txt { position: relative; width: 100%; margin-top: 2.5mm; }
.num { position: absolute; top: -1mm; inset-inline-start: 0; width: 6.5mm; height: 6.5mm; border-radius: 50%; background: #e8590c; color: #fff; font-weight: 700; font-size: 10pt; display: flex; align-items: center; justify-content: center; }
.txt h3 { margin: 0 0 1mm; padding-inline-start: 8.5mm; font-size: 10.5pt; color: #5b3a1e; min-height: 6mm; }
.txt p { margin: 0; font-size: 8.6pt; line-height: 1.38; }
.k { display: inline-block; padding: 0 1mm; border: .3mm solid #999; border-radius: 1mm; font-size: 8pt; }
.tip { grid-column: 1 / -1; background: #fff4e6; border-inline-start: 1.5mm solid #e8590c; padding: 3mm 4mm; font-size: 9pt; line-height: 1.45; margin-top: 4mm; border-radius: 1.5mm; }
.steps + .tip { margin-top: 3mm; }
.tip ol { margin: 1mm 0 0; padding-inline-start: 5mm; }
.tip li { margin: .6mm 0; }
.note { font-size: 7.5pt; color: #888; margin: 2mm 0 0; }
footer { position: absolute; bottom: 7mm; left: 13mm; right: 13mm; display: flex; justify-content: space-between; font-size: 7.5pt; color: #999; border-top: .3mm solid #ddd; padding-top: 2mm; direction: ltr; }
.use { display: flex; gap: 6mm; }
.shots { flex: 0 0 64mm; display: flex; flex-direction: column; gap: 3mm; }
.shots img { width: 100%; display: block; border-radius: 3mm; box-shadow: 0 .8mm 2.5mm rgba(0,0,0,.25); }
.items { flex: 1; }
.item { margin-bottom: 3mm; }
.item h3 { margin: 0 0 1mm; font-size: 11pt; color: #5b3a1e; }
.item p { margin: 0; font-size: 9pt; line-height: 1.45; }
.disc { position: absolute; bottom: 17mm; left: 13mm; right: 13mm; font-size: 7.6pt; line-height: 1.45; color: #555; background: #f5f2ec; padding: 3mm 4mm; border-radius: 1.5mm; }
.cover { background: linear-gradient(180deg, #5b3a1e 0 64mm, #fff 64mm); }
.brand { display: flex; align-items: center; gap: 6mm; color: #fff; margin-top: 8mm; }
.brand img { width: 34mm; height: 34mm; border-radius: 7mm; box-shadow: 0 1mm 4mm rgba(0,0,0,.35); }
.brand h1 { margin: 0; font-size: 38pt; letter-spacing: -.5pt; }
.brand p { margin: 1mm 0 0; font-size: 15pt; opacity: .9; }
.brand .he { font-size: 17pt; font-weight: 700; opacity: 1; text-align: start; }
.cv { display: flex; gap: 9mm; margin-top: 18mm; }
.cv-txt { padding-top: 6mm; }
.cv-shot img { width: 80mm; border-radius: 4mm; box-shadow: 0 1.5mm 5mm rgba(0,0,0,.3); }
.cv-txt { flex: 1; font-size: 12pt; line-height: 1.5; }
.cv-txt p { margin: 0 0 5mm; }
.qr { display: flex; gap: 4mm; align-items: center; border: .4mm solid #e0d6c8; border-radius: 3mm; padding: 3mm; margin-top: 6mm; }
.qr img { width: 34mm; height: 34mm; }
.qr div { display: flex; flex-direction: column; gap: 1.5mm; font-size: 10pt; }
.qr span { font-size: 7.8pt; color: #5b3a1e; white-space: nowrap; }
.qr small { color: #777; }
.toc { position: absolute; bottom: 20mm; left: 13mm; right: 13mm; text-align: center; font-size: 11pt; color: #5b3a1e; border-top: .4mm solid #e0d6c8; padding-top: 4mm; }
.toc p { margin: 1mm 0; }
`;

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Geoformation — installation guide</title><style>${css}</style></head><body>
${cover()}
${platformPage(T.en, 'ios', 2)}${platformPage(T.en, 'android', 3)}${usePage(T.en, 4, 1)}${usePage(T.en, 5, 2)}
${platformPage(T.he, 'ios', 6)}${platformPage(T.he, 'android', 7)}${usePage(T.he, 8, 1)}${usePage(T.he, 9, 2)}
</body></html>`;

const htmlPath = join(DIR, 'install-guide.html');
writeFileSync(htmlPath, html);
console.info('wrote', htmlPath);

if (process.env.PUP) {
  const require = createRequire(process.env.PUP + '/');
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
  const page = await browser.newPage();
  await page.goto('file://' + htmlPath, { waitUntil: 'load' });
  const pdfPath = join(DIR, 'Geoformation-install-guide.pdf');
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
  if (process.env.PREVIEW) {
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1.2 });
    const pages = await page.$$('.page');
    for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: `${process.env.PREVIEW}/p${i + 1}.png` });
  }
  await browser.close();
  console.info('wrote', pdfPath);
}
