/* Stepzone — own your city by moving through it.
   Runs inside the iOS app (Capacitor) and in a normal browser (test mode). */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const $$ = s => document.querySelectorAll(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CAP = window.Capacitor;
const NATIVE = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
const P = NATIVE ? (CAP.Plugins || {}) : {};
const SK = P.SKNative, PREFS = P.Preferences, HAPT = P.Haptics, NOTIF = P.LocalNotifications;
const X = {}; // feature hooks
const SV = {on: false, zones: {}, tiles: {}, lb: {}, url: 'https://uolze4lurtsb2ef2mejattpeka0uwdbk.lambda-url.us-east-1.on.aws/'}; // the Stepzone server
const ic = (name, style = '') => `<svg class="i"${style ? ` style="${style}"` : ''}><use href="#i-${name}"/></svg>`;

/* ---------------- crews + AI rivals ---------------- */
const TEAMS = {
  orange: {name: 'Orange Kings', col: '#f2692a', tag: 'Fast and loud', icon: 'crown'},
  red:    {name: 'Red Vipers',   col: '#e5484d', tag: 'Sneaky raiders', icon: 'bolt'},
  blue:   {name: 'Blue Sharks',  col: '#3b82f6', tag: 'Calm, everywhere', icon: 'shield'}
};
const AI = [
  ['Rohan K','red',22],['Maya_runs','blue',18],['DJ Turbo','red',27],['Priya S','orange',14],['Big Mike','blue',25],
  ['Lena Walks','orange',11],['Kenji','blue',16],['Sasha V','red',13],['Coach Ray','orange',20],['Ana B','blue',9],
  ['Tyler G','red',17],['Nina P','orange',8],['Omar F','blue',21],['Zoe','red',7]
];
const MODES = {Walking: {ic: 'walk', col: '#22b573', mult: 3}, Running: {ic: 'run', col: '#f2692a', mult: 3}, Cycling: {ic: 'bike', col: '#3b82f6', mult: 2}, Driving: {ic: 'car', col: '#7c5cff', mult: 1}, Idle: {ic: 'pause', col: '#8d8d93', mult: 0}};

/* ---------------- dates ---------------- */
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayNum = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
function weekStart(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
const weekKey = () => dayKey(weekStart());
const weekNum = () => Math.floor(dayNum(weekStart()) / 7);

/* ---------------- state ---------------- */
const KEY = 'street-kings-v1';
const fresh = () => ({
  v: 1, onboarded: false, name: '', team: 'orange', units: 'mi',
  goals: {steps: 8000, water: 2500},
  opts: {remind: false, daily: false, healthWater: false, awake: true, test: !NATIVE},
  home: null, own: {}, xp: 0, tokens: 0, week: {id: weekKey(), pts: 0},
  collected: {}, sessions: [], days: {}, recentFood: [], lastPos: null,
  health: false, lastRaid: 0, steals: 0, streak: {n: 0, last: 0},
  zl: {}, boost: {x2: 0, mag: 0}, trail: '#f2692a', trails: ['#f2692a'], rain: {}, lastPay: 0,
  rt: {day: 0, done: []}, routesDone: 0, chest: {last: 0, n: 0},
  nat: '', area: null, rkScope: 'area', rkCountry: ''
});
let S = fresh();
function loadLocal() { try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 1) return j; } catch (e) {} return null; }
let saveT = null;
let gone = false;
function save() {
  if (gone) return;
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const txt = JSON.stringify(S);
    try { localStorage.setItem(KEY, txt); } catch (e) {}
    if (PREFS) PREFS.set({key: KEY, value: txt}).catch(() => {});
  }, 300);
}
const today = () => {
  const d = (S.days[dayKey()] ||= {});
  d.water ||= []; d.food ||= []; d.zones ||= 0; d.tokens ||= 0; d.foot ||= 0; d.steals ||= 0; d.quests ||= [];
  return d;
};

/* ---------------- helpers ---------------- */
let tt;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 1600); }
function buzz(style) { if (HAPT) HAPT.impact({style}).catch(() => {}); }
function hash(a, b, c = 0, d = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 1442695041 + d * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
const miOrKm = m => S.units === 'mi' ? m / 1609.344 : m / 1000;
const distTxt = m => miOrKm(m).toFixed(2) + ' ' + S.units;
const shortDist = m => S.units === 'mi' ? (m < 160 ? Math.round(m * 3.281) + ' ft' : (m / 1609.344).toFixed(2) + ' mi') : (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2) + ' km');
const lvlOf = xp => Math.floor(Math.sqrt(xp / 150)) + 1;
const xpFor = l => 150 * (l - 1) ** 2;
const fmtTime = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + ':' + pad(m) + ':' + pad(s % 60) : pad(m) + ':' + pad(s % 60); };
const num = n => Math.round(n).toLocaleString();
const sum = a => a.reduce((x, y) => x + y, 0);
function addPts(p) {
  const before = lvlOf(S.xp);
  if (S.week.id !== weekKey()) S.week = {id: weekKey(), pts: 0};
  S.week.pts += p; S.xp += p;
  X.onPts && X.onPts(p);
  const after = lvlOf(S.xp);
  if (after > before) setTimeout(() => { toast('Level up! You are level ' + after); buzz('HEAVY'); }, 700);
}
const boostX = () => S.boost.x2 > Date.now() ? 2 : 1;
const magnetOn = () => S.boost.mag > Date.now();
const paceTxt = (sec, m) => { if (m < 30 || sec <= 0) return '--'; const per = sec / miOrKm(m); if (per > 3600) return '--'; return Math.floor(per / 60) + ':' + pad(Math.round(per % 60)); };
const initial = n => (String(n || '?').trim()[0] || '?').toUpperCase();
const avatar = (name, team, av) => `<span class="av avimg">${AV.svg(av || AV.forName(name), TEAMS[team] ? TEAMS[team].col : '#888')}</span>`;
const topMode = s => { const t = Object.entries(s.byMode || {}).sort((a, b) => b[1] - a[1])[0]; return t ? t[0] : 'Idle'; };
function openM(id) { $(id).classList.add('on'); }
$$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) m.classList.remove('on'); }));
function ringSvg(size, stroke, frac, col, track = '#f0efec') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac)), h = size / 2;
  return `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>` +
    (f > 0 ? `<circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${col}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${h} ${h})"/>` : '');
}

/* ---------------- map ---------------- */
const DEFAULT = [40.334, -74.600];
const map = L.map('map', {zoomControl: false, attributionControl: true, preferCanvas: true, maxZoom: 19, minZoom: 3}).setView(DEFAULT, 16);
const renderer = L.canvas({padding: .3}), svgR = L.svg({padding: .5});
// Backup street map (used only until Apple Maps loads, e.g. on the web or offline)
const streetL = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  {maxZoom: 19, maxNativeZoom: 19, attribution: '© OpenStreetMap contributors'});
const satL = L.layerGroup([
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, maxNativeZoom: 19, attribution: 'Imagery © Esri'}),
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, maxNativeZoom: 19})
]);
streetL.addTo(map);
let isSat = false;
/* ---------------- Apple Maps underneath our layers ----------------
   Apple's map (MapKit JS) draws the streets/satellite; our zones, coins and trails stay on top, kept exactly aligned. */
let MK = null, sdMK = null;
function mkRect(lm) {
  const sz = lm.getSize(); if (!sz.x || !sz.y) return null;
  const f = ll => ({x: (ll.lng + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + ll.lat * Math.PI / 360)) / Math.PI) / 2});
  const a = f(lm.containerPointToLatLng([0, 0])), b = f(lm.containerPointToLatLng([sz.x, sz.y]));
  return new mapkit.MapRect(a.x, a.y, b.x - a.x, b.y - a.y);
}
function mkAttach(lm) {
  const host = lm.getContainer(), div = document.createElement('div');
  div.className = 'mk-under'; host.insertBefore(div, host.firstChild);
  const mk = new mapkit.Map(div, {isRotationEnabled: false, isScrollEnabled: false, isZoomEnabled: false, showsCompass: mapkit.FeatureVisibility.Hidden, showsMapTypeControl: false, showsZoomControl: false, showsUserLocationControl: false, showsScale: mapkit.FeatureVisibility.Hidden, mapType: isSat ? mapkit.Map.MapTypes.Hybrid : mapkit.Map.MapTypes.Standard, padding: new mapkit.Padding(0, 0, 0, 0)});
  const sync = () => { const r = mkRect(lm); if (r) mk.setVisibleMapRectAnimated ? mk.setVisibleMapRectAnimated(r, false) : (mk.visibleMapRect = r); };
  lm._zoomAnimated = false; lm.options.zoomAnimation = false; lm.options.fadeAnimation = false; // pinch zoom updates every frame so the two maps stay together
  // during a pinch the Apple map can't redraw every frame, so scale it with the same maths as the pins, then redraw sharp when the zoom ends
  let pin = null;
  lm.on('zoomstart', () => { pin = {z: lm.getZoom(), ll: lm.containerPointToLatLng([0, 0])}; });
  lm.on('zoom', () => {
    if (!pin) return sync();
    const k = Math.pow(2, lm.getZoom() - pin.z), t = lm.latLngToContainerPoint(pin.ll);
    div.style.transformOrigin = '0 0'; div.style.transform = `translate(${t.x}px,${t.y}px) scale(${k})`;
  });
  lm.on('zoomend', () => { pin = null; sync(); requestAnimationFrame(() => { div.style.transform = ''; }); });
  lm.on('move resize viewreset', () => { if (!pin) sync(); });
  host.classList.add('mk-on'); sync();
  return mk;
}
let mkLoading = false;
async function startAppleMaps() {
  if (MK || mkLoading || !serverReady() || !S.acct) return;
  mkLoading = true;
  try {
    const first = await api('/v1/mapkit-token'); if (!first.token) throw 0; // server not set up yet: keep the backup map
    if (!window.mapkit) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.core.js'; sc.crossOrigin = 'anonymous'; sc.dataset.libraries = 'map,overlays,annotations'; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); setTimeout(no, 12000); });
    await new Promise(ok => { if (mapkit.loadedLibraries && mapkit.loadedLibraries.length) ok(); else mapkit.addEventListener('load', ok); setTimeout(ok, 4000); });
    let used = false;
    mapkit.init({authorizationCallback: done => { if (!used) { used = true; done(first.token); } else api('/v1/mapkit-token').then(r => done(r.token)).catch(() => {}); }});
    mapkit.addEventListener('error', () => { if (MK) { MK.destroy && MK.destroy(); document.querySelectorAll('.mk-under').forEach(d => d.remove()); map.getContainer().classList.remove('mk-on'); MK = null; (isSat ? satL : streetL).addTo(map); } });
    MK = mkAttach(map);
    map.removeLayer(streetL); map.removeLayer(satL);
  } catch (e) {}
  mkLoading = false;
}
$('bLayer').onclick = () => {
  isSat = !isSat;
  if (MK) MK.mapType = isSat ? mapkit.Map.MapTypes.Hybrid : mapkit.Map.MapTypes.Standard;
  else if (isSat) { map.removeLayer(streetL); satL.addTo(map); } else { map.removeLayer(satL); streetL.addTo(map); }
  $('bLayer').classList.toggle('on', isSat); toast(isSat ? 'Satellite view' : 'Map view');
};

/* ---------------- hex grid (Web Mercator, ~38 m across in NJ) ---------------- */
const R = 50, SQ3 = Math.sqrt(3);
const proj = ll => L.CRS.EPSG3857.project(ll), unproj = p => L.CRS.EPSG3857.unproject(p);
function hexAt(p) {
  const q = (SQ3 / 3 * p.x - p.y / 3) / R, r = (2 / 3 * p.y) / R;
  let x = q, z = r, y = -x - z, rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
  const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
  return [rx, rz];
}
const hexId = ll => hexAt(proj(ll)).join(',');
function hexPoly(q, r) {
  const cx = R * SQ3 * (q + r / 2), cy = R * 1.5 * r, pts = [];
  for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); pts.push(unproj(L.point(cx + R * Math.cos(a), cy + R * Math.sin(a)))); }
  return pts;
}
const hexCenter = (q, r) => unproj(L.point(R * SQ3 * (q + r / 2), R * 1.5 * r));
function rivalOf(q, r) {
  if (SV.on) { const z = SV.zones[q + ',' + r]; return z && !(S.acct && z.o === S.acct.id) ? z.c : null; }
  if (S.home && map.distance(hexCenter(q, r), S.home) < 150) return null;
  const w = weekNum(); if (hash(q, r, w, 11) > 0.11) return null;
  return ['orange', 'red', 'blue'][Math.floor(hash(q, r, w, 12) * 3)];
}
function runRaids() {
  // rivals attack some of your zones each day (8am to 8pm). Walk through an attacked zone to defend it; if you don't, it's lost at 8pm.
  const d = dayNum(); S.attacks ||= {};
  let lost = 0;
  for (const [id, a] of Object.entries(S.attacks)) {
    if (a.def) { if (Date.now() > a.end + 864e5) delete S.attacks[id]; continue; }
    if (Date.now() >= a.end) { if (S.own[id]) { delete S.own[id]; lost++; } delete S.attacks[id]; }
  }
  if (S.lastRaid !== d && !SV.on) {
    S.lastRaid = d;
    const end = new Date(); end.setHours(20, 0, 0, 0);
    if (Date.now() < end.getTime()) {
      const now = Date.now();
      for (const [id, ts] of Object.entries(S.own)) {
        if (now - ts < 3 * 864e5 || S.zl[id] || S.attacks[id]) continue;
        const [q, r] = id.split(',').map(Number);
        if (hash(q, r, d, 9) < 0.035) S.attacks[id] = {by: ['orange', 'red', 'blue'].filter(k => k !== S.team)[Math.floor(hash(q, r, d, 10) * 2)], start: now, end: end.getTime(), def: false};
      }
    }
  }
  if (lost) { setTimeout(() => toast(`Rivals took ${lost} of your zones. Take them back!`), 1800); redrawAllOwn(); }
  X.afterRaids && X.afterRaids(lost);
  save();
}
setInterval(() => { if (S.attacks && Object.values(S.attacks).some(a => !a.def && Date.now() >= a.end)) { runRaids(); X.drawAttacks && X.drawAttacks(); } }, 60000);
function payDaily() {
  const d = dayNum(); if (S.lastPay === d) return;
  const first = !S.lastPay; S.lastPay = d;
  let pay = 0; for (const [id, l] of Object.entries(S.zl)) { if (!S.own[id]) { delete S.zl[id]; continue; } pay += l === 2 ? 2 : l === 3 ? 10 : 0; }
  if (pay && !first) { S.tokens += pay; setTimeout(() => toast(`Your walls and castles paid ${pay} tokens`), 2600); }
  save();
}
const ownLayer = L.layerGroup().addTo(map), rivLayer = L.layerGroup().addTo(map), castleLayer = L.layerGroup().addTo(map);
const ownShapes = {};
let viewCounts = {orange: 0, red: 0, blue: 0};
function drawOwn(id) {
  if (ownShapes[id]) return;
  const [q, r] = id.split(',').map(Number), col = TEAMS[S.team].col;
  const lv = S.zl[id] || 0;
  ownShapes[id] = L.polygon(hexPoly(q, r), {renderer: svgR, color: lv ? '#1b1b1f' : col, weight: lv ? 1.5 + lv : 2, fillColor: col, fillOpacity: .42 + lv * .1, interactive: false, className: 'zs-' + ((S.av && S.av.zs) || 'plain')}).addTo(ownLayer);
  if (lv >= 2) L.marker(hexCenter(q, r), {icon: L.divIcon({className: '', html: `<div class="castle-ico">${ic(lv === 3 ? 'castle' : 'shield')}</div>`, iconSize: [22, 22], iconAnchor: [11, 11]}), interactive: false}).addTo(castleLayer);
}
function redrawAllOwn() { ownLayer.clearLayers(); castleLayer.clearLayers(); for (const k in ownShapes) delete ownShapes[k]; Object.keys(S.own).forEach(drawOwn); }
function drawRivals() {
  rivLayer.clearLayers(); viewCounts = {orange: 0, red: 0, blue: 0};
  if (map.getZoom() < 14) return;
  const b = map.getBounds().pad(.1), a = proj(b.getNorthWest()), c = proj(b.getSouthEast());
  const r0 = Math.floor(Math.min(a.y, c.y) / (R * 1.5)) - 1, r1 = Math.ceil(Math.max(a.y, c.y) / (R * 1.5)) + 1;
  let n = 0;
  for (let r = r0; r <= r1 && n < 3000; r++) {
    const q0 = Math.floor(Math.min(a.x, c.x) / (R * SQ3) - r / 2) - 1, q1 = Math.ceil(Math.max(a.x, c.x) / (R * SQ3) - r / 2) + 1;
    for (let q = q0; q <= q1; q++, n++) {
      if (S.own[q + ',' + r]) { viewCounts[S.team]++; continue; }
      const t = rivalOf(q, r); if (!t) continue;
      viewCounts[t]++;
      const mate = t === S.team, col = TEAMS[t].col;
      const zz = SV.on && SV.zones[q + ',' + r], zst = zz && /^[a-z]{2,12}$/.test(zz.zs || '') && zz.zs !== 'plain' ? ' zs-' + zz.zs : '';
      L.polygon(hexPoly(q, r), {renderer: zst ? svgR : renderer, color: col, weight: mate ? 1 : 1.4, dashArray: mate ? '3 4' : null, fillColor: col, fillOpacity: mate ? .08 : .2, interactive: false, className: 'riv' + zst}).addTo(rivLayer);
    }
  }
}

/* ---------------- tokens ---------------- */
const CELL = 330;
const tokLayer = L.layerGroup().addTo(map);
let tokMarks = {};
function cellTokens(cx, cy) {
  const d = dayNum(), out = [], n = 1 + Math.floor(hash(cx, cy, d, 1) * 3);
  for (let i = 0; i < n; i++) {
    const rr = hash(cx, cy, d, 20 + i), v = rr < .03 ? 200 : rr < .15 ? 50 : 10;
    const p = L.point((cx + hash(cx, cy, d, 40 + i)) * CELL, (cy + hash(cx, cy, d, 60 + i)) * CELL);
    const ll = unproj(p); if (S.unsafe && S.unsafe[hexId(ll)]) continue; // reported spot: no coins there
    out.push({id: cx + ',' + cy + ',' + i, ll, v});
  }
  return out;
}
const gotToday = () => (S.collected[dayKey()] ||= []);
const extras = () => { const got = new Set(gotToday()); return (S.rain[dayKey()] || []).filter(t => !got.has(t.id)).map(t => ({id: t.id, ll: L.latLng(t.lat, t.lng), v: t.v})); };
function tokensAround(ll, rc) {
  const p = proj(ll), cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL), got = new Set(gotToday()), out = [];
  for (let x = cx - rc; x <= cx + rc; x++) for (let y = cy - rc; y <= cy + rc; y++)
    for (const t of cellTokens(x, y)) if (!got.has(t.id)) out.push(t);
  return out.concat(extras());
}
function drawTokens() {
  const want = {}, got = new Set(gotToday());
  if (map.getZoom() >= 14) {
    const b = map.getBounds(), a = proj(b.getNorthWest()), c = proj(b.getSouthEast());
    const x0 = Math.floor(Math.min(a.x, c.x) / CELL), x1 = Math.floor(Math.max(a.x, c.x) / CELL);
    const y0 = Math.floor(Math.min(a.y, c.y) / CELL), y1 = Math.floor(Math.max(a.y, c.y) / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 400)
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++)
        for (const t of cellTokens(x, y)) if (!got.has(t.id) && (t.v > 10 || map.getZoom() >= 16)) want[t.id] = t; // zoomed out: only 50s and 200s, so the map stays readable
  }
  if (map.getZoom() >= 14) for (const t of extras()) want[t.id] = t;
  if (sess && sess.drops) for (const t of sess.drops) if (!t.got) want[t.id] = t;
  for (const id in tokMarks) if (!want[id]) { tokLayer.removeLayer(tokMarks[id]); delete tokMarks[id]; }
  for (const id in want) if (!tokMarks[id]) {
    const t = want[id], cls = t.drop ? ' drop' : t.v === 200 ? ' epic' : t.v === 50 ? ' rare' : '';
    tokMarks[id] = L.marker(t.ll, {icon: L.divIcon({className: '', html: `<div class="tok-ico${cls}">${t.v}</div>`, iconSize: [28, 28], iconAnchor: [14, 14]}), interactive: false}).addTo(tokLayer);
  }
}
function collectNear(ll, mult) {
  const got = gotToday();
  if (sess && sess.drops) for (const t of sess.drops) if (!t.got && map.distance(t.ll, ll) < (magnetOn() ? 100 : 25)) { t.got = true; const g = t.v * boostX(); S.tokens += g; addPts(g); sess.tokens += g; sess.pts += g; if (tokMarks[t.id]) { tokLayer.removeLayer(tokMarks[t.id]); delete tokMarks[t.id]; } toast('Trail drop +' + g); buzz('MEDIUM'); }
  for (const t of tokensAround(ll, 1)) {
    if (map.distance(t.ll, ll) > (magnetOn() ? 100 : 30)) continue;
    got.push(t.id);
    const gain = t.v * Math.max(1, mult) * boostX();
    S.tokens += gain; today().tokens++; addPts(gain); if (sess) { sess.tokens += gain; sess.pts += gain; }
    if (tokMarks[t.id]) { tokLayer.removeLayer(tokMarks[t.id]); delete tokMarks[t.id]; }
    toast('+' + gain + ' tokens'); buzz('HEAVY');
  }
}
map.on('moveend', () => { drawRivals(); drawTokens(); hud(); });

/* ---------------- zone info ---------------- */
function zoneInfo(ll) {
  const id = hexId(ll), [q, r] = id.split(',').map(Number);
  let col, title, body;
  if (S.own[id]) {
    col = TEAMS[S.team].col; title = 'Your zone';
    const lv = S.zl[id] || 0, names = ['Open', 'Shield', 'Wall', 'Castle'], cost = [60, 180, 500][lv];
    body = `<b>${lv ? names[lv] : 'Held by you'}</b><div class="note">Since ${esc(new Date(S.own[id]).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}))}. ${lv ? 'Safe from raids.' : 'Rivals can raid zones older than 3 days.'}${lv >= 2 ? ` Pays ${lv === 3 ? 10 : 2} tokens a day.` : ''}</div>` +
      `<div class="zlvl">${[1, 2, 3].map(l => `<span class="${lv >= l ? 'on' : ''}">${names[l]}</span>`).join('')}</div>` +
      (lv < 3 ? `<button class="btn small" id="zUp" ${S.tokens < cost ? 'disabled' : ''}>${ic(['shield', 'shield', 'castle'][lv], 'width:16px;height:16px')}Upgrade to ${names[lv + 1]} · ${cost}</button>` : '');
  } else {
    const t = rivalOf(q, r);
    if (t && t !== S.team) { col = TEAMS[t].col; title = TEAMS[t].name; body = `<b>Rival zone</b><div class="note">Move through it during a session to take it. Steals pay 25 points × your mode bonus.</div>`; }
    else if (t) { col = TEAMS[t].col; title = 'Crew zone'; body = `<b>Held by your crew</b><div class="note">A teammate owns this one. Claim it yourself for points.</div>`; }
    else { col = '#c9c9cc'; title = 'Open zone'; body = `<b>Nobody owns this</b><div class="note">Move through it during a session to claim it: 10 points × your mode bonus.</div>`; }
  }
  if (me) body += `<div class="note" style="margin-top:6px">${esc(shortDist(map.distance(me, hexCenter(q, r))))} away</div>`;
  $('zTitle').firstChild.textContent = title + ' ';
  $('zHex').setAttribute('fill', col); $('zBody').innerHTML = body + '<button class="btn ghost small" id="zReport" style="margin-top:10px">Report this spot</button>'; openM('mZone');
  $('zReport').onclick = () => { $('mZone').classList.remove('on'); openReport(ll); };
  const up = $('zUp'); if (up) up.onclick = () => {
    const lv = S.zl[id] || 0, cost = [60, 180, 500][lv]; if (S.tokens < cost) return;
    S.tokens -= cost; S.zl[id] = lv + 1; save(); redrawAllOwn(); hud(); buzz('HEAVY');
    toast(['', 'Shield up! Safe from raids', 'Wall built! +2 tokens a day', 'Castle built! +10 tokens a day'][lv + 1]); zoneInfo(ll);
  };
}

/* ---------------- player + sessions ---------------- */
let lastDone = null;
let me = null, meMark = null, follow = true, sess = null, trail = null, lastFix = null, speeds = [];
const classify = v => v < 0.5 ? 'Idle' : v < 2.6 ? 'Walking' : v < 5 ? 'Running' : v < 9 ? 'Cycling' : 'Driving';
map.on('dragstart', () => { follow = false; });
$('bMe').onclick = () => { follow = true; if (me) map.setView(me, Math.max(map.getZoom(), 17)); };

let smooth = null, cheat = {jumps: 0, fake: false, warned: false};
function onPos(lat, lng, speed, acc, time, alt, vacc, simulated) {
  // anti-cheat: apps that fake GPS are reported by iOS; big jumps between fixes are ignored
  if (!simulated && cheat.fake && Date.now() - (cheat.at || 0) > 6e4) cheat.fake = false; // real GPS again for a minute
  if (simulated && !S.opts.test) { cheat.fake = true; cheat.at = Date.now(); if (!cheat.warned) { cheat.warned = true; toast('Fake GPS detected. Zones and points are paused.'); } }
  if (me && lastFix && !S.opts.test) {
    const jd = map.distance(lastFix.ll, L.latLng(lat, lng)), jt = Math.max(.5, (time - lastFix.t) / 1000);
    if (jd > 250 && jd / jt > 60) { cheat.jumps++; if (sess) sess.jumps = (sess.jumps || 0) + 1; lastFix = {ll: L.latLng(lat, lng), t: time}; smooth = null; return; }
  }
  // smooth real GPS so the line does not zigzag: weak fixes move the dot less
  if (!S.opts.test && acc > 0) {
    if (!smooth || (lastFix && time - lastFix.t > 15000)) smooth = [lat, lng];
    else { const k = Math.max(.25, Math.min(1, 12 / acc)); smooth = [smooth[0] + (lat - smooth[0]) * k, smooth[1] + (lng - smooth[1]) * k]; }
    lat = smooth[0]; lng = smooth[1];
  }
  const ll = L.latLng(lat, lng), first = !me;
  me = ll; S.lastPos = [lat, lng];
  if (!meMark) meMark = L.marker(ll, {icon: L.divIcon({className: '', html: '<div class="me-ico"></div>', iconSize: [22, 22], iconAnchor: [11, 11]}), zIndexOffset: 1000, interactive: false}).addTo(map);
  else meMark.setLatLng(ll);
  updateArea(ll);
  if (first) { map.setView(ll, 17); if (!S.home) { rtCache = null; drawRoute(); } } else if (follow) map.panTo(ll, {animate: true, duration: .5});
  let v = speed;
  if (!(v >= 0) && lastFix) v = map.distance(lastFix.ll, ll) / Math.max(.5, (time - lastFix.t) / 1000);
  if (!(v >= 0)) v = 0;
  const good = !(acc > 35) && !(cheat.fake && !S.opts.test);
  speeds.push(good ? v : 0); if (speeds.length > 5) speeds.shift();
  const med = [...speeds].sort((a, b) => a - b)[Math.floor(speeds.length / 2)];
  const mode = classify(med), M = MODES[mode];
  if (sess) sess.mode = mode;
  if (sess && good) {
    if (lastFix) {
      const d = map.distance(lastFix.ll, ll), dt = (time - lastFix.t) / 1000;
      if (d < 400 && !(dt > 0 && d / dt > 70)) {
        sess.m += d;
        const unitM = S.units === 'mi' ? 1609.344 : 1000;
        if (Math.floor(sess.m / unitM) > sess.splits.length) { const now2 = Date.now(), t0 = sess.lastSplitT || sess.t0; sess.splits.push((now2 - t0) / 1000); sess.lastSplitT = now2; toast(`${S.units === 'mi' ? 'Mile' : 'Km'} ${sess.splits.length}: ${fmtTime(sess.splits[sess.splits.length - 1])}`); }
        if (mode !== 'Idle') {
          sess.byMode[mode] = (sess.byMode[mode] || 0) + d;
          if (mode !== 'Driving') sess.activeSec += Math.min(dt, 30);
          if (mode === 'Walking' || mode === 'Running') today().foot += d;
          X.onMove && X.onMove(ll, d, mode);
        }
      }
    }
    const lastR = sess.route[sess.route.length - 1];
    const addPt = !lastR || map.distance(L.latLng(lastR[0], lastR[1]), ll) >= 6;
    if (addPt) sess.route.push([+lat.toFixed(6), +lng.toFixed(6)]);
    if (alt != null && vacc > 0 && vacc < 20) { if (sess.lastAlt == null) sess.lastAlt = alt; else if (Math.abs(alt - sess.lastAlt) > 3) { if (alt > sess.lastAlt) sess.elev += alt - sess.lastAlt; sess.lastAlt = alt; } }
    if (trail) { if (addPt) trail.addLatLng(ll); } else trail = L.polyline([ll], {renderer: svgR, color: S.trail, weight: 5, opacity: .9, lineCap: 'round', lineJoin: 'round', className: trClass()}).addTo(map);
    const tooFast = med > 45; // over ~100 mph: not counted
    if (tooFast && !sess.fastWarned) { sess.fastWarned = true; toast('Too fast to count. Zones pause above 100 mph.'); }
    if (mode !== 'Idle' && !tooFast) {
      const id = hexId(ll);
      if (S.own[id] && X.defend) X.defend(id);
      if (S.own[id] && Date.now() - S.own[id] > 36e5) S.own[id] = Date.now();
      if (X.leftZone) X.leftZone(id); // passing through your zone defends it from raids
      if (!S.own[id]) {
        const [q, r] = id.split(',').map(Number), was = rivalOf(q, r), stolen = was && was !== S.team;
        const sg = stolen && X.siege ? X.siege(id, ll, mode, med, was) : 0;
        if (sg !== false) {
        S.own[id] = Date.now(); drawOwn(id);
        const p = ((stolen ? 25 : 10) + (sg > 0 ? sg : 0)) * M.mult * boostX();
        if (sess.hexes.length < 400) sess.hexes.push(id);
        addPts(p); sess.zones++; sess.pts += p; today().zones++;
        if (stolen) { S.steals++; today().steals++; drawRivals(); }
        X.onClaim && X.onClaim(id, p);
        toast(stolen ? `Taken from ${TEAMS[was].name}! +${p}` : `Zone claimed +${p}`); buzz('LIGHT');
        }
      } else if (X.atZone) X.atZone(id, ll);
    }
    $('modeTxt').textContent = cheat.fake && !S.opts.test ? 'Fake GPS' : mode === 'Idle' ? 'Paused' : mode;
    $('modeSub').textContent = mode === 'Idle' ? 'Start moving to claim zones' : (S.units === 'mi' ? (med * 2.237).toFixed(1) + ' mph' : (med * 3.6).toFixed(1) + ' km/h') + ' · ' + M.mult + '× points';
    $('modeUse').setAttribute('href', '#i-' + M.ic);
    $('mult').textContent = '×' + M.mult;
    $('modeSub').classList.toggle('gpswarn', !good);
    if (cheat.fake && !S.opts.test) $('modeSub').textContent = 'Turn off location-faking apps to earn zones';
    else if (!good) $('modeSub').textContent = 'Weak GPS. Still recording; zones wait for a better signal';
  }
  if (good) { collectNear(ll, sess ? M.mult : 1); checkRoute(ll); }
  lastFix = {ll, t: time};
  hud(); save();
}

function hud() {
  const l = lvlOf(S.xp), t = TEAMS[S.team];
  $('wTok').textContent = num(S.tokens); $('wZone').textContent = num(Object.keys(S.own).length);
  $('wHexP').setAttribute('fill', t.col);
  if (!$('hAv').querySelector('.avsvg') || $('hAv').dataset.av !== avEnc(S.av) + S.team) { $('hAv').innerHTML = AV.svg(S.av, t.col) + `<span class="lv" id="hLv">${l}</span>`; $('hAv').dataset.av = avEnc(S.av) + S.team; $('hAv').classList.add('avimg'); }
  $('hLv').textContent = l;
  $('hName').textContent = S.name || 'Walker';
  if (sess) {
    const el = (Date.now() - sess.t0) / 1000, foot = sessFoot(sess) + (sess.byMode.Cycling || 0);
    $('lDist').textContent = miOrKm(sess.m).toFixed(2); $('lDistU').textContent = S.units; $('lZones').textContent = sess.zones; $('lPts').textContent = num(sess.pts);
    $('lPace').textContent = paceTxt(el, foot || sess.m); $('lPaceU').textContent = 'avg /' + S.units;
    $('lElev').textContent = S.units === 'mi' ? num(sess.elev * 3.281) : num(sess.elev); $('lElevU').textContent = S.units === 'mi' ? 'ft climb' : 'm climb';
    $('lSplit').textContent = sess.splits.length ? fmtTime(sess.splits[sess.splits.length - 1]) : '--'; $('lSplitU').textContent = 'last ' + (S.units === 'mi' ? 'mile' : 'km');
    $('lTok').textContent = num(sess.tokens); const rt = routeToday(); $('lCp').textContent = rt.done.length + '/' + rt.pts.length;
    liveActivity('update');
  }
  const tc = TEAMS[S.team].col, others = Object.keys(TEAMS).filter(k => k !== S.team).map(k => TEAMS[k].col);
  $('lgMe').style.background = tc; $('lgCrew').style.borderColor = tc; $('lgRival').style.background = `linear-gradient(135deg,${others[0]} 50%,${others[1]} 50%)`;
  const bx = S.boost.x2 > Date.now(), mg = magnetOn();
  $('boostPill').style.display = bx || mg ? '' : 'none';
  if (bx || mg) $('boostTxt').textContent = [bx ? '2× ' + Math.ceil((S.boost.x2 - Date.now()) / 60000) + 'm' : '', mg ? 'Magnet ' + Math.ceil((S.boost.mag - Date.now()) / 60000) + 'm' : ''].filter(Boolean).join(' · ');
  const ready = quests().filter(q => q.done && !q.claimed).length;
  $('questN').style.display = ready ? '' : 'none'; $('questN').textContent = ready; $('hQDot').style.display = ready ? '' : 'none';
  const near = me ? tokensAround(me, 1).filter(x => map.distance(x.ll, me) < 300).length : 0;
  $('radarN').style.display = near ? '' : 'none'; $('radarN').textContent = near;
  $('readySub').textContent = near ? `${near} token${near > 1 ? 's' : ''} within ${S.units === 'mi' ? '1,000 ft' : '300 m'}` : 'Walk, run, cycle or drive to own zones';
}
setInterval(() => { if (sess) { $('recTime').textContent = fmtTime((Date.now() - sess.t0) / 1000); $('recDist').textContent = distTxt(sess.m); } }, 1000);

function recUI(on) {
  $('readyCard').classList.toggle('off', on); $('recCard').classList.toggle('on', on); $('recTop').classList.toggle('on', on);
  $('v-map').classList.toggle('rec', on); $('mTop').style.display = on ? 'none' : '';
  $('rightBtns').style.top = on ? 'calc(var(--t) + 64px)' : '';
}
$('rcHead').onclick = () => $('recCard').classList.toggle('open');
async function startSession() {
  show('map');
  { const a = wxAdvice(WX); if (a && a.bad) setTimeout(() => toast(a.title + '. Be careful out there.'), 600); }
  if (NATIVE && SK) {
    const st = (await SK.requestLocation({always: true}).catch(() => ({}))).status;
    if (st === 'denied' || st === 'restricted') { toast('Location is off. Turn it on in Settings'); return; }
    if (st === 'whenInUse') setTimeout(() => toast('Tip: allow "Always" to track with the screen off'), 1800);
    SK.startTracking().catch(() => {});
    if (S.opts.awake) SK.keepAwake({on: true}).catch(() => {});
  }
  sess = {t0: Date.now(), m: 0, zones: 0, tokens: 0, pts: 0, byMode: {}, activeSec: 0, route: me ? [[me.lat, me.lng]] : [], splits: [], elev: 0, lastAlt: null, hexes: []};
  speeds = []; lastFix = me ? {ll: me, t: Date.now()} : null; cheat.warned = false;
  if (trail) { map.removeLayer(trail); trail = null; }
  recUI(true);
  $('modeTxt').textContent = 'Waiting for movement'; $('modeSub').textContent = 'Start moving to claim zones'; $('mult').textContent = '×0';
  $('modeUse').setAttribute('href', '#i-pause'); $('recTime').textContent = '00:00';
  setTimeout(() => map.invalidateSize(), 60);
  hud(); buzz('MEDIUM'); liveActivity('start');
}
function stopSession() {
  if (bot) botStop();
  const s = sess; sess = null; liveActivity('end');
  if (NATIVE && SK) { SK.keepAwake({on: false}).catch(() => {}); if (document.hidden) SK.stopTracking().catch(() => {}); }
  recUI(false);
  const dur = (Date.now() - s.t0) / 1000;
  if (dur > 20 || s.m > 30) {
    const step = Math.max(1, Math.ceil(s.route.length / 500));
    S.sessions.unshift({t: s.t0, dur, m: s.m, zones: s.zones, tokens: s.tokens, pts: s.pts, byMode: s.byMode, activeSec: s.activeSec,
      route: s.route.filter((_, i) => i % step === 0 || i === s.route.length - 1), splits: s.splits, unit: S.units, elev: Math.round(s.elev), hexes: s.hexes, flags: {jumps: s.jumps || 0, fake: cheat.fake}});
    X.onSession && X.onSession(S.sessions[0]);
    S.sessions = S.sessions.slice(0, 300);
    const tm = topMode(s);
    $('sumStats').innerHTML = [
      ['route', distTxt(s.m), 'Distance', '#f2692a'], ['clock', fmtTime(dur), 'Duration', '#1ca7e8'],
      ['hex', s.zones, 'Zones', '#f2692a'], ['star', num(s.pts), 'Points', '#f6b40e'],
      ['bolt', num(s.tokens), 'Tokens', '#f6b40e'], [MODES[tm].ic, tm, 'Mostly', MODES[tm].col]
    ].map(([i, b, l, c]) => `<div class="tile" style="box-shadow:none;background:var(--card2)"><span class="ti" style="background:${c}1f;color:${c}">${ic(i)}</span><span><b>${esc(b)}</b><small>${l}</small></span></div>`).join('');
    lastDone = S.sessions[0];
    openM('mSum');
  }
  save(); hud(); buzz('MEDIUM');
}
$('goBtn').onclick = startSession; $('hStart').onclick = startSession; $('stopBtn').onclick = stopSession;

/* ---------------- location ---------------- */
let watchId = null, simTarget = null, simSpeed = 1.4, realPos = null;
function gotReal(lat, lng) { const first = !realPos; realPos = {lat, lng, t: Date.now()}; S.realPos = [lat, lng, Date.now()]; if (first && X.weatherNow) X.weatherNow(); }
function startBrowserGPS() {
  if (watchId != null || !navigator.geolocation) { if (!me) setTest(true); return; }
  try {
    watchId = navigator.geolocation.watchPosition(p => {
      gotReal(p.coords.latitude, p.coords.longitude);
      if (S.opts.test) return;
      onPos(p.coords.latitude, p.coords.longitude, p.coords.speed, p.coords.accuracy, p.timestamp);
    }, () => { if (!S.opts.test && !me) { setTest(true); toast('No GPS here, test mode on'); } }, {enableHighAccuracy: true, maximumAge: 1000, timeout: 20000});
  } catch (e) { setTest(true); }
}
if (NATIVE && SK) {
  SK.addListener('location', d => { if (!d.sim) gotReal(d.lat, d.lng); if (!S.opts.test) onPos(d.lat, d.lng, d.speed, d.accuracy, d.time, d.alt, d.vacc, d.sim); });
  SK.addListener('locationError', () => {});
}
async function startGPS() {
  if (!(NATIVE && SK)) return startBrowserGPS();
  const st = (await SK.requestLocation({}).catch(() => ({}))).status;
  if (st === 'denied' || st === 'restricted') { toast('Location is off. Turn it on in Settings'); return; }
  SK.startTracking().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (!(NATIVE && SK)) return;
  if (document.hidden) { if (!sess) SK.stopTracking().catch(() => {}); save(); }
  else { SK.startTracking().catch(() => {}); refreshHealth(); runRaids(); renderAll(); }
});
function setTest(on) {
  // on iPhone, test mode is "practice": nothing reaches the server, and switching it off removes what was earned in practice
  if (NATIVE && on && !S.practice) S.practice = {pts: S.week.pts, tokens: S.tokens, own: []};
  if (NATIVE && !on && S.practice) {
    const pr = S.practice; S.practice = null; S.week.pts = pr.pts; S.tokens = Math.min(S.tokens, pr.tokens);
    pr.own.forEach(id => { delete S.own[id]; delete S.zl[id]; }); redrawAllOwn(); toast('Practice over: practice zones and points removed'); renderAll();
  }
  S.opts.test = on; $('sTest').checked = on; $('testBar').classList.toggle('on', on);
  if (on && !me) onPos(...(S.lastPos || DEFAULT), 0, 5, Date.now());
  save();
}
$$('#testBar button').forEach(b => b.onclick = () => { simSpeed = +b.dataset.s; $$('#testBar button').forEach(x => x.classList.toggle('on', x === b)); });
map.on('click', e => { if (S.opts.test) { if (bot) { toast('The bot is moving. Tap Bot to stop it first.'); return; } simTarget = e.latlng; follow = true; } else zoneInfo(e.latlng); });
map.on('contextmenu', e => zoneInfo(e.latlng));
/* ---------------- test bot: walks today's route and grabs tokens on the way, at 4x speed ---------------- */
let bot = null;
function botNext() {
  if (!me) return null;
  const rt = routeToday(), nextCp = rt.pts.findIndex((_, i) => !rt.done.includes(i));
  if (rt.line && rt.line.length > 2) { // follow the streets: one lap of the route line from the nearest point
    if (bot.li == null) { let bi = 0, bd = 1e9; rt.line.forEach((p, i) => { const d = map.distance(me, L.latLng(p[0], p[1])); if (d < bd) { bd = d; bi = i; } }); bot.li = bi; bot.steps = 0; }
    if (bot.steps > rt.line.length) return null;
    bot.steps++; bot.li = (bot.li + 1) % rt.line.length;
    return L.latLng(rt.line[bot.li][0], rt.line[bot.li][1]);
  }
  if (bot.detours < 3) { // grab a token close by first
    const t = tokensAround(me, 1).filter(t => map.distance(t.ll, me) < 90).sort((a, b) => map.distance(a.ll, me) - map.distance(b.ll, me))[0];
    if (t) { bot.detours++; return t.ll; }
  }
  bot.detours = 0;
  if (nextCp >= 0) return rt.pts[nextCp];
  if (!bot.home) { bot.home = true; return bot.start; }
  return null;
}
function botStop(msg) {
  if (!bot) return; clearInterval(bot.iv); bot = null; $('botBtn').classList.remove('on');
  if (msg) toast(msg);
}
$('botBtn').onclick = async () => {
  if (bot) { botStop('Bot stopped'); return; }
  if (!S.opts.test) setTest(true);
  if (!me) onPos(...(S.lastPos || DEFAULT), 0, 5, Date.now());
  show('map');
  if (!sess) await startSession();
  simTarget = null;
  bot = {start: me, detours: 0, home: false, t: Date.now(), target: null, speed: simSpeed};
  $('botBtn').classList.add('on'); follow = true; map.setZoom(17); toast('Bot is walking today’s route at 4× speed');
  bot.iv = setInterval(() => {
    if (!bot) return;
    if (!sess) return botStop();
    if (!bot.target) { bot.target = botNext(); if (!bot.target) { botStop(); toast('Bot finished the route'); setTimeout(stopSession, 900); return; } }
    bot.t += 500; // 4x: half a second of travel every 125 ms
    const sp = simSpeed, d = map.distance(me, bot.target), step = sp * .5;
    if (d <= step) { onPos(bot.target.lat, bot.target.lng, sp, 5, bot.t); bot.target = null; return; }
    const f = step / d; onPos(me.lat + (bot.target.lat - me.lat) * f, me.lng + (bot.target.lng - me.lng) * f, sp, 5, bot.t);
  }, 125);
};
window.__sk = {get S() { return S; }, get sess() { return sess; }, get me() { return me; }, routeToday, onPos, tokensAround, openChest, shareCard, renderCard, get bot() { return bot; }};
setInterval(() => {
  if (!S.opts.test || !simTarget || !me || bot) return;
  const d = map.distance(me, simTarget), step = simSpeed * .5;
  if (d <= step) { onPos(simTarget.lat, simTarget.lng, simSpeed, 5, Date.now()); simTarget = null; setTimeout(() => { if (!simTarget && me) onPos(me.lat, me.lng, 0, 5, Date.now()); }, 600); return; }
  const f = step / d; onPos(me.lat + (simTarget.lat - me.lat) * f, me.lng + (simTarget.lng - me.lng) * f, simSpeed, 5, Date.now());
}, 500);

/* ---------------- quests + streak ---------------- */
const QUEST_POOL = [
  {k: 'zones', n: [8, 15, 25], t: n => `Claim ${n} zones`, ic: 'hex', col: '#f2692a', rw: n => n * 8},
  {k: 'foot', n: [800, 1600, 3200], t: n => `Walk or run ${shortDist(n)}`, ic: 'walk', col: '#22b573', rw: n => Math.round(n / 16)},
  {k: 'tokens', n: [3, 6, 10], t: n => `Grab ${n} tokens`, ic: 'star', col: '#f6b40e', rw: n => n * 12},
  {k: 'steals', n: [1, 3, 5], t: n => `Take ${n} rival zone${n > 1 ? 's' : ''}`, ic: 'bolt', col: '#e5484d', rw: n => n * 40},
  {k: 'session', n: [1], t: () => 'Finish a 10-minute session', ic: 'clock', col: '#7c5cff', rw: () => 60}
];
function quests() {
  const d = dayNum(), td = today(), picks = [];
  const order = QUEST_POOL.map((q, i) => [hash(d, i, 77), q]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 3);
  for (const q of order) {
    const n = q.n[Math.floor(hash(d, q.k.length, 78) * q.n.length)];
    const prog = q.k === 'session' ? (S.sessions.some(s => dayKey(new Date(s.t)) === dayKey() && s.dur >= 600) ? 1 : 0) : (td[q.k] || 0);
    picks.push({id: q.k, title: q.t(n), ic: q.ic, col: q.col, n, prog: Math.min(prog, n), rw: q.rw(n)});
  }
  const w = sum(td.water);
  picks.push({id: 'water', title: `Drink ${num(S.goals.water)} ml of water`, ic: 'drop', col: '#1ca7e8', n: S.goals.water, prog: Math.min(w, S.goals.water), rw: 80});
  for (const p of picks) { p.done = p.prog >= p.n; p.claimed = td.quests.includes(p.id); }
  return picks;
}
function streakNow() { const d = dayNum(); return S.streak.last >= d - 1 ? S.streak.n : 0; }
function questHTML(q) {
  const pct = q.prog / q.n * 100, progTxt = q.id === 'foot' ? `${miOrKm(q.prog).toFixed(2)} / ${miOrKm(q.n).toFixed(2)} ${S.units}` : q.id === 'water' ? `${num(q.prog)} / ${num(q.n)} ml` : `${num(q.prog)} / ${num(q.n)}`;
  const right = q.claimed ? `<span class="rw" style="color:var(--mute)">Done</span>` : q.done ? `<button class="btn" data-q="${q.id}">Claim</button>` : `<span class="rw">+${q.rw}</span>`;
  return `<div class="quest${q.claimed ? ' done' : ''}"><span class="ico" style="background:${q.col}1f;color:${q.col}">${ic(q.ic)}</span><div class="grow"><b>${esc(q.title)}</b><div class="note">${esc(progTxt)}</div><div class="bar"><i style="width:${pct}%;background:${q.col}"></i></div></div>${right}</div>`;
}
function bindClaims(root) {
  root.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const q = quests().find(x => x.id === b.dataset.q); if (!q || !q.done || q.claimed) return;
    today().quests.push(q.id); S.tokens += q.rw; addPts(q.rw);
    const d = dayNum(); if (S.streak.last !== d) { S.streak.n = S.streak.last === d - 1 ? S.streak.n + 1 : 1; S.streak.last = d; }
    save(); renderQuests(); renderHome(); hud(); toast('+' + q.rw + ' tokens'); buzz('HEAVY');
  });
}
function renderQuests() {
  $('questList').innerHTML = quests().map(questHTML).join('') + `<p class="note" style="margin:14px 0 0;text-align:center">${ic('flame', 'width:14px;height:14px;vertical-align:-2px;color:#f2692a')} ${streakNow()}-day streak. Claim one quest a day to keep it. New quests at midnight.</p>`;
  bindClaims($('questList'));
}
const openQuests = () => { renderQuests(); openM('mQuests'); };
$('bQuests').onclick = openQuests; $('hQuests').onclick = openQuests; $('hQAll').onclick = openQuests;

/* ---------------- radar ---------------- */
function bearing(a, b) {
  const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
$('bRadar').onclick = () => {
  if (!me) { toast('Waiting for your location'); return; }
  const list = tokensAround(me, 3).map(t => ({...t, d: map.distance(me, t.ll)})).sort((a, b) => a.d - b.d).slice(0, 8);
  $('radarList').innerHTML = list.length ? list.map((t, i) => {
    const col = t.v === 200 ? '#7c5cff' : t.v === 50 ? '#1ca7e8' : '#f6b40e';
    return `<button class="item" data-i="${i}" style="border:0;text-align:left;width:100%;box-shadow:none;background:var(--card2)"><span class="ico" style="background:${col}1f;color:${col};font-weight:800">${t.v}</span><div class="grow"><b>${t.v === 200 ? 'Epic token' : t.v === 50 ? 'Rare token' : 'Token'}</b><small>${esc(shortDist(t.d))} away</small></div><svg class="i" viewBox="0 0 24 24" style="transform:rotate(${bearing(me, t.ll).toFixed(0)}deg);color:var(--or)"><path d="M12 20V4M5 11l7-7 7 7"/></svg></button>`;
  }).join('') : '<p class="empty">No tokens nearby. New ones appear every day.</p>';
  $('radarList').querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const t = list[+b.dataset.i]; follow = false; map.setView(t.ll, 18); $('mRadar').classList.remove('on'); });
  openM('mRadar');
};

/* ---------------- Apple Health ---------------- */
let H = null;
async function refreshHealth() {
  if (!(NATIVE && SK && S.health)) return;
  const r = await SK.healthToday().catch(() => null);
  if (r && r.ok) { H = r; renderAll(); }
}
async function connectHealth() {
  if (!(NATIVE && SK)) { toast('Apple Health works in the iPhone app'); return; }
  const a = await SK.healthAvailable().catch(() => ({}));
  if (!a.available) { toast('Apple Health is not available'); return; }
  const r = await SK.healthAuthorize().catch(() => ({}));
  S.health = !!r.ok; save(); await refreshHealth(); renderAll(); if (S.health) toast('Apple Health connected');
}
$('bHealth').onclick = connectHealth; $('bHealthTop').onclick = connectHealth;

/* ---------------- metrics ---------------- */
function sessFoot(s) { return (s.byMode.Walking || 0) + (s.byMode.Running || 0); }
function todayFromSessions() {
  const k = dayKey(); let foot = 0, bike = 0, act = 0;
  for (const s of S.sessions) { if (dayKey(new Date(s.t)) !== k) continue; foot += sessFoot(s); bike += s.byMode.Cycling || 0; act += s.activeSec || 0; }
  if (sess) { foot += sessFoot(sess); bike += sess.byMode.Cycling || 0; act += sess.activeSec; }
  return {foot, bike, act};
}
function metrics() {
  const t = todayFromSessions();
  if (H) return {steps: H.steps || 0, meters: (H.walkRunMeters || 0) + (H.cycleMeters || 0), kcal: H.activeKcal || 0, act: t.act, src: 'Apple Health'};
  return {steps: t.foot / 0.76, meters: t.foot + t.bike, kcal: t.foot / 1000 * 60 + t.bike / 1000 * 25, act: t.act, src: 'estimates from your sessions'};
}

/* ---------------- home ---------------- */
function renderHome() {
  const h = new Date().getHours();
  $('hGreet').textContent = (h < 12 ? 'Good morning,' : h < 17 ? 'Good afternoon,' : 'Good evening,');
  // day strip: this week, dot = had a session
  const ws = weekStart(), active = new Set(S.sessions.map(s => dayKey(new Date(s.t))));
  $('dayStrip').innerHTML = Array.from({length: 7}, (_, i) => {
    const d = new Date(ws); d.setDate(d.getDate() + i); const k = dayKey(d);
    return `<div class="${k === dayKey() ? 'on' : ''}${active.has(k) ? '' : ' nod'}">${esc(d.toLocaleDateString(undefined, {weekday: 'narrow'}))}<b>${d.getDate()}</b><i></i></div>`;
  }).join('');
  $('chestBox').innerHTML = chestHTML(); if ($('chestBtn')) $('chestBtn').onclick = openChest;
  $('routeCard').innerHTML = routeCardHTML(); $('rtShow').onclick = showRoute;
  $('homeRank').innerHTML = homeRankHTML(); $('hrAll').onclick = () => show('rank');
  X.home && X.home();
  const m = metrics(), w = sum(today().water);
  const parts = [m.steps / S.goals.steps, w / S.goals.water, m.act / 1800].map(x => Math.min(1, x));
  const score = Math.round(sum(parts) / 3 * 100);
  $('hRing').innerHTML = ringSvg(96, 10, score / 100, '#f2692a');
  $('hPct').innerHTML = `${score}<small>/100</small>`;
  $('hHeadline').textContent = score >= 100 ? 'Goals crushed!' : score >= 60 ? "You're doing great" : score > 0 ? 'Keep it going' : 'Ready to roll';
  $('hSub').textContent = score >= 100 ? 'All three daily goals done. Go claim more streets.' : `You're ${100 - score}% away from today's goals: steps, water and active minutes.`;
  $('hMinis').innerHTML = [[num(m.steps), 'steps'], [num(w), 'ml water'], [Math.round(m.act / 60), 'active min']].map(([b, s]) => `<div class="mini"><b>${b}</b><small>${s}</small></div>`).join('');
  const wk = S.sessions.filter(s => s.t >= ws.getTime()).reduce((a, s) => a + s.m - (s.byMode.Driving || 0), 0);
  $('hTiles').innerHTML = [
    ['hex', num(Object.keys(S.own).length), 'Zones held', TEAMS[S.team].col], ['star', num(S.tokens), 'Tokens', '#f6b40e'],
    ['route', miOrKm(wk).toFixed(1) + '<span class="u">' + S.units + '</span>', 'This week', '#22b573'], ['flame', streakNow() + '<span class="u">days</span>', 'Streak', '#e5484d']
  ].map(([i, b, l, c]) => `<div class="tile"><span class="ti" style="background:${c}1f;color:${c}">${ic(i)}</span><span><b>${b}</b><small>${l}</small></span></div>`).join('');
  const tokTile = $('hTiles').children[1]; if (tokTile) { tokTile.style.cursor = 'pointer'; tokTile.onclick = openShop; }
  $('hQuestList').innerHTML = quests().slice(0, 3).map(questHTML).join('');
  bindClaims($('hQuestList'));
  setTimeout(() => bindSess($('hSessions')), 0);
  $('hSessions').innerHTML = S.sessions.length ? S.sessions.slice(0, 3).map(sessHTML).join('') : '<div class="item"><span class="ico" style="background:var(--orbg);color:var(--or)">' + ic('route') + '</span><div class="grow"><b>No sessions yet</b><small>Tap START SESSION and go claim your first streets</small></div></div>';
}
function sessHTML(s) {
  const d = new Date(s.t), tm = topMode(s), M = MODES[tm];
  return `<div class="item" data-s="${S.sessions.indexOf(s)}" style="cursor:pointer"><div class="datebadge"><span>${esc(d.toLocaleDateString(undefined, {weekday: 'short'}).toUpperCase())}</span><b>${d.getDate()}</b></div><div class="grow"><b>${esc(tm === 'Idle' ? 'Session' : tm)} · ${s.zones} zones</b><small>${esc(distTxt(s.m))} · ${esc(fmtTime(s.dur))} · ${num(s.pts)} pts</small></div><span class="tag" style="background:${M.col}1a;color:${M.col}">${M.mult}× </span></div>`;
}

/* ---------------- analytics ---------------- */
function renderStats() {
  const m = metrics(), w = sum(today().water);
  $('sDate').textContent = new Date().toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'});
  const r = (sz, st, f, c) => { const rr = (sz - st) / 2, cc = 2 * Math.PI * rr, ff = Math.max(0, Math.min(1, f)); return `<circle cx="60" cy="60" r="${rr}" fill="none" stroke="${c}" stroke-opacity=".14" stroke-width="${st}"/>` + (ff > 0 ? `<circle cx="60" cy="60" r="${rr}" fill="none" stroke="${c}" stroke-width="${st}" stroke-linecap="round" stroke-dasharray="${cc * ff} ${cc}" transform="rotate(-90 60 60)"/>` : ''); };
  $('rings').innerHTML = r(120, 11, m.steps / S.goals.steps, '#f2692a') + r(92, 11, w / S.goals.water, '#1ca7e8') + r(64, 11, m.act / 1800, '#22b573');
  $('legend').innerHTML =
    `<div><i style="background:#f2692a"></i><span><b>${num(m.steps)}</b> / ${num(S.goals.steps)} steps</span></div>` +
    `<div><i style="background:#1ca7e8"></i><span><b>${num(w)}</b> / ${num(S.goals.water)} ml</span></div>` +
    `<div><i style="background:#22b573"></i><span><b>${Math.round(m.act / 60)}</b> / 30 active min</span></div>` +
    `<div style="font-size:12px">${esc(distTxt(m.meters))} · ${num(m.kcal)} kcal</div>`;
  // months
  const months = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push({y: d.getFullYear(), mo: d.getMonth(), l: d.toLocaleDateString(undefined, {month: 'short'}), m: 0, n: 0, z: 0}); }
  for (const s of S.sessions) { const d = new Date(s.t), x = months.find(o => o.y === d.getFullYear() && o.mo === d.getMonth()); if (x) { x.m += s.m - (s.byMode.Driving || 0); x.n++; x.z += s.zones; } }
  const mx = Math.max(1, ...months.map(o => o.m)), cur = months[5];
  $('mGoal').textContent = 'on foot and bike';
  $('months').innerHTML = months.map((o, i) => `<div class="${i === 5 ? 'cur' : ''}"><i style="height:${Math.max(5, o.m / mx * 120)}px"></i><span>${esc(o.l)}</span></div>`).join('');
  $('mTotals').innerHTML = [[miOrKm(cur.m).toFixed(1) + '<span class="u">' + S.units + '</span>', 'This month'], [cur.n, 'Sessions'], [num(cur.z), 'Zones claimed']].map(([b, l]) => `<div><b style="font-size:19px;display:block">${b}</b><small class="note">${l}</small></div>`).join('');
  // modes last 30 days
  const since = Date.now() - 30 * 864e5, bm = {Walking: 0, Running: 0, Cycling: 0, Driving: 0};
  for (const s of S.sessions) if (s.t >= since) for (const k in bm) bm[k] += s.byMode[k] || 0;
  const tot = Math.max(1, sum(Object.values(bm)));
  $('modeRows').innerHTML = Object.entries(bm).map(([k, v]) => `<div class="mrow"><span style="color:${MODES[k].col}">${ic(MODES[k].ic, 'width:20px;height:20px')}</span><span>${k}</span><div class="bar"><i style="width:${v / tot * 100}%;background:${MODES[k].col}"></i></div><b>${Math.round(v / tot * 100)}%</b></div>`).join('') +
    `<p class="note" style="margin:8px 0 0">Walking and running pay 3× points, cycling 2×, driving 1×.</p>`;
  // week
  const days = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push({k: dayKey(d), l: d.toLocaleDateString(undefined, {weekday: 'short'}).slice(0, 2), m: 0, t: i === 0}); }
  for (const s of S.sessions) { const d = days.find(x => x.k === dayKey(new Date(s.t))); if (d) d.m += s.m - (s.byMode.Driving || 0); }
  const wmx = Math.max(1, ...days.map(d => d.m));
  $('weekTot').textContent = distTxt(sum(days.map(d => d.m)));
  $('weekChart').innerHTML = days.map(d => `<div class="${d.t ? 'today' : ''}"><i style="height:${Math.max(5, d.m / wmx * 85)}px"></i><span>${esc(d.l)}</span></div>`).join('');
  $('healthState').textContent = S.health ? 'Connected' : 'Not connected';
  $('bHealth').style.display = S.health ? 'none' : '';
  $('healthNote').textContent = S.health ? 'Steps, distance and active calories come from Apple Health.' : `Showing ${m.src}. Connect for your real steps, distance and calories.`;
  $('sessCount').textContent = S.sessions.length ? S.sessions.length + ' total' : '';
  $('sessList').innerHTML = S.sessions.length ? S.sessions.slice(0, 30).map(sessHTML).join('') : '<p class="empty">No sessions yet.</p>';
  bindSess($('sessList'));
}

/* ---------------- log ---------------- */
const MEALS = [['Breakfast', 'sunrise', '#f6b40e'], ['Lunch', 'sun', '#f2692a'], ['Dinner', 'moon', '#7c5cff'], ['Snack', 'cookie', '#22b573']];
function renderLog() {
  const d = today(), w = sum(d.water), g = S.goals.water, pct = Math.min(100, Math.round(w / g * 100));
  $('waterGoalTxt').textContent = 'Goal ' + num(g) + ' ml';
  $('bottleFill').style.height = pct + '%'; $('bottlePct').textContent = pct + '%';
  $('waterBig').innerHTML = `${num(w)}<span class="u">ml</span><div class="note" style="margin-top:4px;font-weight:500">${num(Math.max(0, g - w))} ml to go</div>`;
  const kin = sum(d.food.map(f => f.k || 0)), kout = metrics().kcal;
  $('kIn').textContent = num(kin); $('kOut').textContent = num(kout); $('kNet').textContent = num(kin - kout);
  const html = MEALS.map(([m, i, c]) => {
    const items = d.food.map((f, idx) => ({...f, idx})).filter(f => f.m === m);
    if (!items.length) return '';
    const total = sum(items.map(f => f.k || 0));
    return `<div class="meal"><h4><span style="color:${c}">${ic(i, 'width:16px;height:16px')}</span>${m}<b>${total ? num(total) + ' kcal' : ''}</b></h4><div class="list">` +
      items.map(f => `<div class="item"><div class="grow"><b>${esc(f.n)}</b><small>${esc(new Date(f.t).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'}))}</small></div><b>${f.k ? num(f.k) : ''}</b><button class="x" data-i="${f.idx}" aria-label="Remove">×</button></div>`).join('') + '</div></div>';
  }).join('');
  $('foodList').innerHTML = html || `<p class="empty">${ic('fork', 'width:30px;height:30px;display:block;margin:4px auto 8px;color:#d2d2d6')}Nothing logged yet today.</p>`;
  $('foodList').querySelectorAll('.x').forEach(b => b.onclick = () => { today().food.splice(+b.dataset.i, 1); save(); renderLog(); });
  $('recentWrap').style.display = S.recentFood.length ? '' : 'none';
  $('recent').innerHTML = S.recentFood.map((f, i) => `<button class="btn ghost small" data-i="${i}">${ic('plus', 'width:14px;height:14px')}${esc(f.n)}${f.k ? ' · ' + num(f.k) : ''}</button>`).join('');
  $('recent').querySelectorAll('button').forEach(b => b.onclick = () => { const f = S.recentFood[+b.dataset.i]; addFood(f.n, f.k, mealNow()); });
}
function addWater(ml) {
  today().water.push(ml); save(); renderLog(); hud(); toast('+' + ml + ' ml water'); buzz('LIGHT');
  if (S.opts.healthWater && NATIVE && SK) SK.healthWriteWater({ml}).catch(() => {});
}
$$('[data-ml]').forEach(b => b.onclick = () => addWater(+b.dataset.ml));
$('bWaterUndo').onclick = () => { if (today().water.pop() != null) { save(); renderLog(); } };
$('bWaterCustom').onclick = () => { $('wAmt').value = ''; openM('mWater'); setTimeout(() => $('wAmt').focus(), 60); };
$('wSave').onclick = () => { const v = Math.round(+$('wAmt').value); if (v > 0 && v <= 3000) { addWater(v); $('mWater').classList.remove('on'); } else $('wAmt').focus(); };
const mealNow = () => { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snack'; };
let fMeal = 'Lunch';
function setMeal(m) { fMeal = m; $$('#fMeal button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); }
$$('#fMeal button').forEach(b => b.onclick = () => setMeal(b.dataset.m));
function addFood(n, k, m) {
  today().food.push({n, k, m, t: Date.now()});
  S.recentFood = [{n, k}, ...S.recentFood.filter(f => f.n.toLowerCase() !== n.toLowerCase())].slice(0, 8);
  save(); renderLog(); toast('Logged ' + n);
}
/* food picker: built-in list by cuisine, online search (Open Food Facts, free) and barcode scan */
const CATS = Object.keys(window.FOODS || {});
let fCat = 'All', fSel = null, fQty = 1, fOnlineRes = [];
const ALLFOODS = CATS.flatMap(c => FOODS[c].map(([n, sv, k]) => ({n, sv, k, c})));
function openFood() {
  setMeal(mealNow()); fSel = null; fQty = 1; fOnlineRes = []; $('fQ').value = ''; $('fName').value = ''; $('fKcal').value = '';
  fCat = S.recentFood.length ? 'Recent' : 'All'; renderFood(); openM('mFood');
}
$('bAddFood').onclick = openFood;
function renderFood() {
  const cats = (S.recentFood.length ? ['Recent'] : []).concat(['All'], CATS);
  const typing = !!$('fQ').value.trim();
  $('fCats').innerHTML = cats.map(c => `<button data-c="${esc(c)}" class="${c === fCat && !typing ? 'on' : ''}">${esc(c)}</button>`).join('');
  $('fCats').querySelectorAll('button').forEach(b => b.onclick = () => { fCat = b.dataset.c; fOnlineRes = []; $('fQ').value = ''; fSel = null; renderFood(); });
  const q = $('fQ').value.trim().toLowerCase();
  let list;
  if (fOnlineRes.length) list = fOnlineRes;
  else if (q) list = ALLFOODS.filter(f => f.n.toLowerCase().includes(q)).concat(S.recentFood.filter(f => f.n.toLowerCase().includes(q) && !ALLFOODS.some(a => a.n === f.n)).map(f => ({n: f.n, sv: '1 serving', k: f.k, c: 'Recent'})));
  else if (fCat === 'Recent') list = S.recentFood.map(f => ({n: f.n, sv: f.sv || '1 serving', k: f.k, c: 'Recent'}));
  else if (fCat === 'All') list = ALLFOODS;
  else list = ALLFOODS.filter(f => f.c === fCat);
  list = list.slice(0, 80);
  $('fList').innerHTML = list.length ? list.map((f, i) => `<div class="item" data-i="${i}"><div class="grow"><b>${esc(f.n)}</b><small>${esc(f.sv)}${f.src ? ' · <span class="src">' + esc(f.src) + '</span>' : (q && f.c && f.c !== 'Recent' ? ' · ' + esc(f.c) : '')}</small></div><span class="kc">${num(f.k)}<small>kcal</small></span></div>`).join('')
    : `<p class="empty">${q ? 'Not in the list. Tap “Search online” or enter it yourself.' : 'Nothing here yet.'}</p>`;
  $('fList').querySelectorAll('[data-i]').forEach(el => el.onclick = () => { fSel = list[+el.dataset.i]; fQty = 1; renderFoodPick(); });
  $('fOnline').style.display = q && !fOnlineRes.length ? '' : 'none';
  renderFoodPick();
}
function renderFoodPick() {
  if (!fSel) { $('fPick').innerHTML = ''; return; }
  const tot = Math.round(fSel.k * fQty);
  $('fPick').innerHTML = `<b>${esc(fSel.n)}</b><small class="note">${esc(fSel.sv)} = ${num(fSel.k)} kcal</small><div class="row"><div class="qty"><button id="fMinus">−</button><span>${fQty}</span><button id="fPlus">+</button></div><span class="tot">${num(tot)} kcal</span><button class="btn small" id="fAdd">Add</button></div>`;
  $('fMinus').onclick = () => { fQty = Math.max(.5, fQty - (fQty > 1 ? 1 : .5)); renderFoodPick(); };
  $('fPlus').onclick = () => { fQty = Math.min(10, fQty < 1 ? 1 : fQty + 1); renderFoodPick(); };
  $('fAdd').onclick = () => { addFood((fQty !== 1 ? fQty + '× ' : '') + fSel.n.slice(0, 50), tot, fMeal); $('mFood').classList.remove('on'); };
}
let fqT = 0; $('fQ').oninput = () => { fOnlineRes = []; fSel = null; clearTimeout(fqT); fqT = setTimeout(renderFood, 120); };
// Open Food Facts: free, open database of packaged foods (no key). Works in the app; the preview can't reach the internet.
const OFF = 'https://world.openfoodfacts.org';
function offItem(p) {
  const nu = p.nutriments || {}, qty = parseFloat(p.serving_quantity);
  let k = nu['energy-kcal_serving'], sv = p.serving_size;
  if (!(k > 0) && nu['energy-kcal_100g'] > 0) { if (qty > 0) k = nu['energy-kcal_100g'] * qty / 100; else { k = nu['energy-kcal_100g']; sv = '100 g'; } }
  if (!(k > 0)) return null;
  return {n: [p.product_name, p.brands && p.brands.split(',')[0]].filter(Boolean).join(' · ').slice(0, 60) || 'Food', sv: sv || '1 serving', k: Math.round(k), src: 'Open Food Facts'};
}
async function offGet(url) { const r = await fetch(url, {headers: {'Accept': 'application/json'}}); if (!r.ok) throw new Error(r.status); return r.json(); }
$('fOnline').onclick = async () => {
  const q = $('fQ').value.trim(); if (!q) return;
  $('fOnline').querySelector('span').textContent = 'Searching…';
  try {
    const d = await offGet(`${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&fields=product_name,brands,nutriments,serving_size,serving_quantity`);
    fOnlineRes = (d.products || []).map(offItem).filter(Boolean);
    if (!fOnlineRes.length) toast('Nothing found online. Enter it yourself below.');
  } catch (e) { toast('Online search needs internet. Enter it yourself below.'); }
  $('fOnline').querySelector('span').textContent = 'Search online'; renderFood();
};
$('fScan').onclick = async () => {
  if (!(NATIVE && P.SKNative && P.SKNative.scanBarcode)) { toast('Barcode scan works in the iPhone app'); return; }
  try {
    const r = await P.SKNative.scanBarcode(); if (!r || !r.code) return;
    toast('Looking up ' + r.code + '…');
    const d = await offGet(`${OFF}/api/v2/product/${encodeURIComponent(r.code)}.json?fields=product_name,brands,nutriments,serving_size,serving_quantity`);
    const it = d.product && offItem(d.product);
    if (it) { fSel = it; fQty = 1; renderFoodPick(); buzz('HEAVY'); }
    else { $('fMan').open = true; toast('Product not found. Enter it yourself below.'); }
  } catch (e) { if (!String(e && e.message || e).includes('cancel')) toast('Couldn’t look that up. Check your internet.'); }
};
$('fSave').onclick = () => {
  const n = $('fName').value.trim(); if (!n) { $('fName').focus(); return; }
  const k = Math.max(0, Math.min(5000, parseInt($('fKcal').value, 10) || 0));
  addFood(n.slice(0, 60), k, fMeal); $('mFood').classList.remove('on');
};

/* ---------------- ranks ---------------- */
/* ---------------- countries, flags, leaderboard scopes ---------------- */
const COUNTRIES = [['US','United States'],['IN','India'],['MX','Mexico'],['CA','Canada'],['GB','United Kingdom'],['AE','United Arab Emirates'],['AU','Australia'],['BR','Brazil'],['CN','China'],['JP','Japan'],['KR','South Korea'],['DE','Germany'],['FR','France'],['IT','Italy'],['ES','Spain'],['NL','Netherlands'],['IE','Ireland'],['PH','Philippines'],['PK','Pakistan'],['BD','Bangladesh'],['LK','Sri Lanka'],['NP','Nepal'],['SA','Saudi Arabia'],['QA','Qatar'],['SG','Singapore'],['MY','Malaysia'],['ID','Indonesia'],['TH','Thailand'],['VN','Vietnam'],['NG','Nigeria'],['KE','Kenya'],['ZA','South Africa'],['EG','Egypt'],['TR','Turkey'],['RU','Russia'],['PL','Poland'],['SE','Sweden'],['NO','Norway'],['PT','Portugal'],['AR','Argentina'],['CO','Colombia'],['CL','Chile'],['PE','Peru'],['NZ','New Zealand'],['JM','Jamaica'],['GH','Ghana'],['IL','Israel'],['UA','Ukraine'],['GR','Greece'],['CH','Switzerland']];
const CNAME = Object.fromEntries(COUNTRIES);
const flag = cc => cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map(c => 0x1F1A5 + c.charCodeAt(0))) : '🏳️';
const flagHTML = cc => `<span class="flag" title="${esc(CNAME[cc] || cc || '')}">${flag(cc)}</span>`;
function guessCountry() { try { const r = new Intl.Locale(navigator.language).maximize().region; if (CNAME[r]) return r; } catch (e) {} return 'US'; }
const myNat = () => S.nat || guessCountry();
const hereCC = () => (S.area && S.area.cc) || myNat();
const hereName = () => S.area ? (S.area.city ? S.area.city + (S.area.region ? ', ' + S.area.region : '') : CNAME[S.area.cc] || 'Near you') : 'Near you';
// where you are: the phone turns your position into a town name (free, on the phone). Checked at most once a day or after moving ~10 km.
let geoBusy = false;
async function updateArea(ll) {
  if (geoBusy || !ll) return;
  if (S.area && S.area.t > Date.now() - 864e5 && L.latLng(S.area.lat, S.area.lng).distanceTo(ll) < 10000) return;
  geoBusy = true;
  try {
    let a = null;
    if (NATIVE && P.SKNative && P.SKNative.reverseGeocode) a = await P.SKNative.reverseGeocode({lat: ll.lat, lng: ll.lng});
    else if (ll.lat > 40.2 && ll.lat < 40.45 && ll.lng > -74.75 && ll.lng < -74.45) a = {city: 'Plainsboro', region: 'NJ', cc: 'US'}; // preview map area
    if (a && a.cc) { S.area = {city: a.city || '', region: a.region || '', cc: a.cc.toUpperCase(), lat: ll.lat, lng: ll.lng, t: Date.now()}; save(); if (cur === 'rank') renderRank(); if (cur === 'home') renderHome(); }
  } catch (e) {}
  geoBusy = false;
}
// nationality mix of players by where they live (computer players until multiplayer)
const MIX = {US: ['US','US','US','US','US','US','IN','IN','MX','MX','CN','KR','PH','GB','CA','NG','JM','BR','PK','VN'], IN: ['IN'], MX: ['MX','MX','MX','MX','US'], AE: ['AE','IN','IN','IN','PK','PH','PH','EG','GB','LK','BD','NP','SA'], GB: ['GB','GB','GB','GB','IN','PK','PL','IE','NG','BD'], CA: ['CA','CA','CA','CA','IN','CN','PH','US','PK','FR']};
const FIRST = {US: ['Jake','Emily','Tyler','Ashley','Marcus','Kayla','Ryan','Madison','DeShawn','Brooke','Coach Ray','Big Mike'], IN: ['Rohan','Priya','Arjun','Ananya','Vikram','Sneha','Karthik','Divya','Aditya','Meera','Rahul','Kavya'], MX: ['Diego','Sofia','Mateo','Valentina','Carlos','Lucia','Javier','Camila'], CN: ['Wei','Li Na','Chen','Mei'], KR: ['Minjun','Jiwoo','Seo-yeon'], PH: ['Paolo','Angel','Mark','Joy'], GB: ['Oliver','Amelia','Harry','Isla','George'], CA: ['Liam','Chloe','Noah','Ava'], NG: ['Chidi','Ada','Tunde'], JM: ['Andre','Shanice'], BR: ['Lucas','Gabriela','Rafael'], PK: ['Ali','Ayesha','Hamza'], VN: ['Minh','Linh'], AE: ['Khalid','Fatima','Saeed','Mariam'], EG: ['Omar','Nour'], LK: ['Nuwan','Dilini'], BD: ['Rafi','Nusrat'], NP: ['Bibek','Sita'], SA: ['Faisal','Lama'], PL: ['Kuba','Zofia'], IE: ['Sean','Aoife'], FR: ['Hugo','Léa']};
const LAST = 'ABCDEFGHJKLMNPRSTVW';
function playerName(cc, seed) { const f = FIRST[cc] || ['Alex','Sam','Kai','Noor','Ravi','Mia','Leo','Yara']; const n = f[Math.floor(hash(seed, 1, 77) * f.length)]; const r = hash(seed, 2, 78); return r < .4 ? n + ' ' + LAST[Math.floor(hash(seed, 3, 79) * LAST.length)] : r < .7 ? n + '_' + ['runs','rides','walks','kings','fit','x'][Math.floor(hash(seed, 4, 80) * 6)] : n; }
const TEAMK = Object.keys(TEAMS);
function makePlayers(key, n, scale, natPool) {
  const ws = weekStart(), hrs = Math.max(20, (Date.now() - ws.getTime()) / 36e5), w = weekNum(), out = []; // early in the week the top players already have a head start
  let ks = 0; for (const ch of key) ks = (ks * 31 + ch.charCodeAt(0)) % 100003;
  for (let i = 0; i < n; i++) {
    const seed = ks * 101 + i, cc = natPool[Math.floor(hash(seed, w % 7, 81) * natPool.length)];
    const rate = 6 + 24 * Math.pow(hash(seed, 5, 82), 1.6);
    out.push({n: playerName(cc, seed + w * 13), t: TEAMK[Math.floor(hash(seed, 6, 83) * 3)], cc, p: Math.floor(rate * .45 * scale * hrs * (.7 + .6 * hash(i, w, 3)))});
  }
  return out;
}
function leaderboard(scope = S.rkScope) {
  if (S.week.id !== weekKey()) S.week = {id: weekKey(), pts: 0};
  const here = hereCC(), country = S.rkCountry || here;
  let pl, size;
  if (scope === 'area') { pl = makePlayers('area:' + hereName(), 14, 1, MIX[here] || [here]); size = 15; }
  else if (scope === 'country') { pl = makePlayers('cty:' + country, 25, 4, MIX[country] || [country]); size = country === here ? 18400 : 9000 + Math.floor(hash(country.charCodeAt(0), country.charCodeAt(1), 9) * 60000); }
  else { const all = COUNTRIES.map(c => c[0]); pl = makePlayers('world', 30, 10, all.concat(['US','US','IN','IN','IN','BR','MX','GB'])); size = 412000; }
  pl.sort((a, b) => b.p - a.p);
  const me = {n: S.name || 'You', t: S.team, cc: myNat(), p: S.week.pts, me: true};
  const inThis = scope !== 'country' || country === here;
  if (!inThis) return {pl, me: null, size, rank: 0};
  let rank = pl.filter(p => p.p > me.p).length + 1;
  if (scope !== 'area' && rank > pl.length) { // not in the top: estimate place among everyone
    const low = pl[pl.length - 1].p; rank = pl.length + Math.max(1, Math.round((size - pl.length) * (1 - Math.min(1, me.p / Math.max(1, low)) * .97)));
  }
  if (rank <= pl.length) { pl.splice(rank - 1, 0, me); }
  return {pl, me, size, rank};
}
$$('#rkScope button').forEach(b => b.onclick = () => { S.rkScope = b.dataset.sc; save(); renderRank(); });
let ctCb = null;
function pickCountry(title, cb) {
  ctCb = cb; $('ctTitle').firstChild.textContent = title + ' '; $('ctQ').value = ''; listCountries(); openM('mCountry');
}
function listCountries() {
  const q = $('ctQ').value.trim().toLowerCase();
  $('ctList').innerHTML = COUNTRIES.filter(([c, n]) => !q || n.toLowerCase().includes(q) || c.toLowerCase() === q).map(([c, n]) => `<div class="item" data-cc="${c}" style="cursor:pointer"><span style="font-size:26px">${flag(c)}</span><div class="grow"><b>${esc(n)}</b></div></div>`).join('');
  $('ctList').querySelectorAll('[data-cc]').forEach(el => el.onclick = () => { $('mCountry').classList.remove('on'); ctCb && ctCb(el.dataset.cc); });
}
$('ctQ').oninput = listCountries;
const natLabel = () => flag(myNat()) + '  ' + (CNAME[myNat()] || myNat());

/* ---------------- profile ---------------- */
function badgeList() {
  const zones = Object.keys(S.own).length, foot = sum(S.sessions.map(sessFoot));
  const waterDays = Object.values(S.days).filter(d => sum(d.water || []) >= S.goals.water).length;
  return [
    ['hex', 'First zone', zones >= 1], ['crown', '50 zones', zones >= 50], ['shield', '250 zones', zones >= 250], ['bolt', 'First steal', S.steals >= 1],
    ['walk', '5 km on foot', foot >= 5000], ['run', 'Marathon total', foot >= 42195], ['flame', '7-day streak', S.streak.n >= 7], ['star', '1,000 tokens', S.tokens >= 1000],
    ['drop', 'Water goal ×3', waterDays >= 3], ['car', 'Road trip', S.sessions.some(s => (s.byMode.Driving || 0) > 1000)], ['clock', '10 sessions', S.sessions.length >= 10], ['trophy', 'Level 10', lvlOf(S.xp) >= 10], ['flag', 'Route master', S.routesDone >= 1], ['gift', '7-day chest', S.chest.n >= 7]
  ];
}
function renderProfile() {
  const l = lvlOf(S.xp), t = TEAMS[S.team];
  $('ppAv').innerHTML = AV.svg(S.av, t.col); $('ppAv').classList.add('avimg');
  $('ppName').textContent = S.name || 'Walker'; $('ppCrew').textContent = t.name + ' · Level ' + l;
  $('ppXp').style.width = ((S.xp - xpFor(l)) / (xpFor(l + 1) - xpFor(l)) * 100) + '%';
  $('ppXpTxt').textContent = `${num(S.xp - xpFor(l))} / ${num(xpFor(l + 1) - xpFor(l))} XP to level ${l + 1}`;
  const rank = leaderboard("area").rank;
  $('ppStats').innerHTML = [[num(Object.keys(S.own).length), 'zones'], ['#' + rank, 'this week'], [streakNow(), 'day streak'], [num(S.tokens), 'tokens'], [num(S.sessions.length), 'sessions'], [distTxt(sum(S.sessions.map(s => s.m))), 'all time']]
    .map(([b, l2]) => `<div class="mini"><b>${esc(b)}</b><small>${esc(l2)}</small></div>`).join('');
  $('badges').innerHTML = badgeList().map(([i, n, got]) => `<div class="bdg${got ? ' got' : ''}"><i>${ic(i)}</i>${esc(n)}</div>`).join('');
}
$('hAv').onclick = () => { renderProfile(); openM('mProf'); };

/* ---------------- settings ---------------- */
$('sNat').onclick = () => pickCountry('Your nationality', cc => { S.nat = cc; save(); renderSettings(); });
function renderSettings() {
  $('sNat').textContent = natLabel();
  X.settings && X.settings();
  $('sName').value = S.name; $('sSteps').value = S.goals.steps; $('sWater').value = S.goals.water;
  $('sRemind').checked = S.opts.remind; $('sDaily').checked = S.opts.daily; $('sHealthWater').checked = S.opts.healthWater; $('sAwake').checked = S.opts.awake; $('sTest').checked = S.opts.test;
  $$('#sUnits button').forEach(b => b.classList.toggle('on', b.dataset.u === S.units));
  $('homeNote').textContent = S.home ? 'On. Zones within 150 m of home stay private.' : 'Off. Hide the zones around your home.';
  $('bHomeTxt').textContent = S.home ? 'Clear' : 'Set here';
}
const openSettings = () => { renderSettings(); $('mProf').classList.remove('on'); openM('mSet'); };
$('bSettings').onclick = openSettings; $('bSettings2').onclick = openSettings;
$('sName').onchange = () => { S.name = $('sName').value.trim().slice(0, 20) || 'Walker'; save(); hud(); };
$('sSteps').onchange = () => { S.goals.steps = Math.max(500, Math.min(60000, +$('sSteps').value || 8000)); save(); renderAll(); };
$('sWater').onchange = () => { S.goals.water = Math.max(250, Math.min(8000, +$('sWater').value || 2500)); save(); renderAll(); };
$$('#sUnits button').forEach(b => b.onclick = () => { S.units = b.dataset.u; save(); renderSettings(); renderAll(); });
$('sAwake').onchange = () => { S.opts.awake = $('sAwake').checked; save(); };
$('sTest').onchange = () => setTest($('sTest').checked);
$('sHealthWater').onchange = async () => {
  S.opts.healthWater = $('sHealthWater').checked;
  if (S.opts.healthWater && NATIVE && SK && !S.health) { const r = await SK.healthAuthorize().catch(() => ({})); S.health = !!r.ok; }
  save();
};
$('sRemind').onchange = async () => {
  S.opts.remind = $('sRemind').checked; save();
  if (!NOTIF) { if (S.opts.remind) toast('Reminders work in the iPhone app'); return; }
  const ids = [101, 102, 103, 104, 105, 106, 107];
  await NOTIF.cancel({notifications: ids.map(id => ({id}))}).catch(() => {});
  if (!S.opts.remind) return;
  const perm = await NOTIF.requestPermissions().catch(() => ({}));
  if (perm.display !== 'granted') { S.opts.remind = false; $('sRemind').checked = false; save(); toast('Notifications are off in Settings'); return; }
  await NOTIF.schedule({notifications: ids.map((id, i) => ({id, title: 'Water break', body: 'Time for a glass of water. Log it in Stepzone.', schedule: {on: {hour: 9 + i * 2, minute: 0}, allowWhileIdle: true}}))}).catch(() => {});
  toast('Water reminders on');
};
$('sDaily').onchange = async () => {
  S.opts.daily = $('sDaily').checked; save();
  if (!NOTIF) { if (S.opts.daily) toast('Reminders work in the iPhone app'); return; }
  await NOTIF.cancel({notifications: [{id: 200}]}).catch(() => {});
  if (!S.opts.daily) return;
  const perm = await NOTIF.requestPermissions().catch(() => ({}));
  if (perm.display !== 'granted') { S.opts.daily = false; $('sDaily').checked = false; save(); toast('Notifications are off in Settings'); return; }
  await NOTIF.schedule({notifications: [{id: 200, title: 'Your streets need you', body: "Today's route is waiting and rivals are eyeing your zones. Open your daily chest too!", schedule: {on: {hour: 18, minute: 0}, allowWhileIdle: true}}]}).catch(() => {});
  toast('Daily reminder at 6pm');
};
$('bHome').onclick = () => {
  if (S.home) S.home = null; else if (me) S.home = [me.lat, me.lng]; else { toast('Waiting for your location'); return; }
  rtCache = null; save(); renderSettings(); drawRivals(); drawRoute(); toast(S.home ? 'Home zone set' : 'Home zone cleared');
};
let resetArm = 0;
$('bHelp').onclick = () => { $('mSet').classList.remove('on'); openM('mHelp'); };
$('bWxLegal').onclick = () => window.open('https://weatherkit.apple.com/legal-attribution.html', '_blank');
const openLink = path => window.open(SV.url.replace(/\/$/, '') + path, '_blank');
$('bPrivacy').onclick = () => openLink('/privacy'); $('bSupport').onclick = () => openLink('/support');
let delArm = 0;
$('bDelAcct').onclick = async () => {
  if (Date.now() - delArm > 4000) { delArm = Date.now(); $('bDelAcct').textContent = 'Tap again to delete'; setTimeout(() => { $('bDelAcct').textContent = 'Delete'; }, 4000); return; }
  $('bDelAcct').disabled = true; $('bDelAcct').textContent = 'Deleting…';
  if (S.acct) {
    try { const r = await api('/v1/account/delete', {own: Object.keys(S.own || {})}); if (!r.ok) throw 0; }
    catch (e) { $('bDelAcct').disabled = false; $('bDelAcct').textContent = 'Delete'; toast('Couldn’t reach the server. Check your connection and try again.'); return; }
  }
  try { localStorage.removeItem(KEY); } catch (e) {}
  gone = true; clearTimeout(saveT); toast('Your account is deleted');
  setTimeout(() => location.reload(), 900);
};
$('bReset').onclick = () => {
  if (Date.now() - resetArm > 3000) { resetArm = Date.now(); $('bReset').textContent = 'Tap again'; return; }
  const keep = {name: S.name, team: S.team, onboarded: true, opts: S.opts};
  S = Object.assign(fresh(), keep); X.init(); save(); redrawAllOwn(); drawTokens(); drawRivals(); renderAll(); $('bReset').textContent = 'Reset'; toast('All data reset');
};

/* ---------------- crew legend ---------------- */
$('legendChip').onclick = () => {
  const t = TEAMS[S.team];
  $('crewList').innerHTML = [
    [t.col, 'solid', 'Your zones', 'Zones you claimed. Solid with your crew colour (' + t.name + ').'],
    [t.col, 'dash', 'Your crew', 'Zones your teammates hold. Claim them yourself for points.'],
    ...Object.entries(TEAMS).filter(([k]) => k !== S.team).map(([k, x]) => [x.col, 'solid-light', x.name, 'Rival crew. Move through their zones to steal them for 25 points.']),
    ['#f6c12d', 'coin', 'Tokens', 'Coins on the map. Get within 30 m to grab them. New ones every day.']
  ].map(([c, st, n, d]) => `<div class="item"><span class="ico" style="background:${st === 'dash' ? 'transparent' : st === 'solid-light' ? c + '33' : st === 'coin' ? '#fff3c4' : c};border:${st === 'dash' ? '2.5px dashed ' + c : st === 'solid-light' ? '2px solid ' + c : '0'};color:#fff">${st === 'coin' ? '<span class="coin"></span>' : ''}</span><div class="grow"><b>${esc(n)}</b><small>${esc(d)}</small></div></div>`).join('');
  openM('mCrew');
};

/* ---------------- route of the day ---------------- */
let rtCache = null, rtLayer = L.layerGroup().addTo(map);
function routeToday() {
  const d = dayNum();
  if (S.rt.day !== d) S.rt = {day: d, done: []};
  const c = S.home || S.lastPos || DEFAULT, key = d + ':' + c.map(x => x.toFixed(3)).join(',') + (isDark(c) ? ':night' + (S.opts.nightParks ? 'P' : '') : '') + ':u' + Object.keys(S.unsafe || {}).length;
  if (rtCache && rtCache.key === key) { rtCache.done = S.rt.done; return rtCache; }
  const lat = c[0], lng = c[1], R0 = 230 + hash(d, 5, 91) * 170, a0 = hash(d, 6, 92) * Math.PI * 2, n = 5, pts = [];
  const ox = 0.55 * R0 * Math.cos(a0 + 1), oy = 0.55 * R0 * Math.sin(a0 + 1); // loop is off-centre so it starts near you
  for (let i = 0; i < n; i++) {
    const a = a0 + i * 2 * Math.PI / n + (hash(d, i, 93) - .5) * .5, r = R0 * (.75 + hash(d, i, 94) * .5);
    const dx = ox + r * Math.cos(a), dy = oy + r * Math.sin(a);
    pts.push(L.latLng(lat + dy / 111320, lng + dx / (111320 * Math.cos(lat * Math.PI / 180))));
  }
  let len = 0; for (let i = 0; i < n; i++) len += pts[i].distanceTo(pts[(i + 1) % n]);
  if (S.unsafe) pts.forEach((p, i) => { if (S.unsafe[hexId(p)]) { const cx = lat + oy / 111320, cy = lng + ox / (111320 * Math.cos(lat * Math.PI / 180)); pts[i] = L.latLng(p.lat + (cx - p.lat) * .45, p.lng + (cy - p.lng) * .45); } });
  const g = S.rtGeo && S.rtGeo.key === key ? S.rtGeo : null;
  rtCache = {key, pts: g ? g.wps.map(p => L.latLng(p[0], p[1])) : pts, len: g ? g.len : len * 1.25, done: S.rt.done, reward: 300, per: 40, line: g ? g.line : null, note: g ? g.note : ''};
  if (!g) X.fetchRoute && X.fetchRoute(rtCache, pts);
  return rtCache;
}
function drawRoute() {
  rtLayer.clearLayers();
  const rt = routeToday(), next = rt.pts.findIndex((_, i) => !rt.done.includes(i));
  if (rt.line) L.polyline(rt.line, {renderer: svgR, color: '#1b1b1f', weight: 4, opacity: .5, dashArray: '1 8', lineCap: 'round', lineJoin: 'round', interactive: false}).addTo(rtLayer);
  else L.polyline(rt.pts.concat([rt.pts[0]]), {renderer: svgR, color: '#1b1b1f', weight: 3, opacity: .55, dashArray: '2 9', lineCap: 'round', interactive: false}).addTo(rtLayer);
  rt.pts.forEach((p, i) => L.marker(p, {icon: L.divIcon({className: '', html: `<div class="cp-ico${rt.done.includes(i) ? ' done' : i === next ? ' next' : ''}"><b>${rt.done.includes(i) ? '✓' : i + 1}</b></div>`, iconSize: [30, 30], iconAnchor: [15, 30]}), zIndexOffset: 500, interactive: false}).addTo(rtLayer));
}
function checkRoute(ll) {
  if (!sess) return;
  const rt = routeToday(); let hit = false;
  rt.pts.forEach((p, i) => {
    if (rt.done.includes(i) || p.distanceTo(ll) > 35) return;
    S.rt.done.push(i); hit = true;
    const g = rt.per * boostX(); S.tokens += g; addPts(g); sess.tokens += g; sess.pts += g;
    if (S.rt.done.length === rt.pts.length) { const b = rt.reward * boostX(); S.tokens += b; addPts(b); sess.pts += b; S.routesDone++; setTimeout(() => toast(`Route of the day complete! +${b} tokens`), 900); buzz('HEAVY'); }
    else toast(`Checkpoint ${S.rt.done.length}/${rt.pts.length} +${g}`);
  });
  if (hit) { drawRoute(); save(); buzz('HEAVY'); }
}
function showRoute() {
  show('map'); const rt = routeToday();
  setTimeout(() => { follow = false; map.fitBounds(L.latLngBounds(rt.pts.concat(me ? [me] : [])).pad(.15)); }, 120);
  toast(rt.done.length === rt.pts.length ? 'Route done for today. New one at midnight' : 'Hit all 5 checkpoints during a session');
}
$('bRoute').onclick = showRoute;
function routeCardHTML() {
  const rt = routeToday(), done = rt.done.length, all = rt.pts.length;
  const xs = rt.pts.map(p => p.lng), ys = rt.pts.map(p => p.lat), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sc = 60 / Math.max(x1 - x0, (y1 - y0) * 1.3, 1e-6), P2 = p => [13 + (p.lng - x0) * sc + (60 - (x1 - x0) * sc) / 2, 13 + (y1 - p.lat) * sc * 1.3 + (60 - (y1 - y0) * sc * 1.3) / 2];
  const path = rt.pts.map((p, i) => (i ? 'L' : 'M') + P2(p).map(v => v.toFixed(1)).join(',')).join('') + 'Z';
  const dots = rt.pts.map((p, i) => { const [x, y] = P2(p); return `<circle cx="${x}" cy="${y}" r="5" fill="${rt.done.includes(i) ? '#22b573' : '#f2692a'}" stroke="#fff" stroke-width="2"/>`; }).join('');
  return `<h3>Route of the day <a id="rtShow">Show on map</a></h3><div class="routecard"><svg class="mini" viewBox="0 0 86 86"><path d="${path}" fill="none" stroke="#1b1b1f" stroke-width="2" stroke-dasharray="1 4" stroke-linecap="round"/>${dots}</svg><div class="grow"><b>${done === all ? 'Completed!' : `${all} checkpoints · ~${shortDist(rt.len)}`}</b><div class="note" style="margin:3px 0 8px">${done === all ? 'Nice work. A new route drops at midnight.' : `+${rt.per} per checkpoint, +${rt.reward} bonus for all ${all}. Walk it for 3× points.`}</div><div class="bar"><i style="width:${done / all * 100}%"></i></div><div class="note" style="margin-top:4px">${done}/${all} done</div></div></div>`;
}

/* ---------------- daily chest ---------------- */
function chestHTML() {
  const d = dayNum(), opened = S.chest.last === d, n = S.chest.last === d - 1 || opened ? S.chest.n : 0;
  const nextN = opened ? n : n + 1, reward = 20 + 10 * Math.min(nextN, 7);
  return `<div class="chest${opened ? ' done' : ''}" id="chest"><span class="ci">${ic('gift')}</span><div class="grow"><b>${opened ? 'Chest opened' : 'Daily chest'}</b><small>${opened ? `Come back tomorrow for day ${n + 1}: ${20 + 10 * Math.min(n + 1, 7)} tokens` : `Day ${nextN} in a row: ${reward} tokens. Open one every day for bigger rewards.`}</small></div>${opened ? '' : '<button class="btn small" id="chestBtn">Open</button>'}</div>`;
}
function openChest() {
  const d = dayNum(); if (S.chest.last === d) return;
  S.chest.n = S.chest.last === d - 1 ? S.chest.n + 1 : 1; S.chest.last = d;
  const reward = 20 + 10 * Math.min(S.chest.n, 7) + (Math.random() < .15 ? 50 : 0);
  S.tokens += reward; addPts(reward); save(); buzz('HEAVY'); toast(`+${reward} tokens from your chest`); renderHome(); hud();
}

/* ---------------- Live Activity ---------------- */
let laLast = 0, laOn = false;
function liveActivity(kind) {
  if (!(NATIVE && SK)) return;
  if (kind === 'end') { laOn = false; SK.activityEnd().catch(() => {}); return; }
  if (!sess) return;
  const payload = {start: sess.t0, color: TEAMS[S.team].col, distance: distTxt(sess.m), zones: sess.zones, points: Math.round(sess.pts), mode: $('modeTxt').textContent.split(' ')[0] || 'Paused'};
  if (kind === 'start') { laOn = true; SK.activityStart(payload).catch(() => {}); return; }
  if (laOn && Date.now() - laLast > 5000) { laLast = Date.now(); SK.activityUpdate(payload).catch(() => {}); }
}

/* ---------------- session detail ---------------- */
let sdMap = null, sdLayer = null, sdCur = null;
function bindSess(root) { root.querySelectorAll('[data-s]').forEach(el => el.onclick = () => openSession(S.sessions[+el.dataset.s])); }
function openSession(s) {
  if (!s) return;
  sdCur = s;
  const d = new Date(s.t), tm = topMode(s), u = s.unit || S.units, unitM = u === 'mi' ? 1609.344 : 1000;
  $('sdTitle').firstChild.textContent = (tm === 'Idle' ? 'Session' : tm) + ' · ' + d.toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) + ' ';
  const foot = sessFoot(s) + (s.byMode.Cycling || 0);
  $('sdStats').innerHTML = [
    [distTxt(s.m), 'distance'], [fmtTime(s.dur), 'time'], [paceTxt(s.dur, foot || s.m), 'avg /' + S.units],
    [s.zones, 'zones'], [num(s.pts), 'points'], [(S.units === 'mi' ? num((s.elev || 0) * 3.281) + ' ft' : num(s.elev || 0) + ' m'), 'climb']
  ].map(([b, l]) => `<div class="mini"><b>${esc(b)}</b><small>${esc(l)}</small></div>`).join('');
  const sp = s.splits || [];
  $('sdSplitsH').style.display = sp.length ? '' : 'none';
  const best = sp.length ? Math.min(...sp) : 0, worst = sp.length ? Math.max(...sp) : 1;
  $('sdSplits').innerHTML = sp.map((t, i) => `<div class="split${t === best ? ' best' : ''}"><span class="note">${u === 'mi' ? 'Mi' : 'Km'} ${i + 1}</span><div class="bar"><i style="width:${Math.max(15, best / t * 100)}%"></i></div><b>${fmtTime(t)}</b></div>`).join('');
  openM('mSess');
  setTimeout(() => {
    if (!sdMap) {
      sdMap = L.map('sdMap', {zoomControl: false, attributionControl: false, dragging: true, scrollWheelZoom: false});
      if (MK) sdMK = mkAttach(sdMap); else sdTiles().addTo(sdMap);
      sdLayer = L.layerGroup().addTo(sdMap);
    }
    sdMap.invalidateSize(); sdLayer.clearLayers();
    const col = TEAMS[S.team].col;
    (s.hexes || []).forEach(id => { const [q, r] = id.split(',').map(Number); L.polygon(hexPoly(q, r), {color: col, weight: 1, fillColor: col, fillOpacity: .35}).addTo(sdLayer); });
    const pts = (s.route || []).map(p => L.latLng(p[0], p[1]));
    if (pts.length > 1) {
      L.polyline(pts, {color: S.trail, weight: 5, lineCap: 'round', lineJoin: 'round'}).addTo(sdLayer);
      L.circleMarker(pts[0], {radius: 6, color: '#fff', weight: 3, fillColor: '#22b573', fillOpacity: 1}).addTo(sdLayer);
      L.circleMarker(pts[pts.length - 1], {radius: 6, color: '#fff', weight: 3, fillColor: '#1b1b1f', fillOpacity: 1}).addTo(sdLayer);
      sdMap.fitBounds(L.latLngBounds(pts).pad(.2));
    } else sdMap.setView(pts[0] || me || DEFAULT, 16);
  }, 80);
}
function sdTiles() {
  const sl = streetL.getLayers ? null : streetL;
  if (sl && sl._url) return L.tileLayer(sl._url, {subdomains: 'abcd', maxZoom: 19});
  return L.layerGroup((streetL.getLayers ? streetL.getLayers() : []).map(o => L.imageOverlay(o._url, o._bounds)));
}
$('sdShare').onclick = () => sdCur && shareCard(sdCur);
$('sumShare').onclick = () => lastDone && shareCard(lastDone);

/* ---------------- share card ---------------- */
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function loadImg(src) {
  return new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    im.onload = () => fin(im); im.onerror = () => fin(null); setTimeout(() => fin(null), 6000); im.src = src; });
}
async function drawMapBox(c, box, lls, withMap) {
  // pick the biggest zoom where everything fits in ~80% of the box
  const b = L.latLngBounds(lls.length ? lls : [me || L.latLng(DEFAULT)]);
  let z = 18;
  for (; z > 3; z--) { const p1 = map.project(b.getNorthWest(), z), p2 = map.project(b.getSouthEast(), z); if (p2.x - p1.x <= box.w * .78 && p2.y - p1.y <= box.h * .78) break; }
  const cp = map.project(b.getCenter(), z), ox = cp.x - box.w / 2, oy = cp.y - box.h / 2;
  const T = ll => { const p = map.project(ll, z); return [p.x - ox + box.x, p.y - oy + box.y]; };
  c.save(); rr(c, box.x, box.y, box.w, box.h, 48); c.clip();
  c.fillStyle = '#ecebe7'; c.fillRect(box.x, box.y, box.w, box.h);
  if (withMap && MK) {
    try {
      const nw = map.unproject([ox, oy], z), se = map.unproject([ox + box.w, oy + box.h], z), mid = map.unproject([ox + box.w / 2, oy + box.h / 2], z);
      const r = await api(`/v1/snapshot?lat=${mid.lat}&lng=${mid.lng}&slat=${nw.lat - se.lat}&slng=${se.lng - nw.lng}&w=${Math.round(box.w / 2)}&h=${Math.round(box.h / 2)}&t=${isSat ? 'satellite' : 'standard'}`);
      const im = await loadImg(r.url); if (im) c.drawImage(im, box.x, box.y, box.w, box.h);
    } catch (e) {}
    withMap = false;
  }
  if (withMap) {
    const src = isSat ? satL.getLayers()[0] : streetL;
    if (src._url) {
      const jobs = [], tUrl = src._url;
      for (let tx = Math.floor(ox / 256); tx <= Math.floor((ox + box.w) / 256); tx++) for (let ty = Math.floor(oy / 256); ty <= Math.floor((oy + box.h) / 256); ty++) {
        const u = tUrl.replace('{s}', 'abcd'[(tx + ty) & 3]).replace('{z}', z).replace('{x}', tx).replace('{y}', ty).replace('{r}', '@2x');
        jobs.push(loadImg(u).then(im => im && c.drawImage(im, tx * 256 - ox + box.x, ty * 256 - oy + box.y, 256, 256)));
      }
      await Promise.all(jobs);
    } else if (src.getLayers) {
      await Promise.all(src.getLayers().map(o => loadImg(o._url).then(im => { if (!im) return; const p1 = map.project(o._bounds.getNorthWest(), z), p2 = map.project(o._bounds.getSouthEast(), z); c.drawImage(im, p1.x - ox + box.x, p1.y - oy + box.y, p2.x - p1.x, p2.y - p1.y); })));
    }
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(box.x, box.y, box.w, box.h);
  }
  c.restore();
  return T;
}
async function renderCard(s, withMap) {
  const W = 1080, Hh = 1920, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const c = cv.getContext('2d'), col = TEAMS[S.team].col, F = '-apple-system,BlinkMacSystemFont,"SF Pro Display",system-ui,sans-serif';
  const g = c.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, '#ff9a5c'); g.addColorStop(1, '#f2692a'); c.fillStyle = g; c.fillRect(0, 0, W, Hh);
  c.fillStyle = 'rgba(255,255,255,.07)';
  for (let y = 0; y < Hh; y += 90) for (let x = (y / 90 % 2) * 52; x < W; x += 104) { c.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; c[i ? 'lineTo' : 'moveTo'](x + 46 * Math.cos(a), y + 46 * Math.sin(a)); } c.closePath(); c.fill(); }
  c.fillStyle = '#fff'; c.font = `900 54px ${F}`; c.fillText('STEPZONE', 80, 170);
  c.font = `600 36px ${F}`; c.globalAlpha = .85; c.fillText(new Date(s.t).toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'}), 80, 225); c.globalAlpha = 1;
  const route = (s.route || []).map(p => L.latLng(p[0], p[1])), hx = (s.hexes || []).map(id => id.split(',').map(Number));
  const corners = []; hx.forEach(([q, r]) => hexPoly(q, r).forEach(p => corners.push(p)));
  const box = {x: 60, y: 290, w: W - 120, h: 880};
  c.save(); c.shadowColor = 'rgba(0,0,0,.18)'; c.shadowBlur = 30; c.shadowOffsetY = 10; rr(c, box.x, box.y, box.w, box.h, 48); c.fillStyle = '#fff'; c.fill(); c.restore();
  const T = await drawMapBox(c, box, route.concat(corners), withMap);
  c.save(); rr(c, box.x, box.y, box.w, box.h, 48); c.clip();
  hx.forEach(([q, r]) => { c.beginPath(); hexPoly(q, r).forEach((p, i) => { const [x, y] = T(p); c[i ? 'lineTo' : 'moveTo'](x, y); }); c.closePath(); c.fillStyle = col + '66'; c.fill(); c.strokeStyle = col; c.lineWidth = 3; c.stroke(); });
  if (route.length > 1) {
    const line = () => { c.beginPath(); route.forEach((p, i) => { const [x, y] = T(p); c[i ? 'lineTo' : 'moveTo'](x, y); }); };
    c.lineCap = 'round'; c.lineJoin = 'round'; line(); c.strokeStyle = '#fff'; c.lineWidth = 18; c.stroke(); line(); c.strokeStyle = S.trail === '#f2692a' ? '#1b1b1f' : S.trail; c.lineWidth = 10; c.stroke();
    const [sx, sy] = T(route[0]), [ex, ey] = T(route[route.length - 1]);
    [[sx, sy, '#22b573'], [ex, ey, col]].forEach(([x, y, f]) => { c.beginPath(); c.arc(x, y, 22, 0, 7); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.arc(x, y, 15, 0, 7); c.fillStyle = f; c.fill(); });
  } else if (!hx.length) { c.fillStyle = '#8d8d93'; c.font = `600 40px ${F}`; c.fillText('No route recorded', 360, 740); }
  c.restore();
  const foot = sessFoot(s) + (s.byMode.Cycling || 0);
  const st = [[miOrKm(s.m).toFixed(2), S.units === 'mi' ? 'miles' : 'km'], [fmtTime(s.dur), 'time'], [String(s.zones), 'zones claimed'], [paceTxt(s.dur, foot || s.m), 'avg pace /' + S.units], [num(s.pts), 'points'], [topMode(s), 'mostly']];
  st.forEach(([v, l], i) => { const x = 80 + (i % 3) * 320, y = 1300 + Math.floor(i / 3) * 210; c.fillStyle = '#fff'; c.font = `900 84px ${F}`; c.fillText(v, x, y, 300); c.font = `600 34px ${F}`; c.globalAlpha = .85; c.fillText(l, x, y + 52); c.globalAlpha = 1; });
  c.fillStyle = '#fff'; c.font = `700 38px ${F}`; c.fillText((S.name || 'Walker') + ' · ' + TEAMS[S.team].name, 80, 1800);
  return cv.toDataURL('image/png');
}
async function shareCard(s) {
  toast('Making your share card…');
  let url;
  try { url = await renderCard(s, true); } catch (e) { url = await renderCard(s, false); } // map tiles blocked: route-only card
  if (NATIVE && P.Filesystem && P.Share) {
    try {
      const f = await P.Filesystem.writeFile({path: 'stepzone-share.png', data: url.split(',')[1], directory: 'CACHE'});
      await P.Share.share({title: 'My Stepzone session', files: [f.uri]}); return;
    } catch (e) { if (String(e && e.message || e).toLowerCase().includes('cancel')) return; }
  }
  $('shareImg').src = url; openM('mShare');
}

/* ---------------- shop ---------------- */
const BOOSTS = [
  {id: 'x2', name: 'Double points', sub: '2× points on zones and tokens for 30 min', cost: 250, ic: 'bolt', col: '#f2692a'},
  {id: 'mag', name: 'Token magnet', sub: 'Grab tokens from 100 m away for 20 min', cost: 200, ic: 'magnet', col: '#7c5cff'},
  {id: 'rain', name: 'Token rain', sub: 'Drop 6 tokens around you right now', cost: 150, ic: 'sparkle', col: '#f6b40e'}
];
const TRAILS = [['#f2692a', 'Orange', 0], ['#1b1b1f', 'Black', 100], ['#3b82f6', 'Blue', 150], ['#22b573', 'Green', 150], ['#7c5cff', 'Purple', 200], ['#e5484d', 'Red', 150], ['#1ca7e8', 'Sky', 150], ['#f6b40e', 'Gold', 400], ['#ec4899', 'Pink', 150], ['#14b8a6', 'Teal', 150]];
function renderShop() {
  $('shopBal').textContent = num(S.tokens);
  $('shopBoosts').innerHTML = BOOSTS.map(b => {
    const active = b.id !== 'rain' && S.boost[b.id] > Date.now();
    return `<div class="item"><span class="ico" style="background:${b.col}1f;color:${b.col}">${ic(b.ic)}</span><div class="grow"><b>${b.name}</b><small>${active ? 'Active · ' + Math.ceil((S.boost[b.id] - Date.now()) / 60000) + ' min left' : b.sub}</small></div><button class="btn small" data-b="${b.id}" ${S.tokens < b.cost ? 'disabled' : ''}><span class="coin" style="width:14px;height:14px"></span>${b.cost}</button></div>`;
  }).join('');
  $('shopBoosts').querySelectorAll('[data-b]').forEach(el => el.onclick = () => buyBoost(el.dataset.b));
  $('shopTrails').innerHTML = TRAILS.map(([c, n, cost]) => {
    const own = S.trails.includes(c);
    return `<button data-c="${c}" class="${S.trail === c ? 'on' : ''}"><i style="background:${c}"></i>${n}<small>${own ? (S.trail === c ? 'Using' : 'Owned') : S.pro ? 'Free with Pro' : cost}</small></button>`;
  }).join('');
  $('shopTrails').querySelectorAll('[data-c]').forEach(el => el.onclick = () => {
    const t = TRAILS.find(x => x[0] === el.dataset.c);
    if (!S.trails.includes(t[0])) { const cost = S.pro ? 0 : t[2]; if (S.tokens < cost) { toast('Not enough tokens'); return; } S.tokens -= cost; S.trails.push(t[0]); toast(t[1] + ' trail unlocked'); buzz('HEAVY'); }
    S.trail = t[0]; if (trail) trail.setStyle({color: S.trail}); save(); renderShop(); hud();
  });
}
function buyBoost(id) {
  const b = BOOSTS.find(x => x.id === id); if (S.tokens < b.cost) { toast('Not enough tokens'); return; }
  if (id === 'rain') {
    if (!me) { toast('Waiting for your location'); return; }
    const list = (S.rain[dayKey()] ||= []);
    for (let i = 0; i < 6; i++) { const d = 25 + Math.random() * 120, a = Math.random() * Math.PI * 2, v = Math.random() < .2 ? 50 : 10;
      list.push({id: 'rain' + Date.now() + i, lat: me.lat + d * Math.cos(a) / 111320, lng: me.lng + d * Math.sin(a) / (111320 * Math.cos(me.lat * Math.PI / 180)), v}); }
    drawTokens(); toast('Token rain! 6 tokens dropped near you');
  } else {
    const mins = id === 'x2' ? 30 : 20;
    S.boost[id] = Math.max(Date.now(), S.boost[id] || 0) + mins * 60000;
    toast(b.name + ' on for ' + mins + ' min');
  }
  S.tokens -= b.cost; buzz('HEAVY'); save(); renderShop(); hud();
}
const openShop = () => { renderShop(); openM('mShop'); };
$('bShop').onclick = openShop; $('wTokPill').onclick = openShop;
setInterval(() => { if (S.boost.x2 > Date.now() - 60000 || S.boost.mag > Date.now() - 60000) hud(); }, 30000);

/* ---------------- tabs ---------------- */
let cur = 'home';
function show(v) {
  cur = v; livePill();
  $$('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'map') setTimeout(() => { map.invalidateSize(); drawRivals(); drawTokens(); }, 50);
  if (v === 'home') renderHome();
  if (v === 'stats') { renderStats(); refreshHealth(); }
  if (v === 'log') renderLog();
  if (v === 'rank') renderRank();
}
$$('#tabs button').forEach(b => b.onclick = () => show(b.dataset.v));
function livePill() {
  const el = $('livePill'); if (!el) return;
  el.hidden = !(sess && cur !== 'map');
  if (el.hidden) return;
  $('lpMode').textContent = (sess.mode && sess.mode !== 'Idle' ? sess.mode : 'Recording');
  $('lpTxt').textContent = fmtTime((Date.now() - sess.t0) / 1000) + ' · ' + distTxt(sess.m);
}
setInterval(livePill, 1000);
$('livePill').onclick = () => show('map');
$$('[data-go]').forEach(a => a.onclick = () => show(a.dataset.go));
function renderAll() { hud(); if (cur === 'home') renderHome(); if (cur === 'stats') renderStats(); if (cur === 'log') renderLog(); if (cur === 'rank') renderRank(); }

/* ---------------- onboarding ---------------- */
let pick = 'orange';
function renderPick() {
  $('teamPick').innerHTML = Object.entries(TEAMS).map(([k, t]) => `<button data-t="${k}" class="${k === pick ? 'on' : ''}"><i style="background:${t.col}">${ic(t.icon)}</i><b>${esc(t.name)}</b><small>${esc(t.tag)}</small></button>`).join('');
  $('teamPick').querySelectorAll('button').forEach(b => b.onclick = () => { pick = b.dataset.t; renderPick(); });
}
$('oNat').textContent = natLabel();
$('oNat').onclick = () => pickCountry('Your nationality', cc => { S.nat = cc; $('oNat').textContent = natLabel(); });
$('oGo').onclick = () => {
  if (!S.nat) S.nat = myNat();
  S.name = $('oName').value.trim().slice(0, 20) || 'Walker'; S.team = pick; S.onboarded = true; save();
  $('onb').classList.remove('on'); boot2();
};

/* ---------------- boot ---------------- */
function boot2() {
  redrawAllOwn(); runRaids(); payDaily(); drawRivals(); drawTokens(); drawRoute();
  $('testBar').classList.toggle('on', S.opts.test);
  if (S.opts.test && !me) onPos(...(S.lastPos || DEFAULT), 0, 5, Date.now());
  startGPS(); refreshHealth(); hud(); renderHome(); X.boot();
}
/* ===================== features ===================== */
/* Stepzone: raids, challenges, crew wars, seasons, street routes, photo calories, Pro, widget, backup.
   Loaded after app.js and shares its globals. */
const API = {
  foodPhoto: '',   // AWS Lambda URL for photo calories (see aws/food-photo). Empty until the server is live.
  router: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/', // free OpenStreetMap walking router
  reports: SV.url.replace(/\/$/, '') + '/v1/report' // AWS endpoint for reports (photos go to review). Empty until the server is live.
};

// defaults for new saved fields (run after the saved game loads)
X.init = () => {
  S.av ||= AV.random(); S.av.tr ||= 'classic'; S.av.zs ||= 'plain'; S.owned ||= []; S.packs ||= [];
  S.ch ||= []; S.war ||= {}; S.season ||= {}; S.seasonTrails ||= []; S.stats ||= {zones: 0, wins: 0, losses: 0, wars: 0};
  S.photo ||= {wk: '', n: 0}; S.proBoost ||= 0;
  if (S.opts.raids == null) S.opts.raids = true;
  for (const [c, n] of S.seasonTrails) if (!TRAILS.some(t => t[0] === c)) TRAILS.push([c, n, 0]);
};

const HR = 36e5, DAY = 864e5;
const fmtLeft = ms => { ms = Math.max(0, ms); const d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / HR), m = Math.floor(ms % HR / 6e4); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; };
const rivalCrews = () => Object.keys(TEAMS).filter(k => k !== S.team);

/* ================= hooks from the game ================= */
X.onClaim = (id) => {
  S.stats.zones++;
  const w = warNow(); if (w.live) { if (S.war.id !== w.id) S.war = {id: w.id, mine: 0, paid: false}; S.war.mine++; }
};
X.onDefend = () => {};
X.onPts = (p) => {
  const id = seasonId(); if (S.season.id !== id) S.season = {id, pts: 0, got: []};
  const before = Math.floor(S.season.pts / TIER); S.season.pts += p;
  const after = Math.min(30, Math.floor(S.season.pts / TIER));
  for (let t = before + 1; t <= after; t++) grantTier(t);
};
X.onSession = (s) => { serverSync(true); scheduleRaidAlerts(); pushWidget(); const t = todayPlan(); if (t && t.type === 'walk' && !dayDone() && (s.activeSec >= t.min * 60 * .8 || (S.opts.test && s.dur >= 60))) setTimeout(() => markDone(dow(), 'walk'), 1200); };
X.afterRaids = () => scheduleRaidAlerts();

/* ================= raid alerts ================= */
function raidPlan(day) {
  // which zones rivals will take on a given day (same rule the game uses when you open the app)
  const at = (day + 1) * DAY - 1, out = [];
  for (const [id, ts] of Object.entries(S.own)) {
    if (at - ts < 3 * DAY || S.zl[id]) continue;
    const [q, r] = id.split(',').map(Number);
    if (hash(q, r, day, 9) < 0.035) out.push(id);
  }
  return out;
}
const atRisk = () => Object.entries(S.own).filter(([id, ts]) => !S.zl[id] && Date.now() - ts > 2.5 * DAY).map(([id]) => id);
async function scheduleRaidAlerts() {
  if (!NOTIF) return;
  await NOTIF.cancel({notifications: [{id: 300}, {id: 301}, {id: 302}]}).catch(() => {});
  if (!S.opts.raids) return;
  const tom = raidPlan(dayNum() + 1), risk = atRisk(), crew = TEAMS[rivalCrews()[dayNum() % 2]].name, area = hereName();
  const n = [];
  if (tom.length) { const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(8, 5, 0, 0);
    n.push({id: 300, title: `${crew} are attacking!`, body: `${tom.length} of your zones${area !== 'Near you' ? ' in ' + area : ''} are under attack. Walk through them before 8pm to defend.`, schedule: {at: t}}); }
  const live = activeAttacks();
  if (live.length) { const t = new Date(); t.setHours(17, 0, 0, 0); if (t > new Date())
    n.push({id: 302, title: 'Zones still under attack', body: `${live.length} zone${live.length > 1 ? 's' : ''} will fall at 8pm unless you walk through. 3 hours left.`, schedule: {at: t}}); }
  if (risk.length) { const t = new Date(); t.setHours(18, 40, 0, 0); if (t > new Date())
    n.push({id: 301, title: 'Your zones are exposed', body: `${risk.length} zones haven't been visited in days. Walk through them or add a shield before rivals strike tonight.`, schedule: {at: t}}); }
  if (n.length) NOTIF.schedule({notifications: n}).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { scheduleRaidAlerts(); pushWidget(); } });
function raidHTML() {
  const at = activeAttacks();
  if (at.length) { const end = Math.min(...at.map(([, a]) => a.end)), crew = TEAMS[at[0][1].by];
    return `<div class="raid"><span class="ri">${ic('swords')}</span><div class="grow"><b>${at.length} zone${at.length > 1 ? 's' : ''} under attack!</b><small>${esc(crew.name)} want them. Walk through to defend before 8pm (${fmtLeft(end - Date.now())} left) or they're gone.</small></div><button class="btn small" id="raidShow">Show</button></div>`; }
  const risk = atRisk();
  if (!risk.length) return '';
  return `<div class="raid"><span class="ri">${ic('shield')}</span><div class="grow"><b>${risk.length} zone${risk.length > 1 ? 's' : ''} at risk</b><small>Not visited in days. Walk through them or add a shield.</small></div><button class="btn small" id="raidShow">Show</button></div>`;
}
function showRisk() {
  const at = activeAttacks().map(([id]) => id), ids = at.length ? at : atRisk(); if (!ids.length) return;
  show('map');
  const pts = ids.flatMap(id => { const [q, r] = id.split(',').map(Number); return hexPoly(q, r); });
  setTimeout(() => { follow = false; map.fitBounds(L.latLngBounds(pts).pad(.2)); }, 150);
  toast(at.length ? 'Flashing zones are under attack. Walk through them to defend.' : 'Zones at risk are your oldest ones. Pass through to defend them.');
}

/* ================= weekend crew war ================= */
function warNow() {
  const n = new Date(), dow = n.getDay(); // Sat=6, Sun=0
  const sat = new Date(n); sat.setHours(0, 0, 0, 0); sat.setDate(sat.getDate() - ((dow + 1) % 7)); // most recent Saturday
  const end = new Date(sat); end.setDate(end.getDate() + 2);
  const live = n >= sat && n < end;
  const nextSat = new Date(sat); if (!live) nextSat.setDate(nextSat.getDate() + 7);
  return {id: dayKey(sat), live, start: live ? sat.getTime() : nextSat.getTime(), end: end.getTime(), satKey: dayKey(sat)};
}
function warScores(w) {
  const town = hereName(); let ks = 0; for (const ch of town + w.id) ks = (ks * 31 + ch.charCodeAt(0)) % 99991;
  const hrs = Math.max(0, Math.min(48, (Math.min(Date.now(), w.end) - w.start) / HR));
  const sc = {};
  Object.keys(TEAMS).forEach((k, i) => { sc[k] = Math.round((1.6 + 3.2 * hash(ks, i, 41)) * hrs); });
  if (S.war.id === w.id) sc[S.team] += S.war.mine;
  return sc;
}
function settleWar() {
  // pay out last weekend's war once it is over
  const n = new Date(), lastSat = new Date(n); lastSat.setHours(0, 0, 0, 0); lastSat.setDate(lastSat.getDate() - ((n.getDay() + 1) % 7));
  const w = warNow();
  if (S.war.id && !S.war.paid && Date.now() >= new Date(S.war.id + 'T00:00:00').getTime() + 2 * DAY) {
    const wd = {id: S.war.id, start: new Date(S.war.id + 'T00:00:00').getTime(), end: new Date(S.war.id + 'T00:00:00').getTime() + 2 * DAY};
    const sc = warScores(wd), win = Object.entries(sc).sort((a, b) => b[1] - a[1])[0][0];
    S.war.paid = true; S.war.result = {win, sc};
    if (win === S.team && S.war.mine > 0) { S.tokens += 200; S.stats.wars++; setTimeout(() => toast(`${TEAMS[win].name} won the weekend war! +200 tokens`), 1500); }
    else if (S.war.mine > 0) setTimeout(() => toast(`${TEAMS[win].name} won the weekend war. Next one Saturday!`), 1500);
    save();
  }
  return w;
}
function warCardHTML() {
  const w = warNow();
  if (!w.live) {
    const r = S.war.result;
    return `<div class="ey">${ic('swords')}Crew war</div><b>Starts in ${fmtLeft(w.start - Date.now())}</b><small class="note">Every weekend: your crew vs the others for ${esc(hereName() === 'Near you' ? 'your town' : hereName())}.</small>${r ? `<small class="note">Last winner: ${esc(TEAMS[r.win].name)}</small>` : ''}`;
  }
  const sc = warScores(w), mx = Math.max(1, ...Object.values(sc));
  return `<div class="ey">${ic('swords')}Crew war · live</div><b>${fmtLeft(w.end - Date.now())} left</b><div class="bars">${Object.entries(TEAMS).map(([k, t]) => `<div class="wbar"><i style="width:${Math.max(6, sc[k] / mx * 100)}%;background:${t.col}"></i><span>${sc[k]}</span></div>`).join('')}</div>`;
}
function openWar() {
  const w = warNow(), sc = warScores(w), mx = Math.max(1, ...Object.values(sc));
  $('warBody').innerHTML = `<p class="note" style="margin-top:0">${w.live ? `Live now in <b>${esc(hereName())}</b>. Ends in ${fmtLeft(w.end - Date.now())}.` : `Next war starts in ${fmtLeft(w.start - Date.now())} (Saturday 12am to Sunday midnight).`}</p>
    ${Object.entries(TEAMS).map(([k, t]) => `<div class="crew"><span class="ico" style="background:${t.col};color:#fff">${ic(t.icon)}</span><div class="grow"><b>${esc(t.name)}</b>${k === S.team ? ' <span class="note">· your crew</span>' : ''}<div class="bar"><i style="width:${w.live ? sc[k] / mx * 100 : 0}%;background:${t.col}"></i></div></div><b>${w.live ? sc[k] : '–'}</b></div>`).join('')}
    <p class="note">Every zone you claim this weekend adds to your crew. You've added <b>${S.war.id === w.id ? S.war.mine : 0}</b>. If your crew wins and you played, you get <b>200 tokens</b>.</p>
    <p class="fine">Rival crews are computer players until online play launches.</p>`;
  openM('mWar');
}

/* ================= seasons ================= */
const TIER = 1000;
const seasonId = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const seasonNum = () => { const d = new Date(); return Math.max(1, (d.getFullYear() - 2026) * 12 + d.getMonth() - 10); }; // Dec 2026 = season 1
const seasonName = () => new Date().toLocaleDateString(undefined, {month: 'long'});
function seasonColor(k) { const h = Math.floor(hash(seasonNum(), k, 51) * 360); const c = (n, s, l) => { const a = s * Math.min(l, 1 - l), f = x => { const kk = (x + n / 30) % 12; return l - a * Math.max(-1, Math.min(kk - 3, 9 - kk, 1)); }; return '#' + [f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''); }; return c(h, .75, .5); }
function tierReward(t) {
  if (t === 10) return {kind: 'trail', pro: false, col: seasonColor(1), name: `S${seasonNum()} Blaze`};
  if (t === 20) return {kind: 'trail', pro: true, col: seasonColor(2), name: `S${seasonNum()} Royal`};
  if (t === 30) return {kind: 'trail', pro: true, col: seasonColor(3), name: `S${seasonNum()} Legend`};
  if (t % 5 === 0) return {kind: 'boost', pro: false};
  return {kind: 'tokens', pro: false, n: 20 + t * 2};
}
function grantTier(t) {
  if (S.season.got.includes(t)) return;
  const r = tierReward(t);
  if (r.pro && !S.pro) return; // Pro track: collected when they go Pro (see checkProTiers)
  S.season.got.push(t);
  if (r.kind === 'tokens') S.tokens += r.n;
  if (r.kind === 'boost') S.boost.x2 = Math.max(Date.now(), S.boost.x2 || 0) + 30 * 6e4;
  if (r.kind === 'trail') { if (!S.trails.includes(r.col)) S.trails.push(r.col); if (!S.seasonTrails.some(x => x[0] === r.col)) { S.seasonTrails.push([r.col, r.name]); TRAILS.push([r.col, r.name, 0]); } }
  setTimeout(() => { toast(`Season tier ${t}! ${r.kind === 'tokens' ? '+' + r.n + ' tokens' : r.kind === 'boost' ? 'Free double points (30 min)' : r.name + ' trail unlocked'}`); buzz('HEAVY'); }, 1200);
}
function checkProTiers() { if (!S.pro || S.season.id !== seasonId()) return; const reached = Math.min(30, Math.floor(S.season.pts / TIER)); for (let t = 1; t <= reached; t++) grantTier(t); }
function seasonCardHTML() {
  if (S.season.id !== seasonId()) S.season = {id: seasonId(), pts: 0, got: []};
  const tier = Math.min(30, Math.floor(S.season.pts / TIER)), into = S.season.pts % TIER;
  const ends = new Date(); ends.setMonth(ends.getMonth() + 1, 1); ends.setHours(0, 0, 0, 0);
  return `<div class="ey">${ic('calendar')}Season ${seasonNum()}</div><b>Tier ${tier}/30</b><div class="bar"><i style="width:${tier >= 30 ? 100 : into / TIER * 100}%"></i></div><small class="note">${tier >= 30 ? 'Maxed out!' : num(TIER - into) + ' pts to next'} · ends in ${fmtLeft(ends - Date.now())}</small>`;
}
function openSeason() {
  const tier = Math.min(30, Math.floor(S.season.pts / TIER));
  $('seTitle').firstChild.textContent = `Season ${seasonNum()} · ${seasonName()} `;
  $('seBody').innerHTML = `<div class="sehead"><b>Tier ${tier} of 30</b><small>${num(S.season.pts)} season points. Every ${num(TIER)} points is a new tier. Resets on the 1st.</small><div class="bar"><i style="width:${tier / 30 * 100}%"></i></div></div>
    ${S.pro ? '' : '<button class="btn ghost wide" id="seGoPro">👑 Pro unlocks the Royal and Legend trails</button>'}
    ${Array.from({length: 30}, (_, i) => i + 1).map(t => { const r = tierReward(t), got = S.season.got.includes(t);
      const label = r.kind === 'tokens' ? `${r.n} tokens` : r.kind === 'boost' ? 'Double points, 30 min' : `<span class="flag" style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${r.col};vertical-align:-2px"></span> ${esc(r.name)} trail`;
      return `<div class="tier${got ? ' got' : ''}"><span class="tn">${got ? '✓' : t}</span><span class="rw">${label}<small>${num(t * TIER)} pts</small></span>${r.pro ? '<span class="lock">PRO</span>' : ''}</div>`; }).join('')}`;
  const gp = $('seGoPro'); if (gp) gp.onclick = () => { $('mSeason').classList.remove('on'); openPro('season'); };
  openM('mSeason');
}

/* ================= 1v1 challenges ================= */
const CH_TYPES = {
  zones: {name: 'Most zones', unit: 'zones', perDay: 22, mine: c => S.stats.zones - c.base},
  dist: {name: 'Most distance', unit: S.units, perDay: 3200, mine: c => S.sessions.filter(s => s.t >= c.start).reduce((a, s) => a + s.m, 0) + (sess && sess.t0 >= c.start ? sess.m : 0)},
  pts: {name: 'Most points', unit: 'pts', perDay: 450, mine: c => S.xp - c.base}
};
const CH_LEN = {today: 'Today', '3d': '3 days', weekend: 'Till Sunday'};
function chEnd(len) {
  const e = new Date();
  if (len === 'today') { e.setHours(24, 0, 0, 0); }
  else if (len === '3d') { e.setTime(Date.now() + 3 * DAY); }
  else { const add = (7 - e.getDay()) % 7; e.setDate(e.getDate() + add + (e.getDay() === 0 ? 0 : 0)); e.setHours(24, 0, 0, 0); }
  return e.getTime();
}
function oppScore(c, at = Date.now()) {
  const T = CH_TYPES[c.type], days = (c.end - c.start) / DAY, f = Math.max(0, Math.min(1, (at - c.start) / (c.end - c.start)));
  const final = T.perDay * Math.max(.4, days) * c.skill;
  const wiggle = 1 + .15 * Math.sin(f * 9 + c.seed);
  return Math.round(final * Math.pow(f, 0.9) * wiggle);
}
const fmtCh = (type, v) => type === 'dist' ? miOrKm(v).toFixed(2) + ' ' + S.units : num(v);
function startChallenge(opp, type, len) {
  if (S.ch.filter(c => !c.done).length >= 3) { toast('You can run 3 challenges at a time'); return; }
  if (S.tokens < 50) { toast('You need 50 tokens to put up a stake'); return; }
  S.tokens -= 50;
  const c = {id: Date.now(), opp, type, len, start: Date.now(), end: chEnd(len), base: type === 'zones' ? S.stats.zones : type === 'pts' ? S.xp : 0, skill: .55 + .9 * Math.random(), seed: Math.random() * 6, done: false};
  S.ch.unshift(c); S.ch = S.ch.slice(0, 20); save(); toast(`Challenge sent to ${opp.n}. 50 tokens staked`); buzz('MEDIUM'); openChal(); renderHome();
}
function settleChallenges() {
  for (const c of S.ch) {
    if (c.done || Date.now() < c.end) continue;
    const me2 = CH_TYPES[c.type].mine(c), op = oppScore(c, c.end);
    c.done = true; c.mineFinal = me2; c.oppFinal = op; c.won = me2 > op;
    if (c.won) { S.tokens += 150; S.stats.wins++; setTimeout(() => toast(`You beat ${c.opp.n}! +150 tokens`), 1600); }
    else { S.stats.losses++; setTimeout(() => toast(`${c.opp.n} won your challenge. Rematch?`), 1600); }
  }
  save();
}
function chalRow(c) {
  const T = CH_TYPES[c.type], mine2 = c.done ? c.mineFinal : T.mine(c), op = c.done ? c.oppFinal : oppScore(c), mx = Math.max(1, mine2, op);
  return `<div class="chrow">${avatar(c.opp.n, c.opp.t)}<div class="vs"><b>${flag(c.opp.cc)} ${esc(c.opp.n)} · ${T.name}</b><small>${c.done ? (c.won ? '🏆 You won +150' : 'They won') : fmtLeft(c.end - Date.now()) + ' left · ' + CH_LEN[c.len]}</small>
    <div class="duel"><i style="width:${mine2 / mx * 60}%;background:#f2692a"></i><small>You ${fmtCh(c.type, mine2)}</small></div><div class="duel"><i style="width:${op / mx * 60}%;background:${TEAMS[c.opp.t].col}"></i><small>${esc(c.opp.n.split(' ')[0])} ${fmtCh(c.type, op)}</small></div></div></div>`;
}
function chalCardHTML() {
  const act = S.ch.filter(c => !c.done);
  return `<h3>Challenges <a id="chAll">${act.length ? 'See all' : 'Start one'}</a></h3>${act.length ? act.slice(0, 2).map(chalRow).join('') : `<p class="note" style="margin:0">Challenge a nearby player: most zones, distance or points. Stake 50 tokens, win 150.</p>`}`;
}
let chPick = {type: 'zones', len: 'weekend'};
function openChal() {
  const {pl} = leaderboard('area'), opps = pl.filter(p => !p.me).slice(0, 10);
  const act = S.ch.filter(c => !c.done), past = S.ch.filter(c => c.done).slice(0, 5);
  $('chBody').innerHTML = `${act.length ? '<h3 style="margin:4px 0">Running</h3>' + act.map(chalRow).join('') : ''}
    <h3 style="margin:14px 0 6px">New challenge</h3>
    <div class="seg box" id="chType">${Object.entries(CH_TYPES).map(([k, t]) => `<button data-k="${k}" class="${chPick.type === k ? 'on' : ''}">${t.name.replace('Most ', '')}</button>`).join('')}</div>
    <div class="seg box" id="chLen" style="margin-top:8px">${Object.entries(CH_LEN).map(([k, t]) => `<button data-k="${k}" class="${chPick.len === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <p class="note">Pick who to take on. You both put up 50 tokens; the winner gets 150.</p>
    <div class="list">${opps.map((p, i) => `<div class="item">${avatar(p.n, p.t)}<div class="grow"><b>${flagHTML(p.cc)}${esc(p.n)}</b><small>${esc(TEAMS[p.t].name)} · ${num(p.p)} pts this week</small></div><button class="btn small" data-o="${i}">Challenge</button></div>`).join('')}</div>
    <button class="btn ghost wide" id="chInvite" style="margin-top:10px">${ic('share', 'width:16px;height:16px')}Invite a friend</button>
    ${past.length ? '<h3 style="margin:14px 0 6px">Finished</h3>' + past.map(chalRow).join('') : ''}
    <p class="fine">Record: ${S.stats.wins} wins, ${S.stats.losses} losses. Players here are computer players until online play launches; friend challenges arrive with it.</p>`;
  $$('#chType button').forEach(b => b.onclick = () => { chPick.type = b.dataset.k; openChal(); });
  $$('#chLen button').forEach(b => b.onclick = () => { chPick.len = b.dataset.k; openChal(); });
  $('chBody').querySelectorAll('[data-o]').forEach(b => b.onclick = () => startChallenge(opps[+b.dataset.o], chPick.type, chPick.len));
  $('chInvite').onclick = inviteFriend;
  openM('mChal');
}
async function inviteFriend() {
  const code = (S.name || 'KING').replace(/[^a-z]/gi, '').slice(0, 5).toUpperCase() + Math.floor(1000 + hash(S.xp % 97, 3, 7) * 8999);
  const text = `Join my crew on Stepzone! Walk, run or cycle to claim your streets. My friend code: ${code}`;
  if (NATIVE && P.Share) { P.Share.share({title: 'Stepzone', text}).catch(() => {}); return; }
  try { await navigator.clipboard.writeText(text); toast('Invite copied. Friends join when online play launches'); } catch (e) { toast('Your friend code: ' + code); }
}

/* ================= route of the day along real streets ================= */
let routeBusy = '';
X.fetchRoute = async (rt, pts) => {
  if (routeBusy === rt.key) return; routeBusy = rt.key;
  const na = await nightAdjust(pts); pts = na.pts;
  if (na.note || pts.some((p, i) => p !== rt.pts[i])) { rt.pts = pts; rt.note = na.note; drawRoute(); }
  const loop = pts.concat([pts[0]]).map(p => p.lng.toFixed(6) + ',' + p.lat.toFixed(6)).join(';');
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(API.router + loop + '?overview=full&geometries=geojson', {signal: ctl.signal});
    const d = await r.json();
    if (!d.routes || !d.routes[0]) throw 0;
    const line = d.routes[0].geometry.coordinates.map(c => [+c[1].toFixed(6), +c[0].toFixed(6)]);
    const wps = d.waypoints.slice(0, pts.length).map(w => [w.location[1], w.location[0]]);
    const len = d.routes[0].distance;
    if (len > 6000 || line.length < 3) throw 0; // something odd: keep straight lines
    S.rtGeo = {key: rt.key, line, wps, len, note: na.note}; rtCache = null; save(); drawRoute(); if (cur === 'home') renderHome();
  } catch (e) { /* no internet or router busy: straight lines stay */ }
};

/* ================= photo calories ================= */
const photoWeek = () => weekKey();
function photosLeft() { if (S.pro) return Infinity; if (S.photo.wk !== photoWeek()) S.photo = {wk: photoWeek(), n: 0}; return Math.max(0, 3 - S.photo.n); }
$('fPhoto').onclick = () => {
  if (photosLeft() <= 0) { $('mFood').classList.remove('on'); openPro('photo'); return; }
  $('fPhotoIn').value = ''; $('fPhotoIn').click();
};
$('fPhotoIn').onchange = async () => {
  const f = $('fPhotoIn').files[0]; if (!f) return;
  const url = await shrink(f, 768);
  $('fPick').innerHTML = `<div class="photores"><img src="${url}" alt=""><b>Reading your plate…</b><small class="note">This takes a few seconds.</small></div>`;
  let res = null;
  try {
    if (serverReady() && await ensureAccount()) {
      try { res = await api('/v1/food-photo', {image: url.split(',')[1]}); } catch (e) { res = null; }
    }
    if (!res && S.opts.test) {
      await new Promise(r => setTimeout(r, 900));
      res = {items: [{name: 'Chicken biryani', serving: '1 plate', kcal: 500}, {name: 'Raita', serving: '1/2 cup', kcal: 50}, {name: 'Papad', serving: '1 piece', kcal: 55}], demo: true};
    }
  } catch (e) { res = null; }
  if (!res || !res.items) {
    $('fPick').innerHTML = `<div class="photores"><img src="${url}" alt=""><b>Photo calories aren't live yet</b><small class="note">They switch on when the Stepzone server goes live. For now, search or type the food.</small></div>`;
    return;
  }
  if (!res.items.length) { $('fPick').innerHTML = `<div class="photores"><img src="${url}" alt=""><b>No food found in that photo</b><small class="note">Try again closer, or search instead.</small></div>`; return; }
  if (!S.pro) { S.photo.n++; save(); }
  const tot = res.items.reduce((a, i) => a + i.kcal, 0);
  $('fPick').innerHTML = `<div class="photores"><img src="${url}" alt=""><b>About ${num(tot)} kcal${res.demo ? ' (test example)' : ''}</b>${res.items.map(i => `<div class="it"><span>${esc(i.name)} <small class="note">${esc(i.serving)}</small></span><b>${num(i.kcal)}</b></div>`).join('')}
    <div class="row" style="display:flex;gap:8px;margin-top:8px"><button class="btn small" id="phAdd">Add all</button><small class="note" style="align-self:center">${S.pro ? 'Estimate. Tap a food below to adjust.' : photosLeft() + ' free photos left this week'}</small></div></div>`;
  $('phAdd').onclick = () => { res.items.forEach(i => addFood(i.name, i.kcal, fMeal)); $('mFood').classList.remove('on'); toast(`Added ${res.items.length} foods · ${num(tot)} kcal`); };
};
function shrink(file, max) {
  return new Promise(res => { const img = new Image(); img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', .8)); URL.revokeObjectURL(img.src); }; img.src = URL.createObjectURL(file); });
}

/* ================= Stepzone Pro ================= */
let proPlans = [{id: 'com.clinkgame.streetkings.pro.yearly', price: '$29.99', per: 'year', trial: '1 week'}, {id: 'com.clinkgame.streetkings.pro.monthly', price: '$3.99', per: 'month', trial: ''}], proSel = 0;
async function loadPro() {
  if (!(NATIVE && P.SKNative && P.SKNative.proStatus)) return;
  try { const st = await P.SKNative.proStatus(); setPro(!!st.pro, true); } catch (e) {}
  try { if (P.SKNative.entitlements) { const r = await P.SKNative.entitlements(); syncEntitlements(r.ids || []); } } catch (e) {}
  try { const r = await P.SKNative.proProducts(); if (r.products && r.products.length) proPlans = proPlans.map(pl => { const p = r.products.find(x => x.id === pl.id); return p ? {...pl, price: p.price, trial: p.trial || pl.trial} : pl; }); } catch (e) {}
}
function setPro(on, quiet) {
  const was = !!S.pro; S.pro = !!on; save();
  if (S.pro && !was) { checkProTiers(); if (!quiet) { toast('Welcome to Stepzone Pro 👑'); buzz('HEAVY'); } }
  if (cur === 'home') renderHome();
}
function openPro(from) {
  const perks = [['sparkle', 'Pro skins', 'Crown, hero cape, rainbow trail and gold-edged zones.'], ['sparkle', 'Every trail colour', 'All shop trails free, plus the Pro season trails.'], ['bolt', 'Free boost every day', 'Double points for 30 minutes, once a day.'], ['crown', 'Pro crown', 'A crown next to your name on every leaderboard.']];
  $('proBody').innerHTML = S.pro ? `<p class="note" style="margin-top:0">You're Pro. Thanks for backing Stepzone!</p>${perks.map(([i, b, s2]) => `<div class="perk"><span class="pi">${ic(i)}</span><div><b>${b}</b><small>${s2}</small></div></div>`).join('')}<button class="btn ghost wide" id="proManage" style="margin-top:10px">Manage subscription</button>`
    : `<p class="note" style="margin-top:0">Everything you use today stays free. No ads, ever. Pro adds:</p>
    ${perks.map(([i, b, s2]) => `<div class="perk"><span class="pi">${ic(i)}</span><div><b>${b}</b><small>${s2}</small></div></div>`).join('')}
    ${proPlans.map((p, i) => `<div class="plan${i === proSel ? ' on' : ''}" data-p="${i}"><div><b>${p.per === 'year' ? 'Yearly' : 'Monthly'} ${p.per === 'year' ? '<span class="tag">SAVE 37%</span>' : ''}</b><small>${p.trial ? p.trial + ' free, then ' : ''}${p.price} a ${p.per}</small></div><span class="pr">${p.price}</span></div>`).join('')}
    <button class="btn wide" id="proBuy" style="margin-top:14px">${proPlans[proSel].trial ? 'Start free week' : 'Go Pro'}</button>
    <button class="btn ghost wide" id="proRestore" style="margin-top:8px">Restore purchases</button>
    ${S.opts.test && !NATIVE ? '<button class="btn ghost wide" id="proTest" style="margin-top:8px">Turn on Pro (test mode)</button>' : ''}
    <p class="fine">Billed through your Apple ID. Renews automatically unless you cancel at least 24 hours before the end of the period; cancel anytime in Settings › Apple ID › Subscriptions. Bought Pro on another phone? Tap Restore purchases.</p>`;
  $('proBody').querySelectorAll('[data-p]').forEach(el => el.onclick = () => { proSel = +el.dataset.p; openPro(from); });
  const b = $('proBuy'); if (b) b.onclick = buyPro;
  const r = $('proRestore'); if (r) r.onclick = restorePro;
  const t = $('proTest'); if (t) t.onclick = () => { setPro(true); $('mPro').classList.remove('on'); };
  const m = $('proManage'); if (m) m.onclick = () => { if (NATIVE) window.open('https://apps.apple.com/account/subscriptions', '_blank'); else toast('Manage it in Settings › Apple ID › Subscriptions'); };
  openM('mPro');
}
async function buyPro() {
  if (!(NATIVE && P.SKNative && P.SKNative.proBuy)) { toast('Buying works in the iPhone app'); return; }
  $('proBuy').textContent = 'Opening App Store…';
  try { const r = await P.SKNative.proBuy({id: proPlans[proSel].id}); if (r.pro) { setPro(true); $('mPro').classList.remove('on'); } else if (r.pending) toast('Waiting for approval (Ask to Buy)'); }
  catch (e) { if (!String(e && e.message || e).includes('cancel')) toast('Purchase didn’t go through. You weren’t charged.'); }
  if ($('proBuy')) $('proBuy').textContent = proPlans[proSel].trial ? 'Start free week' : 'Go Pro';
}
async function restorePro() {
  if (!(NATIVE && P.SKNative && P.SKNative.proRestore)) { toast('Restore works in the iPhone app'); return; }
  try { const r = await P.SKNative.proRestore(); if (r.pro) { setPro(true); $('mPro').classList.remove('on'); } else toast('No Pro purchase found on this Apple ID'); } catch (e) { toast('Couldn’t reach the App Store. Try again.'); }
}
function proCardHTML() {
  if (S.pro) {
    const today2 = dayNum(), used = S.proBoost === today2;
    return used ? '' : `<div class="procard" id="proBoostBtn">${ic('bolt')}<div class="grow"><b>Your free Pro boost</b><small>Double points for 30 minutes. Tap to use it now.</small></div></div>`;
  }
  return `<div class="procard" id="proOpen">${ic('crown')}<div class="grow"><b>Stepzone Pro</b><small>Pro skins, all trails, a free boost daily.${proPlans[0].trial ? ' First week free.' : ''}</small></div></div>`;
}

/* ================= Home Screen widget ================= */
function pushWidget() {
  if (!(NATIVE && P.SKNative && P.SKNative.widgetSave)) return;
  const rt = routeToday(), lb = leaderboard('area');
  const d = {streak: streakNow(), zones: Object.keys(S.own).length, tokens: Math.round(S.tokens), water: sum(today().water), waterGoal: S.goals.water, route: rt.done.length, routeAll: rt.pts.length, rank: lb.rank || 0, area: S.area ? S.area.city || '' : '', crew: TEAMS[S.team].col, raid: atRisk().length};
  P.SKNative.widgetSave({json: JSON.stringify(d)}).catch(() => {});
}

/* ================= backup (keeps your data safe when you change phones) ================= */
$('bBackup').onclick = async () => {
  const txt = JSON.stringify({app: 'stepzone', v: 1, at: new Date().toISOString(), data: S});
  const name = 'stepzone-backup-' + dayKey() + '.json';
  if (NATIVE && P.Filesystem && P.Share) {
    try { const f = await P.Filesystem.writeFile({path: name, data: btoa(unescape(encodeURIComponent(txt))), directory: 'CACHE'}); await P.Share.share({title: 'Stepzone backup', files: [f.uri]}); return; } catch (e) { if (String(e && e.message || e).toLowerCase().includes('cancel')) return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], {type: 'application/json'})); a.download = name; a.click(); toast('Backup saved');
};
$('bRestore').onclick = () => { $('restoreIn').value = ''; $('restoreIn').click(); };
$('restoreIn').onchange = async () => {
  const f = $('restoreIn').files[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!['stepzone', 'walkwars', 'street-kings'].includes(j.app) || !j.data || !j.data.own) throw 0;
    if (!confirm(`Restore the backup from ${new Date(j.at).toLocaleDateString()}? This replaces what's on this phone.`)) return;
    Object.keys(S).forEach(k => delete S[k]); Object.assign(S, j.data); save(); setTimeout(() => location.reload(), 400);
  } catch (e) { toast('That file isn’t a Stepzone backup'); }
};

/* ================= home + settings ================= */
X.home = () => {
  settleChallenges(); settleWar();
  if (S.attacks && Object.values(S.attacks).some(a => !a.def && Date.now() >= a.end)) runRaids();
  showWeather(); renderPlanCard(); loadWeather(); X.drawAttacks();
  $('raidBox').innerHTML = raidHTML(); if ($('raidShow')) $('raidShow').onclick = showRisk;
  $('warCard').innerHTML = warCardHTML(); $('warCard').onclick = openWar;
  $('seasonCard').innerHTML = seasonCardHTML(); $('seasonCard').onclick = openSeason;
  $('chalCard').innerHTML = chalCardHTML(); $('chAll').onclick = openChal;
  $('proCard').innerHTML = proCardHTML();
  if ($('proOpen')) $('proOpen').onclick = () => openPro('home');
  if ($('proBoostBtn')) $('proBoostBtn').onclick = () => { S.proBoost = dayNum(); S.boost.x2 = Math.max(Date.now(), S.boost.x2 || 0) + 30 * 6e4; save(); toast('Double points on for 30 minutes'); buzz('HEAVY'); hud(); renderHome(); };
  const rc = document.querySelector('#routeCard .routecard b');
  if (rc && !document.getElementById('rtStreets')) { const rt0 = routeToday(); rc.insertAdjacentHTML('afterend', `<small class="note" id="rtStreets" style="display:block">${rt0.line ? '🛣️ Follows real streets' : 'Straight lines (street route needs internet)'}${isDark(rt0.pts[0]) ? ' · 🌙 night route' : ''}</small>${rt0.note ? `<small class="rtnote">${esc(rt0.note)}</small>` : ''}`); }
  pushWidget();
};
X.settings = () => {
  $('sRaid').checked = !!S.opts.raids; $('sNightParks').checked = !!S.opts.nightParks;
  $('proNote').textContent = S.pro ? 'You’re Pro 👑' : 'Pro skins, all trails, daily boost';
  $('bPro').textContent = S.pro ? 'Manage' : 'See Pro';
};
$('sRaid').onchange = async () => {
  S.opts.raids = $('sRaid').checked; save();
  if (S.opts.raids && NOTIF) { const p = await NOTIF.requestPermissions().catch(() => ({})); if (p.display !== 'granted') { S.opts.raids = false; $('sRaid').checked = false; save(); toast('Notifications are off in Settings'); return; } }
  if (!NOTIF && S.opts.raids) toast('Raid alerts work in the iPhone app');
  scheduleRaidAlerts();
};
$('sNightParks').onchange = () => { S.opts.nightParks = $('sNightParks').checked; rtCache = null; S.rtGeo = null; save(); drawRoute(); toast(S.opts.nightParks ? 'Night routes can go through parks. Stay safe' : 'Night routes keep to streets'); };
$('bPro').onclick = () => { $('mSet').classList.remove('on'); openPro('settings'); };

// badges for the new modes
const _badges = badgeList;
badgeList = function () { return _badges().concat([['swords', 'War winner', S.stats.wars >= 1], ['trophy', 'Duelist', S.stats.wins >= 3], ['calendar', 'Season tier 10', (S.season.got || []).includes(10)], ['crown', 'Pro', !!S.pro], ['shield', 'Defender', (S.stats.defended || 0) >= 3]]); };

X.boot = () => { loadPro().then(() => { if (cur === 'home') renderHome(); }); setTimeout(() => serverSync(true), 1500); };

/* ===================== weather (free Open-Meteo, no key) ===================== */
let WX = null; // {t, temp, feels, code, rain, uv, max, min, pop, wind}
const WX_DEMO = {hot: {temp: 37, feels: 40, code: 0, uv: 10, max: 38, min: 27, pop: 5, wind: 8}, cold: {temp: -2, feels: -7, code: 3, uv: 1, max: 1, min: -6, pop: 10, wind: 22}, rain: {temp: 14, feels: 13, code: 63, uv: 2, max: 16, min: 11, pop: 90, wind: 18}, storm: {temp: 24, feels: 26, code: 95, uv: 3, max: 27, min: 21, pop: 95, wind: 35}, nice: {temp: 21, feels: 21, code: 1, uv: 5, max: 23, min: 14, pop: 5, wind: 9}};
const tempTxt = c => S.units === 'mi' ? Math.round(c * 9 / 5 + 32) + '°F' : Math.round(c) + '°C';
const wxIcon = w => w.code >= 95 ? '⛈️' : (w.code >= 71 && w.code <= 77) || w.code === 85 || w.code === 86 ? '❄️' : (w.code >= 51 && w.code <= 67) || (w.code >= 80 && w.code <= 82) ? '🌧️' : w.code >= 45 && w.code <= 48 ? '🌫️' : w.code >= 3 ? '☁️' : w.code >= 1 ? '🌤️' : '☀️';
function wxAdvice(w) {
  if (!w) return null;
  const f = w.feels, rainy = (w.code >= 51 && w.code <= 67) || (w.code >= 80 && w.code <= 82), snowy = (w.code >= 71 && w.code <= 77) || w.code === 85 || w.code === 86;
  if (w.code >= 95) return {kind: 'storm', bad: true, title: 'Thunderstorms today. Stay inside', text: 'Skip the walk. Today\u2019s plan switches to a home workout, and it still counts for your streak.'};
  if (f <= -15) return {kind: 'danger', bad: true, title: 'Dangerously cold. Stay in', text: `Feels like ${tempTxt(f)}. Frostbite can start fast. Do the indoor workout instead.`};
  if (f >= 40) return {kind: 'danger', bad: true, title: 'Too hot to walk today', text: `Feels like ${tempTxt(f)}. Stay inside in the heat of the day, drink extra water (about 500 ml more), and do the home workout.`};
  if (snowy) return {kind: 'cold', bad: true, title: 'Snowy. Best to stay home', text: 'Slippery out there. Today\u2019s walk swaps to an indoor workout.'};
  if (rainy) return {kind: 'rain', bad: true, title: 'Rainy. Stay home today', text: 'Today\u2019s walk swaps to an indoor workout. If you do go out, wear a rain jacket and watch for slippery paths.'};
  if (f >= 32) return {kind: 'hot', bad: false, title: 'Hot today. Hydrate well', text: `Feels like ${tempTxt(f)}. Walk before 9am or after 7pm, take water, and aim for about 500 ml more than usual.`};
  if (f <= 5) return {kind: 'cold', bad: false, title: 'Cold out. Wear a jacket', text: `Feels like ${tempTxt(f)}. Layer up: jacket, gloves and a hat. Warm up indoors for 5 minutes first.`};
  if (w.uv >= 8) return {kind: 'hot', bad: false, title: 'Strong sun. Sunscreen on', text: `UV is ${Math.round(w.uv)}. Wear sunscreen and a cap, and carry water.`};
  if (w.wind >= 40) return {kind: 'cold', bad: false, title: 'Very windy', text: 'Pick sheltered streets and wear a windproof layer.'};
  return {kind: 'nice', bad: false, title: 'Great weather for a walk', text: w.pop >= 50 ? `Rain later (${w.pop}% chance). Go early.` : 'Perfect time to claim some streets.'};
}
const WK_CODE = {thunderstorms: 95, strongStorms: 95, isolatedThunderstorms: 95, scatteredThunderstorms: 95, tropicalStorm: 95, hurricane: 95,
  heavyRain: 65, rain: 63, drizzle: 51, sunShowers: 80, freezingRain: 66, freezingDrizzle: 56, hail: 67,
  snow: 73, heavySnow: 75, flurries: 71, sunFlurries: 71, blizzard: 75, blowingSnow: 73, sleet: 77, wintryMix: 77,
  foggy: 45, haze: 45, smoky: 45, blowingDust: 45, cloudy: 3, mostlyCloudy: 3, partlyCloudy: 2, mostlyClear: 1, clear: 0, hot: 0, frigid: 0, windy: 2, breezy: 2};
async function loadWeather(force) {
  // weather comes only from the phone's real location: never the test position, never a guess
  const rp = realPos || (S.realPos && Date.now() - S.realPos[2] < 6 * 36e5 ? {lat: S.realPos[0], lng: S.realPos[1]} : null);
  if (!rp) { if (WX && !WX.demo) showWeather(); return; }
  if (!force && WX && Date.now() - WX.t < 20 * 6e4 && !WX.demo && L.latLng(WX.lat, WX.lng).distanceTo(L.latLng(rp.lat, rp.lng)) < 5000) return;
  let w = null;
  if (NATIVE && P.SKNative && P.SKNative.weather) {   // Apple WeatherKit on the iPhone
    try { const d = await P.SKNative.weather({lat: rp.lat, lng: rp.lng}); if (d && d.temp != null) w = {temp: d.temp, feels: d.feels, code: WK_CODE[d.cond] ?? 3, wind: d.wind, max: d.max, min: d.min, pop: Math.round((d.pop || 0) * 100), uv: d.uv || 0, src: 'apple'}; } catch (e) {}
  }
  if (!w) {   // free Open-Meteo as a backup
    try {
      const ctl = new AbortController(); setTimeout(() => ctl.abort(), 7000);
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${rp.lat.toFixed(3)}&longitude=${rp.lng.toFixed(3)}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&timezone=auto&forecast_days=1`;
      const d = await (await fetch(u, {signal: ctl.signal})).json();
      if (d.current) w = {temp: d.current.temperature_2m, feels: d.current.apparent_temperature, code: d.current.weather_code, wind: d.current.wind_speed_10m, max: d.daily.temperature_2m_max[0], min: d.daily.temperature_2m_min[0], pop: d.daily.precipitation_probability_max[0] || 0, uv: d.daily.uv_index_max[0] || 0, src: 'openmeteo'};
    } catch (e) {}
  }
  if (w) { WX = {...w, t: Date.now(), lat: rp.lat, lng: rp.lng}; showWeather(); if (cur === 'home') renderPlanCard(); }
  else if (WX && WX.demo) { WX = null; showWeather(); }
}
X.weatherNow = () => loadWeather(true);
function setWx(k) { WX = {...WX_DEMO[k], t: Date.now(), demo: true}; showWeather(); }
function showWeather() {
  const a = wxAdvice(WX);
  if (!WX || !a) { $('wxChip').style.display = 'none'; $('wxBox').innerHTML = ''; return; }
  $('wxChip').style.display = ''; $('wxChip').textContent = wxIcon(WX) + ' ' + tempTxt(WX.temp);
  $('wxBox').innerHTML = `<div class="wxcard ${a.kind}" id="wxCard"><div class="wt"><small>${wxIcon(WX)}</small>${tempTxt(WX.temp)}</div><div class="grow"><b>${esc(a.title)}</b><small>${esc(a.text)}</small><small style="display:block;margin-top:3px">High ${tempTxt(WX.max)} · Low ${tempTxt(WX.min)} · ${WX.demo ? 'TEST weather, not real' : WX.src === 'apple' ? ' Weather' : 'Open-Meteo'}${WX.demo ? '' : ' · now'}</small></div></div>`;
  $('wxCard').onclick = () => { if (WX.demo) { const ks = Object.keys(WX_DEMO), i = (ks.indexOf(WX.demoK) + 1) % ks.length; setWx(ks[i]); WX.demoK = ks[i]; showWeather(); renderPlanCard(); } };
}
$('wxChip').onclick = () => { const a = wxAdvice(WX); if (a) toast(a.title); };
setInterval(() => loadWeather(), 10 * 6e4);

/* ===================== personal plan ===================== */
const MOVES = {
  squat: ['Squats', 'reps', 12], push: ['Push-ups (knees are fine)', 'reps', 8], plank: ['Plank', 'sec', 30], bridge: ['Glute bridges', 'reps', 15],
  lunge: ['Reverse lunges (each leg)', 'reps', 10], climb: ['Mountain climbers', 'sec', 30], deadbug: ['Dead bugs', 'reps', 12], bicycle: ['Bicycle crunches', 'reps', 16],
  side: ['Side plank (each side)', 'sec', 20], jacks: ['Jumping jacks', 'sec', 40], wall: ['Wall sit', 'sec', 30], super: ['Supermans', 'reps', 12],
  knees: ['High knees', 'sec', 30], march: ['March in place', 'sec', 60], stretch: ['Stretch: hamstrings, hips, chest', 'sec', 60]
};
const WORKOUTS = {
  strength: ['squat', 'push', 'lunge', 'bridge', 'plank', 'super'],
  core: ['plank', 'deadbug', 'bicycle', 'side', 'climb', 'bridge'],
  indoor: ['jacks', 'knees', 'squat', 'climb', 'march', 'plank'],
  rest: ['stretch', 'march']
};
const NONVEG = /chicken|mutton|fish|egg|beef|steak|pork|pastor|bacon|blt|wing|nugget|hot dog|pepperoni|ceviche|burger|meatball|omelette/i;
const foodK = n => { const f = ALLFOODS.find(x => x.n === n); return f ? f.k : 0; };
const COMBOS = {
  Indian: {
    B: [[['Idli', 2], ['Sambar', 1]], [['Poha', 1], ['Masala chai', 1]], [['Upma', 1], ['Banana', 1]], [['Plain dosa', 2], ['Coconut chutney', 1]], [['Uttapam', 1], ['Sambar', 1]], [['Omelette', 1], ['Roti / chapati', 1]], [['Aloo paratha', 1], ['Raita', 0.5]]],
    M: [[['Roti / chapati', 2], ['Dal tadka', 1], ['Mixed veg curry', 1]], [['Plain rice', 1], ['Sambar', 1], ['Bhindi masala', 1]], [['Roti / chapati', 2], ['Chana masala', 1], ['Raita', 0.5]], [['Plain rice', 1], ['Rajma', 1]], [['Roti / chapati', 2], ['Palak paneer', 1]], [['Veg biryani', 0.75], ['Raita', 1]], [['Roti / chapati', 2], ['Aloo gobi', 1], ['Dal tadka', 0.5]],
        [['Roti / chapati', 2], ['Chicken curry', 1]], [['Plain rice', 1], ['Fish curry', 1]], [['Tandoori chicken', 1], ['Roti / chapati', 1], ['Raita', 0.5]], [['Egg curry', 1], ['Roti / chapati', 2]], [['Chicken biryani', 0.75], ['Raita', 0.5]], [['Chicken tikka', 1], ['Roti / chapati', 1], ['Dal tadka', 0.5]]],
    S: [[['Banana', 1]], [['Apple', 1]], [['Almonds', 1]], [['Buttermilk', 1]], [['Greek yogurt', 1]], [['Papaya', 1]], [['Dhokla', 1]], [['Masala chai', 1]]]
  },
  Mexican: {
    B: [[['Scrambled eggs', 1], ['Toast with butter', 1]], [['Oatmeal', 1], ['Banana', 1]], [['Greek yogurt', 1], ['Grapes', 1]], [['Black beans', 1], ['Scrambled eggs', 1]]],
    M: [[['Chicken burrito bowl', 1]], [['Chicken taco', 2], ['Black beans', 1]], [['Chicken fajitas', 1]], [['Fish taco', 2], ['Salsa', 1]], [['Chicken enchilada', 2], ['Black beans', 1]], [['Veggie burrito', 1]], [['Cheese enchilada', 2], ['Black beans', 1]], [['Cheese quesadilla', 1], ['Salsa', 1], ['Guacamole', 1]], [['Black beans', 1], ['Mexican rice', 1], ['Guacamole', 1]]],
    S: [[['Apple', 1]], [['Orange', 1]], [['Almonds', 1]], [['Watermelon', 1]], [['Greek yogurt', 1]], [['Tortilla chips', 0.5], ['Salsa', 1]]]
  },
  American: {
    B: [[['Oatmeal', 1], ['Banana', 1]], [['Omelette', 1], ['Toast with butter', 1]], [['Greek yogurt', 1], ['Grapes', 1]], [['Cereal with milk', 1]], [['Scrambled eggs', 1], ['Toast with butter', 1]]],
    M: [[['Grilled chicken breast', 1], ['Garden salad', 1], ['Plain rice', 0.5]], [['Caesar salad', 1]], [['Sub sandwich', 1]], [['Chicken sandwich', 1]], [['Garden salad', 1], ['Mac and cheese', 0.75]], [['Grilled chicken breast', 1], ['Garden salad', 1]], [['Minestrone soup', 1], ['Garden salad', 1], ['Toast with butter', 1]]],
    S: [[['Apple', 1]], [['Banana', 1]], [['Almonds', 1]], [['Greek yogurt', 1]], [['Protein bar', 1]], [['Orange', 1]]]
  }
};
COMBOS.Any = {B: [].concat(...['Indian', 'Mexican', 'American'].map(c => COMBOS[c].B)), M: [].concat(...['Indian', 'Mexican', 'American'].map(c => COMBOS[c].M)), S: [].concat(...['Indian', 'Mexican', 'American'].map(c => COMBOS[c].S))};
const comboK = c => Math.round(c.reduce((a, [n, q]) => a + foodK(n) * q, 0));
const comboTxt = c => c.map(([n, q]) => (q !== 1 ? (q === 0.5 ? '½ ' : q === 0.75 ? '¾ ' : q + '× ') : '') + n.replace(' / chapati', '')).join(' + ');

let pDraft = {};
function openPlanSetup() {
  const p = S.plan || {};
  pDraft = {goal: p.goal || 'belly', sex: p.sex || 'm', act: p.act || 1.375, days: p.days || 4, min: p.min || 30, cuis: p.cuis || (myNat() === 'IN' ? 'Indian' : myNat() === 'MX' ? 'Mexican' : 'Any'), veg: !!p.veg};
  const metric = S.units === 'km';
  $('pHtL').textContent = metric ? 'Height (cm)' : 'Height (feet, inches)'; $('pHtIn').hidden = metric; $('pWtL').textContent = metric ? 'Weight (kg)' : 'Weight (lb)';
  $('pAge').value = p.age || ''; $('pHt').value = p.cm ? (metric ? Math.round(p.cm) : Math.floor(Math.round(p.cm / 2.54) / 12)) : ''; $('pHtIn').value = p.cm && !metric ? Math.round(p.cm / 2.54) % 12 : ''; $('pWt').value = p.kg ? (metric ? +p.kg.toFixed(1) : Math.round(p.kg * 2.2046)) : '';
  $('pHt').placeholder = metric ? '173' : 'ft'; $('pHtIn').placeholder = 'in'; $('pWt').placeholder = metric ? '80' : '176';
  $('pVeg').checked = pDraft.veg;
  syncPlanSeg(); openM('mPlanSet');
}
function syncPlanSeg() {
  [['pGoal', 'goal'], ['pSex', 'sex'], ['pAct', 'act'], ['pDays', 'days'], ['pMin', 'min'], ['pCuis', 'cuis']].forEach(([id, k]) => $$('#' + id + ' button').forEach(b => { b.classList.toggle('on', String(pDraft[k]) === b.dataset.v); b.onclick = () => { pDraft[k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; syncPlanSeg(); }; }));
}
$('pMake').onclick = () => {
  const metric = S.units === 'km', age = +$('pAge').value, ht = +$('pHt').value, wt = +$('pWt').value;
  if (!(age >= 13 && age <= 100)) { toast('Enter your age'); $('pAge').focus(); return; }
  if (age < 18) { toast('Plans are for adults. Ask a parent or coach for a plan that fits you.'); return; }
  // feet + inches; also accept 5.5 (decimal feet) or 68 (all inches) typed in the feet box
  const inch = +$('pHtIn').value || 0, totIn = ht > 9 ? ht : ht * 12 + inch;
  const cm = metric ? ht : totIn * 2.54, kg = metric ? wt : wt / 2.2046;
  if (!(cm >= 120 && cm <= 230)) { toast('Check your height'); $('pHt').focus(); return; }
  if (!(kg >= 35 && kg <= 300)) { toast('Check your weight'); $('pWt').focus(); return; }
  const prev = S.plan;
  S.plan = {...pDraft, veg: $('pVeg').checked, age, cm, kg, start: Date.now(), adj: prev && prev.adj || 0, log: prev && prev.log || [{t: Date.now(), kg}], done: prev && prev.done || {}};
  save(); $('mPlanSet').classList.remove('on'); toast('Your plan is ready'); buzz('HEAVY'); renderHome(); openPlan();
};
function planNums(p = S.plan) {
  const bmr = 10 * p.kg + 6.25 * p.cm - 5 * p.age + (p.sex === 'm' ? 5 : -161), tdee = bmr * p.act;
  const cut = p.goal === 'belly' || p.goal === 'lose' ? 450 : p.goal === 'keep' ? 0 : 150;
  const floor = Math.max(p.sex === 'm' ? 1500 : 1200, Math.round(bmr * 0.95));
  const raw = Math.round((tdee - cut + (p.adj || 0)) / 10) * 10, kcal = Math.max(floor, raw);
  const protein = Math.min(180, Math.round(p.kg * (cut ? 1.6 : 1.2))), water = Math.round(p.kg * 35 / 250) * 250;
  const perWeek = Math.max(0, (tdee - kcal) * 7 / 7700);
  return {bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, protein, water, floored: raw < floor, perWeek};
}
const DAY_SETS = {3: [0, 2, 5], 4: [0, 1, 3, 5], 5: [0, 1, 3, 4, 6], 6: [0, 1, 2, 3, 4, 5]};
function weekPlan(p = S.plan) {
  const act = new Set(DAY_SETS[p.days] || DAY_SETS[4]), out = []; let k = 0;
  const walkName = p.goal === 'stamina' ? 'Run-walk intervals' : p.goal === 'keep' ? 'Easy walk' : 'Brisk walk';
  const idx = [...act];
  for (let d = 0; d < 7; d++) {
    if (!act.has(d)) { out.push({type: 'rest', title: 'Rest day', sub: 'Easy stretch, or a short relaxed walk', min: 10}); continue; }
    const last = d === idx[idx.length - 1];
    let type = k % 2 === 0 ? 'walk' : (p.goal === 'belly' ? 'core' : 'strength');
    if (p.days <= 3 && k === 1) type = 'strength';
    if (last) type = 'walk';
    const min = last ? Math.round(p.min * 1.5) : p.min;
    out.push(type === 'walk' ? {type, title: last ? 'Long ' + walkName.toLowerCase() : walkName, sub: `${min} min as a Stepzone session${p.goal === 'stamina' ? ' · 2 min jog, 2 min walk' : ''}`, min}
      : {type, title: type === 'core' ? 'Core + strength' : 'Full-body strength', sub: `${Math.round(p.min * .7)} min at home, no equipment, then a 10 min walk`, min: Math.round(p.min * .7)});
    k++;
  }
  return out;
}
const dow = () => (new Date().getDay() + 6) % 7; // Mon=0
function todayPlan() {
  const p = S.plan; if (!p) return null;
  const day = weekPlan()[dow()], a = wxAdvice(WX);
  if (day.type === 'walk' && a && a.bad) return {...day, type: 'indoor', title: 'Indoor cardio (weather swap)', sub: `${day.min} min at home instead of the walk: ${a.title.toLowerCase()}`, swapped: true};
  return day;
}
function mealsFor(dayIndex, p = S.plan) {
  const N = planNums(p), set = COMBOS[p.cuis] || COMBOS.Any, ok = c => !p.veg || c.every(([n]) => !NONVEG.test(n));
  const B = set.B.filter(ok), M = set.M.filter(ok), Sn = set.S.filter(ok);
  let best = null;
  for (let t = 0; t < 40; t++) {
    const r = i => Math.floor(hash(dayIndex, t, i + 61) * 1e6);
    const pick = [B[r(1) % B.length], M[r(2) % M.length], M[(r(3) + 1) % M.length], Sn[r(4) % Sn.length]];
    if (pick[1] === pick[2]) continue;
    const tot = pick.reduce((a, c) => a + comboK(c), 0), gap = Math.abs(tot - (N.kcal - 100));
    if (!best || gap < best.gap) best = {pick, tot, gap};
  }
  const meals = [['Breakfast', best.pick[0]], ['Lunch', best.pick[1]], ['Dinner', best.pick[2]], ['Snack', best.pick[3]]];
  let tot = best.tot;
  if (tot < N.kcal - 250) { const extra = Sn.filter(c => c !== best.pick[3]).sort((a, b) => Math.abs(comboK(a) - (N.kcal - 100 - tot)) - Math.abs(comboK(b) - (N.kcal - 100 - tot)))[0]; if (extra) { meals.push(['Snack 2', extra]); tot += comboK(extra); } }
  return {meals, tot, target: N.kcal};
}
const weekId = () => weekKey();
function dayDone(d = dow()) { return !!(S.plan && S.plan.done[weekId()] && S.plan.done[weekId()][d]); }
function markDone(d = dow(), how = '') {
  if (!S.plan || dayDone(d)) return;
  (S.plan.done[weekId()] ||= {})[d] = how || 'done';
  S.tokens += 100; addPts(100); save(); toast('Plan done for today! +100 tokens'); buzz('HEAVY');
  renderHome();
}
function planCardHTML() {
  if (!S.plan) return `<div class="plantoday"><span class="pi" style="background:#fff3ec;color:#f2692a">${ic('flame')}</span><div class="grow"><b>Get your personal plan</b><small>Tell us your goal (like losing belly fat) and get a week of walks, workouts and meals.</small></div><button class="btn small" id="planGo">Start</button></div>`;
  const t = todayPlan(), N = planNums(), done = dayDone(), eaten = sum(today().food.map(f => f.k || 0));
  const icn = {walk: ['walk', '#22b573'], strength: ['bolt', '#f2692a'], core: ['flame', '#e5484d'], indoor: ['heart', '#7c5cff'], rest: ['moon', '#8d8d93']}[t.type];
  const thisWeek = Object.keys(S.plan.done[weekId()] || {}).length, planned = weekPlan().filter(d => d.type !== 'rest').length;
  return `<h3>Today's plan <a id="planAll">Week</a></h3><div class="plantoday"><span class="pi" style="background:${icn[1]}1f;color:${icn[1]}">${ic(icn[0])}</span><div class="grow"><b>${done ? '✓ ' : ''}${esc(t.title)}</b><small>${esc(t.sub)}</small></div>${done ? '' : t.type === 'walk' ? '<button class="btn small" id="planDo">Start walk</button>' : `<button class="btn small" id="planDo">${t.type === 'rest' ? 'Stretch' : 'Start'}</button>`}</div>
    <div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, eaten / N.kcal * 100)}%;background:${eaten > N.kcal ? '#e5484d' : '#22b573'}"></i></div><small class="note">${num(eaten)} / ${num(N.kcal)} kcal today · ${thisWeek}/${planned} workouts this week</small>${checkinDue() ? '<button class="btn ghost wide" id="planCheck" style="margin-top:8px">Weekly check-in: log your weight</button>' : ''}`;
}
function renderPlanCard() {
  $('planCard').innerHTML = planCardHTML();
  if ($('planGo')) $('planGo').onclick = openPlanSetup;
  if ($('planAll')) $('planAll').onclick = openPlan;
  if ($('planDo')) $('planDo').onclick = () => { const t = todayPlan(); if (t.type === 'walk') startSession(); else openWorkout(t); };
  if ($('planCheck')) $('planCheck').onclick = checkin;
}
function openWorkout(t) {
  const lvl = S.plan.act <= 1.375 ? 2 : 3, mult = S.plan.act <= 1.2 ? .8 : S.plan.act >= 1.725 ? 1.3 : 1;
  const list = WORKOUTS[t.type] || WORKOUTS.strength;
  $('wkTitle').firstChild.textContent = t.title + ' ';
  $('wkBody').innerHTML = `<p class="note" style="margin-top:0">${t.type === 'rest' ? 'Slow and easy. Breathe.' : `${lvl} rounds. Rest 30 to 60 seconds between moves. Stop if anything hurts.`}${S.plan.goal === 'belly' && t.type !== 'rest' ? ' You can\u2019t burn fat from one spot; this plus walking and your calorie target trims it everywhere, belly included.' : ''}</p>
    ${list.map(m => { const [n, u, v] = MOVES[m]; const val = Math.round(v * mult / (u === 'sec' ? 5 : 1)) * (u === 'sec' ? 5 : 1); return `<label class="move"><input type="checkbox"><span class="grow"><b>${esc(n)}</b><small>${t.type === 'rest' ? '' : lvl + ' × '}${val} ${u === 'sec' ? 'seconds' : 'reps'}</small></span></label>`; }).join('')}
    <button class="btn wide" id="wkDone" style="margin-top:12px">I did it</button>`;
  $('wkDone').onclick = () => { $('mWork').classList.remove('on'); markDone(dow(), t.type); };
  openM('mWork');
}
function openPlan() {
  const p = S.plan; if (!p) { openPlanSetup(); return; }
  const N = planNums(), wk = weekPlan(), m = mealsFor(dayNum()), today0 = dow(), names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const goalTxt = {belly: 'Lose belly fat', lose: 'Lose weight', fit: 'Get fitter', stamina: 'More stamina', keep: 'Stay healthy'}[p.goal];
  const icn = {walk: ['walk', '#22b573'], strength: ['bolt', '#f2692a'], core: ['flame', '#e5484d'], rest: ['moon', '#8d8d93']};
  const start = weekStart();
  $('planBody').innerHTML = `<p class="note" style="margin-top:0"><b>${goalTxt}</b> · ${p.days} days a week · ${p.min} min${N.perWeek > 0.05 ? ` · about ${S.units === 'mi' ? (N.perWeek * 2.2046).toFixed(1) + ' lb' : N.perWeek.toFixed(1) + ' kg'} a week` : ''}</p>
    <div class="macros"><div><b>${num(N.kcal)}</b><small>kcal a day</small></div><div><b>${N.protein} g</b><small>protein</small></div><div><b>${(N.water / 1000).toFixed(1)} L</b><small>water</small></div></div>
    ${N.floored ? '<p class="note" style="color:#e5484d">We kept your calories at a safe minimum. Going lower can backfire, so add more walking instead.</p>' : ''}
    ${S.goals.water !== N.water ? `<button class="btn ghost wide" id="pWater">Set ${(N.water / 1000).toFixed(1)} L as my water goal</button>` : ''}
    <h3 style="margin:14px 0 4px">Workouts</h3>
    ${wk.map((d, i) => { const dt = new Date(start); dt.setDate(dt.getDate() + i); const c = icn[d.type]; const done = dayDone(i);
      return `<div class="pday${i === today0 ? ' today' : ''}"><span class="dn">${names[i]}<b>${dt.getDate()}</b></span><span class="pi" style="background:${c[1]}1f;color:${c[1]}">${ic(c[0])}</span><span class="grow"><b>${esc(d.title)}</b><small>${esc(d.sub)}</small></span>${done ? '<span class="ok">✓</span>' : ''}</div>`; }).join('')}
    <h3 style="margin:14px 0 4px">Today's meals <small class="note">about ${num(m.tot)} kcal</small></h3>
    ${m.meals.map(([n, c]) => `<div class="meal"><span>${esc(comboTxt(c))}<small>${n}</small></span><b>${num(comboK(c))}</b></div>`).join('')}
    <button class="btn ghost wide" id="pLogMeals" style="margin-top:8px">Log a meal from this plan</button>
    <button class="btn ghost wide" id="pEdit" style="margin-top:8px">Change my plan</button>
    <p class="fine">Calories use the Mifflin-St Jeor formula and your activity level. This is general fitness guidance, not medical advice. Losing about 0.5 to 1% of your weight a week is a healthy pace.</p>`;
  if ($('pWater')) $('pWater').onclick = () => { S.goals.water = N.water; save(); toast('Water goal updated'); openPlan(); };
  $('pEdit').onclick = () => { $('mPlan').classList.remove('on'); openPlanSetup(); };
  $('pLogMeals').onclick = () => {
    const next = m.meals.find(([n]) => !today().food.some(f => f.m === n)) || m.meals[0];
    next[1].forEach(([n, q]) => addFood((q !== 1 ? (q === .5 ? '½ ' : q === .75 ? '¾ ' : q + '× ') : '') + n, Math.round(foodK(n) * q), next[0]));
    toast(next[0] + ' logged from your plan'); openPlan();
  };
  openM('mPlan');
}
function checkinDue() { const p = S.plan; if (!p) return false; const last = p.log[p.log.length - 1]; return Date.now() - last.t > 6 * DAY; }
function checkin() {
  const metric = S.units === 'km', v = prompt(`Your weight today (${metric ? 'kg' : 'lb'})`);
  if (!v) return; const kg = metric ? +v : +v / 2.2046;
  if (!(kg >= 35 && kg <= 300)) { toast('That doesn\u2019t look right'); return; }
  const p = S.plan, prev = p.log[p.log.length - 1].kg; p.log.push({t: Date.now(), kg}); p.kg = kg;
  const ch = (kg - prev) / prev;
  let msg;
  if ((p.goal === 'belly' || p.goal === 'lose') && ch > -0.002 && p.log.length >= 3 && (p.log[p.log.length - 3].kg - kg) / prev < 0.004) { p.adj = (p.adj || 0) - 100; msg = 'No change for two weeks, so your daily target drops by 100 kcal. Keep the walks going.'; }
  else if (ch < -0.012) { p.adj = (p.adj || 0) + 150; msg = 'You\u2019re losing fast. We added 150 kcal a day so you keep your muscle.'; }
  else msg = ch < 0 ? 'Nice, right on track. Same plan this week.' : 'Weight goes up and down day to day. Stick with it this week.';
  S.tokens += 50; save(); toast('+50 tokens for checking in'); setTimeout(() => alert(msg), 300); renderHome();
}

/* ===================== taking rival zones: HP + finishing task ===================== */
// Empty zones are claimed instantly. A rival crew's zone has HP: stay inside to wear it down, then finish a quick task to take it.
const ZONE_LV = id => { if (SV.on && SV.zones[id]) return [1, 2, 3][Math.min(2, SV.zones[id].lv || 0)]; const [q, r] = id.split(',').map(Number), h = hash(q, r, weekNum(), 31); return h < 0.05 ? 3 : h < 0.25 ? 2 : 1; };
const LV_NAME = ['', 'Zone', 'Walled zone', 'Castle'], LV_HP = [0, 100, 200, 350];
const DMG = {Walking: 1, Running: 1.2, Cycling: .8, Driving: .35, Idle: .5}; // HP per second inside the zone
const fast = () => S.opts.test ? 10 : 1; // test mode runs 10x faster
let siegeLayer = L.layerGroup().addTo(map), siegeId = null;
function siegeState(id) {
  S.siege ||= {}; const now = Date.now(); let z = S.siege[id];
  const max = LV_HP[ZONE_LV(id)];
  if (!z || now - z.t > 864e5) z = S.siege[id] = {hp: max, max, t: now, last: 0, task: null};
  if (z.last && now - z.last > 30000 && z.hp > 0) z.hp = Math.min(max, z.hp + (now - z.last) / 6e4 * 5); // heals 5 HP a minute while you're away
  return z;
}
X.siege = (id, ll, mode, v, crew) => {
  const z = siegeState(id), now = Date.now(), dt = z.last ? Math.min(5, (now - z.last) / 1000) : 0;
  z.last = now; z.t = now; siegeId = id;
  if (z.hp > 0) {
    z.hp = Math.max(0, z.hp - dt * (DMG[mode] || 1) * fast());
    if (z.hp === 0) { startTask(id, mode); buzz('HEAVY'); toast('Zone weakened! Finish it off'); }
    renderSiege(id, z, crew); save(); return false;
  }
  if (!z.task) startTask(id, mode);
  const t = z.task;
  if (now > t.end) { z.hp = Math.round(z.max * .4); z.task = null; siegeLayer.clearLayers(); toast('Too slow! The zone got some strength back'); renderSiege(id, z, crew); save(); return false; }
  if (t.kind === 'hold') t.prog += dt * fast();
  if (t.kind === 'jog') t.prog = v >= 2.4 ? t.prog + dt * fast() : Math.max(0, t.prog - dt);
  if (t.kind === 'flags') t.flags.forEach((f, i) => { if (!t.got.includes(i) && map.distance(ll, L.latLng(f[0], f[1])) < 8) { t.got.push(i); buzz('MEDIUM'); toast(`Flag ${t.got.length}/3`); drawFlags(t); } });
  const done = t.kind === 'flags' ? t.got.length >= 3 : t.prog >= t.need;
  if (done) { delete S.siege[id]; siegeLayer.clearLayers(); siegeId = null; $('siegeBox').innerHTML = ''; buzz('HEAVY'); save(); return 15; } // +15 bonus points for the capture
  renderSiege(id, z, crew); save(); return false;
};
function startTask(id, mode) {
  const z = S.siege[id], [q, r] = id.split(',').map(Number), now = Date.now();
  // jogging only makes sense on foot; drivers and riders always get a safe task
  const kinds = mode === 'Walking' || mode === 'Running' ? ['flags', 'hold', 'jog'] : mode === 'Cycling' ? ['flags', 'hold'] : ['hold'];
  const kind = kinds[Math.floor(hash(q, r, dayNum(), 33) * kinds.length)];
  const t = {kind, start: now, end: now + 180000 / (S.opts.test ? 3 : 1), prog: 0, need: kind === 'hold' ? 60 : 20, got: [], flags: []};
  if (kind === 'flags') { const c = hexCenter(q, r), poly = hexPoly(q, r); [0, 2, 4].forEach(k => { const p = poly[k]; t.flags.push([c.lat + (p.lat - c.lat) * .85, c.lng + (p.lng - c.lng) * .85]); }); }
  z.task = t; drawFlags(t);
}
function drawFlags(t) {
  siegeLayer.clearLayers();
  if (t.kind !== 'flags') return;
  t.flags.forEach((f, i) => L.marker(f, {icon: L.divIcon({className: '', html: `<div class="flag-ico${t.got.includes(i) ? ' got' : ''}"><b>${t.got.includes(i) ? '✓' : '⚑'}</b></div>`, iconSize: [30, 30], iconAnchor: [15, 30]}), zIndexOffset: 900, interactive: false}).addTo(siegeLayer));
}
function renderSiege(id, z, crew) {
  const t = TEAMS[crew] || TEAMS.red, lv = LV_NAME[ZONE_LV(id)], zn = SV.zones[id];
  if (z.hp > 0) {
    $('siegeBox').innerHTML = `<div class="st"><span>⚔️ Attacking ${zn ? esc(zn.n) + (zn.b ? ' 🤖' : '') + '\'s' : esc(t.name)} ${lv.toLowerCase()}</span><small>${Math.ceil(z.hp)}/${z.max} HP</small></div><div class="hp"><i style="width:${z.hp / z.max * 100}%;background:${t.col}"></i></div><div class="tip">Stay inside the zone to wear it down. Walking hits harder than driving.</div>`;
    return;
  }
  const k = z.task, left = Math.max(0, Math.ceil((k.end - Date.now()) / 1000)), mm = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  const txt = k.kind === 'flags' ? `Grab the 3 flags in this zone (${k.got.length}/3)` : k.kind === 'hold' ? `Hold the zone: stay inside ${Math.max(0, Math.ceil(k.need - k.prog))}s more` : `Jog for ${Math.max(0, Math.ceil(k.need - k.prog))}s more inside the zone`;
  const pct = k.kind === 'flags' ? k.got.length / 3 : k.prog / k.need;
  $('siegeBox').innerHTML = `<div class="st"><span>🏁 Finish it: ${esc(txt)}</span><small>${mm}</small></div><div class="hp"><i style="width:${pct * 100}%;background:#22b573"></i></div>`;
}
X.leftZone = (id) => { if (siegeId && id !== siegeId) { const z = S.siege && S.siege[siegeId]; if (!z || !z.task || z.task.kind !== 'flags') { siegeId = null; $('siegeBox').innerHTML = ''; if (!z || !z.task) siegeLayer.clearLayers(); } } };

/* ===================== defending your zones ===================== */
let atkLayer = L.layerGroup().addTo(map);
const activeAttacks = () => Object.entries(S.attacks || {}).filter(([id, a]) => !a.def && Date.now() < a.end && S.own[id]);
X.drawAttacks = () => { atkLayer.clearLayers(); activeAttacks().forEach(([id, a]) => { const [q, r] = id.split(',').map(Number); L.polygon(hexPoly(q, r), {renderer: svgR, color: TEAMS[a.by].col, weight: 4, fill: false, dashArray: '6 6', className: 'under-attack', interactive: false}).addTo(atkLayer); }); };
X.defend = (id) => {
  const a = S.attacks && S.attacks[id];
  if (!a || a.def || Date.now() >= a.end) return;
  a.def = true; if (a.server) serverSync(true); S.tokens += 20; S.stats.defended = (S.stats.defended || 0) + 1; addPts(20);
  toast(`Defended! ${TEAMS[a.by].name} backed off. +20 tokens`); buzz('HEAVY'); save(); X.drawAttacks();
};

/* ===================== night + parks (OpenStreetMap) ===================== */
function sunTimes(lat, lng, date = new Date()) {
  // NOAA-style approximation: good to a few minutes
  const rad = Math.PI / 180, day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (day - 1), eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.max(-1, Math.min(1, Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl)))) / rad;
  const mid = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return {rise: new Date(mid + (720 - 4 * (lng + ha) - eq) * 6e4), set: new Date(mid + (720 - 4 * (lng - ha) - eq) * 6e4)};
}
function isDark(c) { const p = Array.isArray(c) ? {lat: c[0], lng: c[1]} : c || {lat: DEFAULT[0], lng: DEFAULT[1]}; const t = sunTimes(p.lat, p.lng), n = Date.now(); return n < t.rise.getTime() - 15 * 6e4 || n > t.set.getTime() + 15 * 6e4; }
function parkOpen(hours, c) {
  // returns true / false / null (unknown). Handles the common forms: 24/7, dawn-dusk, sunrise-sunset, 06:00-22:00
  if (!hours) return null;
  const h = hours.toLowerCase(), now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
  if (h.includes('24/7')) return true;
  if (/closed|off/.test(h) && !/\d/.test(h)) return false;
  if (/(dusk|sunset)/.test(h)) return !isDark(c);
  const m = h.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
  return b > a ? mins >= a && mins < b : mins >= a || mins < b;
}
const inPoly = (p, poly) => { let ins = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [yi, xi] = poly[i], [yj, xj] = poly[j]; if ((yi > p.lat) !== (yj > p.lat) && p.lng < (xj - xi) * (p.lat - yi) / (yj - yi) + xi) ins = !ins; } return ins; };
let parkCache = {};
async function parksNear(pts) {
  const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng), pad = .004;
  const bb = [Math.min(...lats) - pad, Math.min(...lngs) - pad, Math.max(...lats) + pad, Math.max(...lngs) + pad].map(v => v.toFixed(3)), key = bb.join(',');
  if (parkCache[key]) return parkCache[key];
  const q = `[out:json][timeout:15];(way["leisure"="park"](${key});relation["leisure"="park"](${key}););out geom tags;`;
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 9000);
  const d = await (await fetch('https://overpass-api.de/api/interpreter', {method: 'POST', body: 'data=' + encodeURIComponent(q), headers: {'content-type': 'application/x-www-form-urlencoded'}, signal: ctl.signal})).json();
  const parks = [];
  for (const e of d.elements || []) {
    const rings = e.type === 'way' ? [e.geometry] : (e.members || []).filter(m => m.role === 'outer' && m.geometry).map(m => m.geometry);
    for (const r of rings) if (r && r.length > 3) parks.push({name: (e.tags && e.tags.name) || 'park', poly: r.map(g => [g.lat, g.lon]), hours: e.tags && e.tags.opening_hours, lit: e.tags && e.tags.lit});
  }
  parkCache[key] = parks; return parks;
}
async function nightAdjust(pts) {
  // at night: keep checkpoints out of closed parks, and out of parks with unknown lighting unless the player allows it
  const c = pts[0]; if (!isDark(c)) return {pts, note: ''};
  let parks; try { parks = await parksNear(pts); } catch (e) { return {pts, note: 'Night route. Park hours couldn\u2019t be checked, so watch for closed parks.'}; }
  const closed = new Set(), dark = new Set(), unknown = new Set();
  const out = pts.map(p => {
    let q = p;
    for (const pk of parks) {
      if (!inPoly(q, pk.poly)) continue;
      const open = parkOpen(pk.hours, c), lit = pk.lit === 'yes';
      const avoid = open === false || (!lit && !S.opts.nightParks);
      if (!avoid) { if (!lit) unknown.add(pk.name); continue; }
      (open === false ? closed : dark).add(pk.name);
      // walk the point away from the park's centre until it's outside
      const cy = pk.poly.reduce((a, v) => a + v[0], 0) / pk.poly.length, cx = pk.poly.reduce((a, v) => a + v[1], 0) / pk.poly.length;
      let dy = q.lat - cy, dx = q.lng - cx; const n = Math.hypot(dy, dx) || 1e-6; dy /= n; dx /= n;
      for (let k = 1; k <= 20 && inPoly(q, pk.poly); k++) q = L.latLng(q.lat + dy * 0.0003, q.lng + dx * 0.0003);
    }
    return q;
  });
  const bits = [];
  if (closed.size) bits.push(`Skips ${[...closed].slice(0, 2).join(', ')} (closed now)`);
  if (dark.size) bits.push(`Avoids dark parks (${[...dark].slice(0, 2).join(', ')}). Turn on "Parks at night" in Settings to include them`);
  if (unknown.size) bits.push(`Lighting unknown in ${[...unknown].slice(0, 2).join(', ')}. It may be dark`);
  return {pts: out, note: bits.join('. ') || 'Night route on streets.'};
}

/* ===================== trail drops: coins on the path you're already walking ===================== */
X.onMove = (ll, d, mode) => {
  if (!sess || mode === 'Driving') return;
  sess.drops ||= []; sess.dropAcc = (sess.dropAcc || 0) + d; sess.footKm = (sess.footKm || 0) + d;
  if (sess.footKm >= 1000) { sess.footKm -= 1000; const g = 30 * boostX(); S.tokens += g; addPts(g); sess.tokens += g; sess.pts += g; toast(`1 km chest! +${g} tokens`); buzz('HEAVY'); }
  if (sess.dropAcc < 350) return;
  const r = sess.route; if (!r || r.length < 3) return;
  const a = L.latLng(r[Math.max(0, r.length - 4)][0], r[Math.max(0, r.length - 4)][1]), b = L.latLng(r[r.length - 1][0], r[r.length - 1][1]);
  const len = map.distance(a, b); if (len < 5) return;
  const k = 45 / len, p = L.latLng(b.lat + (b.lat - a.lat) * k, b.lng + (b.lng - a.lng) * k); // ~45 m ahead in the direction you're going
  if (S.unsafe && S.unsafe[hexId(p)]) { sess.dropAcc = 0; return; }
  sess.dropAcc = 0;
  sess.drops.push({id: 'drop' + Date.now(), ll: p, v: 15, drop: true});
  if (sess.drops.length > 12) sess.drops.shift();
  drawTokens();
};

/* ===================== report a spot (with optional photo) ===================== */
let rp = {what: null, why: null, photo: null, faces: 0, blurred: false};
function nearbyThings(at) {
  const out = [{kind: 'zone', id: hexId(at), ll: hexCenter(...hexId(at).split(',').map(Number)), label: 'This zone', sub: 'The hexagon you\u2019re in'}];
  const t = tokensAround(at, 1).filter(t => map.distance(t.ll, at) < 120).sort((a, b) => map.distance(a.ll, at) - map.distance(b.ll, at))[0];
  if (t) out.push({kind: 'coin', id: t.id, ll: t.ll, label: `Coin (${t.v})`, sub: `${Math.round(map.distance(t.ll, at))} m away`});
  const rt = routeToday(); let bi = -1, bd = 1e9; rt.pts.forEach((p, i) => { const dd = map.distance(p, at); if (dd < bd) { bd = dd; bi = i; } });
  if (bi >= 0 && bd < 300) out.push({kind: 'checkpoint', id: 'cp' + bi, ll: rt.pts[bi], label: `Route checkpoint ${bi + 1}`, sub: `${Math.round(bd)} m away`});
  const sg = siegeId && S.siege && S.siege[siegeId] && S.siege[siegeId].task;
  if (sg && sg.kind === 'flags') out.push({kind: 'flags', id: siegeId, ll: hexCenter(...siegeId.split(',').map(Number)), label: 'Siege flags', sub: 'Flags in this zone'});
  return out;
}
function openReport(at) {
  at = at || me || map.getCenter();
  const real = realPos && Date.now() - realPos.t < 120000 ? realPos : null; // a live GPS fix from the last 2 minutes
  if (!S.opts.test || NATIVE) {
    if (!sess) { toast('Start a walk to report a spot. Reports only count when you’re there in person.'); return; }
    if (!real || map.distance([real.lat, real.lng], at) > 150) { toast('Walk closer: you need to be within 150 m (500 ft) of the spot'); return; }
  }
  rp = {what: null, why: null, photo: null, faces: 0, blurred: false, list: nearbyThings(at), at};
  rp.what = rp.list[0];
  $('rpNote').value = ''; $('rpPhoto').innerHTML = ''; $('rpConsent').checked = false; $('rpConsentRow').style.display = 'none'; $('rpDisclaimer').style.display = 'none';
  $('rpPhotoBtn').querySelector('span').textContent = 'Add a photo of the spot';
  renderReport(); openM('mReport');
}
function renderReport() {
  $('rpWhat').innerHTML = rp.list.map((t, i) => `<div class="item${rp.what === t ? ' on' : ''}" data-i="${i}"><div class="grow"><b>${esc(t.label)}</b><small>${esc(t.sub)}</small></div></div>`).join('');
  $('rpWhat').querySelectorAll('[data-i]').forEach(el => el.onclick = () => { rp.what = rp.list[+el.dataset.i]; renderReport(); });
  $$('#rpWhy button').forEach(b => { b.classList.toggle('on', b.dataset.v === rp.why); b.onclick = () => { rp.why = b.dataset.v; renderReport(); }; });
}
$('bReport').onclick = () => openReport();
$('rpPhotoBtn').onclick = () => { $('rpPhotoIn').value = ''; $('rpPhotoIn').click(); };
$('rpPhotoIn').onchange = async () => {
  const f = $('rpPhotoIn').files[0]; if (!f) return;
  let url = await shrink(f, 1024); // redrawing the image drops its hidden details (GPS, camera, time)
  rp.blurred = false; rp.faces = 0;
  if (NATIVE && P.SKNative && P.SKNative.blurFaces) { try { const r = await P.SKNative.blurFaces({image: url.split(',')[1]}); url = 'data:image/jpeg;base64,' + r.image; rp.faces = r.faces; rp.blurred = true; } catch (e) {} }
  rp.photo = url;
  $('rpPhoto').innerHTML = `<img src="${url}" alt=""><small>${rp.blurred ? (rp.faces ? `${rp.faces} face${rp.faces > 1 ? 's' : ''} blurred. ` : 'No faces found. ') : 'Face blurring happens in the iPhone app. '}Hidden location details removed.</small>`;
  $('rpPhotoBtn').querySelector('span').textContent = 'Change photo';
  $('rpConsentRow').style.display = ''; $('rpDisclaimer').style.display = '';
};
$('rpSend').onclick = () => {
  if (!rp.why) { toast('Pick what\u2019s wrong'); return; }
  if (rp.photo && !$('rpConsent').checked) { toast('Please tick the photo agreement'); return; }
  if (rp.photo && !rp.blurred && NATIVE) { toast('Couldn\u2019t blur faces in this photo. Try another'); return; }
  const t = rp.what, hid = hexId(t.ll);
  // what the report records: the spot (zone/coin/checkpoint id and its map position), not the photo's hidden GPS
  const rep2 = {id: Date.now(), kind: t.kind, ref: t.id, zone: hid, lat: +t.ll.lat.toFixed(5), lng: +t.ll.lng.toFixed(5), why: rp.why, note: $('rpNote').value.trim().slice(0, 300), photo: rp.photo ? 'attached' : null, t: Date.now(), status: 'pending'};
  S.reports ||= []; S.reports.unshift(rep2); S.reports = S.reports.slice(0, 50);
  if (['road', 'private', 'closed', 'dark'].includes(rp.why)) { (S.unsafe ||= {})[hid] = {why: rp.why, t: Date.now()}; }
  if (t.kind === 'coin') gotToday().push(t.id);
  const todayN = S.reports.filter(r => dayKey(new Date(r.t)) === dayKey()).length;
  if (todayN <= 3) { S.tokens += 5; addPts(5); }
  rtCache = null; S.rtGeo = null; save(); drawTokens(); drawRoute();
  if (serverReady()) ensureAccount().then(okk => okk && serverSync(true).catch(() => {}).then(() => api('/v1/report', {...rep2, photo: rp.photo})).then(() => { rep2.status = 'sent'; save(); }).catch(() => {}));
  $('mReport').classList.remove('on'); buzz('MEDIUM');
  toast(todayN <= 3 ? 'Thanks! Spot hidden. +5 tokens now, +25 when confirmed' : 'Thanks! Spot hidden. (Daily report reward used up)');
};

/* ===================== the Stepzone server: accounts, shared zones, computer players, leaderboards ===================== */
const serverReady = () => SV.url && !SV.url.includes('SERVER_URL_HERE');
async function api(path, body, method) {
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 9000);
  const r = await fetch(SV.url.replace(/\/$/, '') + path, {method: method || (body ? 'POST' : 'GET'), headers: {'content-type': 'application/json', ...(S.acct ? {authorization: 'Bearer ' + S.acct.token} : {})}, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal});
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && S.acct) { S.acct = null; save(); }
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
}
const herePos = () => realPos || (S.realPos ? {lat: S.realPos[0], lng: S.realPos[1]} : null) || (S.opts.test && me ? {lat: me.lat, lng: me.lng} : null);
let regBusy = false;
async function ensureAccount() {
  if (S.acct || regBusy || S.opts.test || !serverReady() || !S.onboarded) return !!S.acct;
  const p = herePos(); if (!p) return false;
  regBusy = true;
  try {
    const r = await api('/v1/register', {name: S.name, cc: myNat(), crew: S.team, lat: p.lat, lng: p.lng});
    S.acct = {id: r.id, token: r.token}; save();
    if (r.seeded) setTimeout(() => toast(`${r.seeded} players are out walking near you. Go get them!`), 800);
  } catch (e) {}
  regBusy = false; return !!S.acct;
}
X.onClaim = ((orig) => (id, p) => { orig && orig(id, p); if (S.practice) { S.practice.own.push(id); return; } (S.claimQ ||= []).push(id); if (S.claimQ.length > 300) S.claimQ = S.claimQ.slice(-300); })(X.onClaim);
let syncBusy = false, lastSync = 0;
async function serverSync(force) {
  if (gone || S.practice || S.opts.test || syncBusy || !serverReady()) return;
  if (!force && Date.now() - lastSync < 45000) return;
  if (!await ensureAccount()) return;
  const p = herePos(); if (!p) return;
  syncBusy = true; lastSync = Date.now();
  const claims = (S.claimQ || []).slice(0, 80), defend = Object.entries(S.attacks || {}).filter(([, a]) => a.server && a.def && !a.sent).map(([h]) => h);
  try {
    const r = await api('/v1/sync', {lat: p.lat, lng: p.lng, claims, defend, weekPts: S.week.pts, name: S.name, crew: S.team, cc: myNat(), areaCC: hereCC(), pro: !!S.pro, av: avEnc(S.av), zs: S.av.zs});
    S.claimQ = (S.claimQ || []).slice(claims.length);
    defend.forEach(h => { if (S.attacks[h]) S.attacks[h].sent = true; });
    SV.on = true; startAppleMaps();
    // zones other players took from you
    if (r.lost && r.lost.length) {
      r.lost.forEach(l => { delete S.own[l.h]; delete S.zl[l.h]; });
      const by = r.lost[0].by, n = r.lost.length;
      toast(`${by}${r.lost.length > 1 && r.lost.some(l => l.by !== by) ? ' and others' : ''} took ${n} of your zone${n > 1 ? 's' : ''}. Take ${n > 1 ? 'them' : 'it'} back!`); buzz('HEAVY');
      redrawAllOwn();
    }
    // attacks on your zones (defend by walking through before they end)
    const live = {}; (r.attacks || []).forEach(a => { live[a.h] = 1; const cur = S.attacks[a.h]; if (!cur || !cur.server) S.attacks[a.h] = {by: a.c, byName: a.by, start: Date.now(), end: a.end, def: false, server: true}; });
    for (const [h, a] of Object.entries(S.attacks || {})) if (a.server && !live[h] && !a.def) delete S.attacks[h];
    save(); X.drawAttacks && X.drawAttacks();
    loadZones(true);
    if (cur === 'home') renderHome(); if (cur === 'rank') renderRank();
  } catch (e) { SV.on = SV.on && navigator.onLine; }
  syncBusy = false;
}
const tileKey = (q, r) => Math.floor(q / 32) + '_' + Math.floor(r / 32);
let zonesBusy = false;
async function loadZones(force) {
  if (!serverReady() || !S.acct || zonesBusy || map.getZoom() < 13) return;
  const b = map.getBounds(), [q1, r1] = hexAt(proj(b.getNorthWest())), [q2, r2] = hexAt(proj(b.getSouthEast())), [q3, r3] = hexAt(proj(b.getNorthEast())), [q4, r4] = hexAt(proj(b.getSouthWest()));
  const qs = [q1, q2, q3, q4], rs = [r1, r2, r3, r4], want = [];
  for (let tx = Math.floor(Math.min(...qs) / 32); tx <= Math.floor(Math.max(...qs) / 32); tx++) for (let ty = Math.floor(Math.min(...rs) / 32); ty <= Math.floor(Math.max(...rs) / 32); ty++) { const k = tx + '_' + ty; if (force || !SV.tiles[k] || Date.now() - SV.tiles[k] > 90000) want.push(k); }
  if (!want.length || want.length > 30) return;
  zonesBusy = true;
  try {
    const r = await api('/v1/zones?tiles=' + want.join(','));
    want.forEach(k => { SV.tiles[k] = Date.now(); for (const h in SV.zones) { const [q, rr] = h.split(',').map(Number); if (tileKey(q, rr) === k) delete SV.zones[h]; } });
    for (const z of r.zones) {
      SV.zones[z.h] = z;
      if (z.o === S.acct.id && !S.own[z.h]) { S.own[z.h] = z.ts; }      // zone you own on the server (e.g. from another phone)
      if (z.o !== S.acct.id && S.own[z.h] && z.ts > S.own[z.h]) delete S.own[z.h]; // someone took it after you
    }
    SV.on = true; drawRivals(); redrawAllOwn();
  } catch (e) {}
  zonesBusy = false;
}
map.on('moveend', () => loadZones());
setInterval(() => serverSync(), 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) serverSync(true); });

/* ---------- leaderboard data: from the server when online, otherwise local computer players ---------- */
async function loadBoard(scope, cc) {
  if (!serverReady() || !S.acct) return null;
  try { const r = await api(`/v1/leaderboard?scope=${scope}${cc ? '&cc=' + cc : ''}`); SV.lb[scope + (cc || '')] = {...r, t: Date.now()}; return r; } catch (e) { return null; }
}
function boardRows(scope) {
  const k = scope + (scope === 'country' ? (S.rkCountry || hereCC()) : ''), sv = SV.lb[k];
  if (sv && Date.now() - sv.t < 5 * 6e4) {
    const rows = sv.rows.map(r => ({n: r.n, cc: r.cc, c: r.c, p: r.p, b: r.b, pro: r.pro, av: r.av, me: S.acct && r.id === S.acct.id}));
    if (sv.me && sv.me.rank && !rows.some(r => r.me) && sv.me.rank <= rows.length + 1) rows.splice(sv.me.rank - 1, 0, {n: S.name, cc: myNat(), c: S.team, p: S.week.pts, me: true, pro: S.pro});
    return {rows, rank: sv.me ? sv.me.rank : 0, size: sv.size, bots: rows.filter(r => r.b).length, live: true};
  }
  const lb = leaderboard(scope);
  const rows = lb.pl.map(p => ({n: p.n, cc: p.cc, c: p.t, p: p.p, b: !p.me, me: !!p.me, pro: p.me && S.pro}));
  if (scope === 'area' && lb.me && !rows.some(r => r.me)) rows.push({n: S.name, cc: myNat(), c: S.team, p: S.week.pts, me: true, pro: S.pro});
  return {rows, rank: lb.rank, size: lb.size, bots: rows.filter(r => r.b).length, live: false};
}
function renderRank() {
  $('weekLbl').textContent = 'Week of ' + weekStart().toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) + ' · resets Monday';
  $$('#rkScope button').forEach(b => b.classList.toggle('on', b.dataset.sc === S.rkScope));
  const country = S.rkCountry || hereCC();
  $('rkPlace').innerHTML = S.rkScope === 'area' ? `<span>📍 ${esc(hereName())}<small>Players around you this week</small></span>`
    : S.rkScope === 'country' ? `<span>${flag(country)} ${esc(CNAME[country] || country)}<small>Everyone in this country</small></span><button id="rkPick">Change</button>`
    : `<span>🌍 Whole world<small>Everyone, every country</small></span>`;
  if ($('rkPick')) $('rkPick').onclick = () => pickCountry('Pick a country', cc => { S.rkCountry = cc; save(); renderRank(); loadBoard('country', cc).then(() => renderRank()); });
  const B = boardRows(S.rkScope), rows = B.rows, meI = rows.findIndex(r => r.me);
  const rank = meI >= 0 ? meI + 1 : B.rank;
  // chase card: who you're chasing and who's chasing you
  const above = meI > 0 ? rows[meI - 1] : (meI < 0 && rank > 1 ? rows[rows.length - 1] : null), below = meI >= 0 && meI < rows.length - 1 ? rows[meI + 1] : null;
  $('chase').innerHTML = rank ? `<div class="rk">#${num(rank)}<small>this week</small></div><div class="of">of ${num(B.size || rows.length)} players · ${num(S.week.pts)} pts${B.live ? ' · <span class="online">live</span>' : ''}</div>
    <div class="tgt">${above ? `<div><span class="up">▲ Next to pass</span><b>${flag(above.cc)} ${esc(above.n)}${above.b ? ' 🤖' : ''}</b>${num(Math.max(1, above.p - S.week.pts + 1))} pts to go</div>` : `<div><span class="up">👑 You're on top</span><b>Hold the lead</b>Keep moving</div>`}
    ${below ? `<div><span class="dn">▼ Chasing you</span><b>${flag(below.cc)} ${esc(below.n)}${below.b ? ' 🤖' : ''}</b>${num(Math.max(0, S.week.pts - below.p))} pts behind</div>` : ''}</div>`
    : `<div class="rk" style="font-size:30px">Not ranked here</div><div class="of">You show up in ${esc(CNAME[hereCC()] || 'your country')}.</div>`;
  // crew bar
  const tot = Math.max(1, viewCounts.orange + viewCounts.red + viewCounts.blue);
  $('crewBar').innerHTML = Object.keys(TEAMS).map(k => `<i style="width:${viewCounts[k] / tot * 100}%;background:${TEAMS[k].col}" title="${esc(TEAMS[k].name)}"></i>`).join('');
  // hex ladder: top 10, then a gap, then the rows around you
  renderPodium(rows);
  const show = new Set(rows.slice(3, 10).map((_, i) => i + 3)); if (meI >= 3) for (let i = meI - 2; i <= meI + 2; i++) if (i >= 3 && i < rows.length) show.add(i);
  let html = '', prev = -1;
  [...show].sort((a, b) => a - b).forEach(i => {
    const r = rows[i]; if (prev >= 0 && i > prev + 1) html += '<div class="gap">• • •</div>'; prev = i;
    html += `<div class="rung${r.me ? ' me' : ''}"><span class="rnk">${i + 1}</span><span class="ravt">${AV.svg(rowAv(r), TEAMS[r.c] ? TEAMS[r.c].col : '#888')}</span><div class="who"><b>${flagHTML(r.cc)}${esc(r.n)}${r.me ? ' (you)' : ''}${r.pro ? ' 👑' : ''}${r.b ? ' <span class="bot" title="Computer player">🤖</span>' : ''}</b><small>${esc(TEAMS[r.c] ? TEAMS[r.c].name : '')}</small></div><span class="pt">${num(r.p)}<small>pts</small></span></div>`;
  });
  $('ladder').innerHTML = html;
  $('botNote').textContent = B.bots ? 'Includes computer players (🤖) until your area fills up with real players.' : '';
  drawRivals();
  $('crews').innerHTML = Object.entries(TEAMS).map(([k, t]) => `<div class="crew"><span class="ico" style="background:${t.col};color:#fff">${ic(t.icon)}</span><div class="grow"><b>${esc(t.name)}</b>${k === S.team ? ' <span class="note">· your crew</span>' : ''}<div class="bar"><i style="width:${viewCounts[k] / tot * 100}%;background:${t.col}"></i></div></div><b>${num(viewCounts[k])}</b></div>`).join('');
  // refresh from the server in the background
  const key = S.rkScope + (S.rkScope === 'country' ? country : ''), sv = SV.lb[key];
  if (serverReady() && S.acct && (!sv || Date.now() - sv.t > 60000) && !renderRank.busy) { renderRank.busy = true; loadBoard(S.rkScope, S.rkScope === 'country' ? country : '').then(r => { renderRank.busy = false; if (r && cur === 'rank') renderRank(); }); }
}
function homeRankHTML() {
  const B = boardRows('area'), meI = B.rows.findIndex(r => r.me), rank = meI >= 0 ? meI + 1 : B.rank, above = meI > 0 ? B.rows[meI - 1] : (meI < 0 && rank > 1 ? B.rows[B.rows.length - 1] : null);
  return `<h3>Leaderboard <a id="hrAll">See all</a></h3><div class="hrank2"><span class="hx">#${rank || '–'}</span><div class="grow"><b>${above ? `${num(Math.max(1, above.p - S.week.pts + 1))} pts to pass ${flag(above.cc)} ${esc(above.n)}${above.b ? ' 🤖' : ''}` : 'You lead your area 👑'}</b><small>📍 ${esc(hereName())} · this week${B.live ? ' · live' : ''}</small></div></div>`;
}

/* ===================== avatars + wardrobe (skins) ===================== */
const avEnc = a => [a.s, a.h, a.c, a.hat, a.top, a.x].join('.');
const avDec = s => { if (!s || typeof s !== 'string') return null; const p = s.split('.'); if (p.length !== 6) return null; return {s: +p[0] || 0, h: p[1], c: +p[2] || 0, hat: AV.ITEMS[p[3]] ? p[3] : 'none', top: AV.ITEMS[p[4]] ? p[4] : 'tee', x: AV.ITEMS[p[5]] ? p[5] : 'nox'}; };
function owns(id) {
  const it = AV.ITEMS[id]; if (!it) return false;
  const kind = it[2];
  if (kind === 'free' || (S.owned || []).includes(id)) return true;
  if (kind === 'pro') return !!S.pro;
  if (kind === 'season') return (S.season.got || []).includes(it[3]);
  if (kind.startsWith('pack:')) return (S.packs || []).includes(kind.slice(5));
  return false;
}
let wDraft = null, wCat = 'look';
function openWardrobe() { wDraft = {...S.av}; wCat = 'look'; renderWardrobe(); openM('mWard'); }
function priceTag(id) {
  const it = AV.ITEMS[id], k = it[2];
  if (owns(id)) return k === 'free' ? '<span class="tag free">Free</span>' : '';
  if (k === 'tokens') return `<span class="tag">🪙${it[3]}</span>`;
  if (k === 'pro') return '<span class="tag pro">PRO</span>';
  if (k === 'season') return `<span class="tag season">Tier ${it[3]}</span>`;
  if (k.startsWith('pack:')) return `<span class="tag pack">${AV.PACKS[k.slice(5)].price}</span>`;
  return '';
}
function fxPreview(cat, id) {
  const col = cat === 'tr' ? S.trail : TEAMS[S.team].col;
  if (cat === 'tr') return `<svg viewBox="0 0 80 60"><path class="tr-${id}" d="M8 46 C 24 10, 40 54, 56 22 S 74 14, 74 14" fill="none" stroke="${col}" stroke-width="6" stroke-linecap="round" ${id === 'steps' ? 'stroke-dasharray="1 11"' : ''}/></svg>`;
  return `<svg viewBox="0 0 80 60"><polygon class="zs-${id}" points="40,6 66,20 66,42 40,56 14,42 14,20" fill="${col}" fill-opacity=".5" stroke="${col}" stroke-width="2"/></svg>`;
}
function renderWardrobe() {
  const crew = TEAMS[S.team].col;
  $('wPreview').innerHTML = AV.svg(wDraft, crew, {bg: false, full: true});
  $$('#wCats button').forEach(b => { b.classList.toggle('on', b.dataset.c === wCat); b.onclick = () => { wCat = b.dataset.c; renderWardrobe(); }; });
  let html = '';
  if (wCat === 'look') {
    html += AV.SKIN.map((c, i) => `<div class="witem${wDraft.s === i ? ' on' : ''}" data-k="s" data-v="${i}"><div class="swatch" style="background:${c}"></div><small>Skin ${i + 1}</small></div>`).join('');
    html += AV.HAIR.map(hs => `<div class="witem${wDraft.h === hs ? ' on' : ''}" data-k="h" data-v="${hs}"><div class="wi">${AV.svg({...wDraft, h: hs, hat: 'none'}, crew, {bg: false})}</div><small>${hs[0].toUpperCase() + hs.slice(1)}</small></div>`).join('');
    html += AV.HAIRC.map((c, i) => `<div class="witem${wDraft.c === i ? ' on' : ''}" data-k="c" data-v="${i}"><div class="swatch" style="background:${c}"></div><small>Hair ${i + 1}</small></div>`).join('');
  } else if (wCat === 'packs') {
    html += Object.entries(AV.PACKS).map(([k, p]) => `<div class="packcard"><div class="pkav">${p.items.filter(id => ['hat', 'top', 'x'].includes(AV.ITEMS[id][1])).slice(0, 3).map(id => `<div>${AV.svg({...wDraft, [AV.ITEMS[id][1]]: id}, crew)}</div>`).join('')}</div><div class="grow"><b>${esc(p.name)}</b><small class="note">${p.items.map(id => AV.ITEMS[id][0]).join(', ')}</small></div>${(S.packs || []).includes(k) ? '<b class="note">Owned</b>' : `<button class="btn small" data-pack="${k}">${p.price}</button>`}</div>`).join('');
    html += `<div class="packcard" style="background:var(--card2)"><div class="grow" style="margin-left:0"><b>Skins are for looks only</b><small class="note">They never give extra points. Bought something on another phone? Restore below.</small></div><button class="btn ghost small" id="wRestore">Restore</button></div>`;
  } else if (wCat === 'tr' || wCat === 'zs') {
    html += Object.entries(AV.ITEMS).filter(([, it]) => it[1] === wCat).map(([id, it]) => `<div class="witem${wDraft[wCat] === id ? ' on' : ''}${owns(id) ? '' : ' locked'}" data-k="${wCat}" data-v="${id}"><div class="wi fxprev">${fxPreview(wCat, id)}</div><small>${esc(it[0])}</small>${priceTag(id)}</div>`).join('');
  } else {
    html += Object.entries(AV.ITEMS).filter(([, it]) => it[1] === wCat).map(([id, it]) => `<div class="witem${wDraft[wCat] === id ? ' on' : ''}${owns(id) ? '' : ' locked'}" data-k="${wCat}" data-v="${id}"><div class="wi">${AV.svg({...wDraft, [wCat]: id}, crew, {bg: false})}</div><small>${esc(it[0])}</small>${priceTag(id)}</div>`).join('');
  }
  $('wGrid').innerHTML = html;
  $('wGrid').querySelectorAll('[data-k]').forEach(el => el.onclick = () => { const k = el.dataset.k; wDraft[k] = ['s', 'c'].includes(k) ? +el.dataset.v : el.dataset.v; renderWardrobe(); });
  $('wGrid').querySelectorAll('[data-pack]').forEach(b => b.onclick = () => buyPack(b.dataset.pack));
  if ($('wRestore')) $('wRestore').onclick = restorePacks;
  // save button says what it costs
  const locked = ['hat', 'top', 'x', 'tr', 'zs'].map(k => wDraft[k]).filter(id => !owns(id));
  const cost = locked.reduce((a, id) => a + (AV.ITEMS[id][2] === 'tokens' ? AV.ITEMS[id][3] : 0), 0), other = locked.find(id => AV.ITEMS[id][2] !== 'tokens');
  $('wdSave').textContent = other ? (AV.ITEMS[other][2] === 'pro' ? 'Needs Pro 👑' : AV.ITEMS[other][2] === 'season' ? `Unlocks at season tier ${AV.ITEMS[other][3]}` : `Get the ${AV.PACKS[AV.ITEMS[other][2].slice(5)].name}`) : cost ? `Buy & save · 🪙${cost}` : 'Save look';
}
$('wdSave').onclick = () => {
  const locked = ['hat', 'top', 'x', 'tr', 'zs'].map(k => wDraft[k]).filter(id => !owns(id)), other = locked.find(id => AV.ITEMS[id][2] !== 'tokens');
  if (other) { const k = AV.ITEMS[other][2]; if (k === 'pro') { $('mWard').classList.remove('on'); openPro('skins'); } else if (k.startsWith('pack:')) { wCat = 'packs'; renderWardrobe(); } else toast(`Reach season tier ${AV.ITEMS[other][3]} to unlock`); return; }
  const cost = locked.reduce((a, id) => a + AV.ITEMS[id][3], 0);
  if (cost > S.tokens) { toast(`You need ${num(cost - S.tokens)} more tokens`); return; }
  S.tokens -= cost; (S.owned ||= []).push(...locked); S.av = {...wDraft}; save(); applyFx();
  $('mWard').classList.remove('on'); toast(cost ? `New look unlocked! −${cost} tokens` : 'Looking good!'); buzz('MEDIUM'); hud(); renderAll(); serverSync(true);
};
async function buyPack(k) {
  const p = AV.PACKS[k];
  if (NATIVE && P.SKNative && P.SKNative.proBuy) {
    try { const r = await P.SKNative.proBuy({id: p.id}); if (r.pro || r.pro === false && !r.pending) { (S.packs ||= []).includes(k) || S.packs.push(k); save(); toast(`${p.name} unlocked!`); renderWardrobe(); } else if (r.pending) toast('Waiting for approval (Ask to Buy)'); }
    catch (e) { if (!String(e && e.message || e).includes('cancel')) toast('Purchase didn’t go through. You weren’t charged.'); }
    return;
  }
  if (S.opts.test && !NATIVE) { (S.packs ||= []).push(k); save(); toast(`${p.name} unlocked (test mode)`); renderWardrobe(); return; }
  toast('Buying works in the iPhone app');
}
async function restorePacks() {
  if (!(NATIVE && P.SKNative && P.SKNative.entitlements)) { toast('Restore works in the iPhone app'); return; }
  try { if (P.SKNative.proRestore) await P.SKNative.proRestore(); const r = await P.SKNative.entitlements(); syncEntitlements(r.ids || []); toast('Purchases restored'); renderWardrobe(); } catch (e) { toast('Couldn’t reach the App Store. Try again.'); }
}
function syncEntitlements(ids) {
  S.packs = Object.entries(AV.PACKS).filter(([, p]) => ids.includes(p.id)).map(([k]) => k);
  if (ids.some(i => i.includes('.pro.'))) setPro(true, true);
  save();
}
$('bWardrobe').onclick = () => { $('mProf').classList.remove('on'); openWardrobe(); };
$('bWardrobe2').onclick = openWardrobe;

/* ---------- podium leaderboard ---------- */
function trClass() { const t = (S.av && S.av.tr) || 'classic'; return 'tr-' + t; }
function applyFx() { if (trail) { const el = trail.getElement(); if (el) { el.classList.forEach(c => c.startsWith('tr-') && el.classList.remove(c)); el.classList.add(trClass()); } trail.setStyle(S.av.tr === 'steps' ? {dashArray: '1 11', weight: 6} : {dashArray: null, weight: 5}); } redrawAllOwn(); }
const rowAv = r => r.me ? S.av : (avDec(r.av) || AV.forName(r.n));
function renderPodium(rows) {
  const top = rows.slice(0, 3), col = r => TEAMS[r.c] ? TEAMS[r.c].col : '#888';
  const pd = (r, place) => r ? `<div class="pd${place === 1 ? ' first' : ''}">${place === 1 ? '<span class="crownf">👑</span>' : ''}<div class="pav">${AV.svg(rowAv(r), col(r), {bg: false, full: true})}</div><div class="plinth" style="background:linear-gradient(180deg,${col(r)},${col(r)}cc)">${place}</div><span class="pn">${flag(r.cc)} ${esc(r.n)}${r.me ? ' (you)' : ''}${r.b ? ' 🤖' : ''}</span><span class="pp">${num(r.p)} pts</span></div>` : '<div></div>';
  $('podium2').innerHTML = pd(top[1], 2) + pd(top[0], 1) + pd(top[2], 3);
}

async function boot() {
  let st = null;
  if (PREFS) { try { const r = await PREFS.get({key: KEY}); if (r && r.value) { const j = JSON.parse(r.value); if (j && j.v === 1) st = j; } } catch (e) {} }
  st = st || loadLocal();
  if (st) S = Object.assign(fresh(), st, {goals: Object.assign(fresh().goals, st.goals), opts: Object.assign(fresh().opts, st.opts), streak: Object.assign(fresh().streak, st.streak || {}), boost: Object.assign(fresh().boost, st.boost || {})});
  X.init();
  for (const k of Object.keys(S.collected)) if (dayNum() - dayNum(new Date(k + 'T12:00')) > 3) delete S.collected[k];
  if (S.lastPos) map.setView(S.lastPos, 16);
  hud();
  if (!S.onboarded) { renderPick(); $('onb').classList.add('on'); }
  else boot2();
}
window.__sk.X = X; window.__sk.openWardrobe = openWardrobe; window.__sk.applyFx = applyFx; window.__sk.owns = owns; window.__sk.SV = SV; window.__sk.herePos = herePos; window.__sk.ensureAccount = ensureAccount; window.__sk.serverSync = serverSync; window.__sk.boardRows = boardRows; window.__sk.openReport = openReport; window.__sk.isDark = isDark; window.__sk.parkOpen = parkOpen; window.__sk.sunTimes = sunTimes; window.__sk.nightAdjust = nightAdjust; window.__sk.inPoly = inPoly; window.__sk.rivalOf = rivalOf; window.__sk.hexId = hexId; window.__sk.hexCenter = hexCenter; window.__sk.startSession = startSession; window.__sk.stopSession = stopSession; window.__sk.runRaids = runRaids; window.__sk.siegeState = siegeState; window.__sk.setWx = setWx; window.__sk.planNums = planNums; window.__sk.todayPlan = todayPlan; window.__sk.mealsFor = mealsFor; window.__sk.openPro = openPro; window.__sk.openChal = openChal; window.__sk.openSeason = openSeason; window.__sk.raidPlan = raidPlan; window.__sk.atRisk = atRisk; window.__sk.warNow = warNow;
boot();
})();
