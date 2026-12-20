/* Street Kings — own your city by moving through it.
   Runs inside the iOS app (Capacitor) and also in a normal browser (test mode). */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CAP = window.Capacitor;
const NATIVE = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
const P = NATIVE ? (CAP.Plugins || {}) : {};
const SK = P.SKNative, PREFS = P.Preferences, HAPT = P.Haptics, NOTIF = P.LocalNotifications;

/* ---------------- teams, rivals ---------------- */
const TEAMS = {
  orange: {name: 'Orange Kings', col: '#ff8a1f', tag: 'Fast and loud'},
  red:    {name: 'Red Vipers',   col: '#e5484d', tag: 'Sneaky street raiders'},
  blue:   {name: 'Blue Sharks',  col: '#3b82f6', tag: 'Cool, calm, everywhere'}
};
const AI = [
  ['Rohan K','red',22],['Maya_runs','blue',18],['DJ Turbo','red',27],['Priya S','orange',14],['Big Mike','blue',25],
  ['Lena Walks','orange',11],['Kenji','blue',16],['Sasha V','red',13],['Coach Ray','orange',20],['Ana B','blue',9],
  ['Tyler G','red',17],['Nina P','orange',8],['Omar F','blue',21],['Zoe','red',7]
];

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
  opts: {remind: false, healthWater: false, awake: true, test: !NATIVE},
  home: null, own: {}, xp: 0, tokens: 0, week: {id: weekKey(), pts: 0},
  collected: {}, sessions: [], days: {}, recentFood: [], lastPos: null,
  health: false, lastRaid: 0, steals: 0
});
let S = fresh();
function loadLocal() { try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 1) return j; } catch (e) {} return null; }
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const txt = JSON.stringify(S);
    try { localStorage.setItem(KEY, txt); } catch (e) {}
    if (PREFS) PREFS.set({key: KEY, value: txt}).catch(() => {});
  }, 300);
}
const today = () => (S.days[dayKey()] ||= {water: [], food: []});

/* ---------------- helpers ---------------- */
let tt;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 1500); }
function buzz(style) { if (HAPT) HAPT.impact({style}).catch(() => {}); }
function hash(a, b, c = 0, d = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 1442695041 + d * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}
const miOrKm = m => S.units === 'mi' ? m / 1609.344 : m / 1000;
const distTxt = m => miOrKm(m).toFixed(2) + ' ' + S.units;
const level = () => Math.floor(Math.sqrt(S.xp / 150)) + 1;
const fmtTime = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + ':' + pad(m) + ':' + pad(s % 60) : m + ':' + pad(s % 60); };
const num = n => Math.round(n).toLocaleString();
function addPts(p) { if (S.week.id !== weekKey()) S.week = {id: weekKey(), pts: 0}; S.week.pts += p; S.xp += p; }

/* ---------------- map ---------------- */
const DEFAULT = [40.334, -74.600];
const map = L.map('map', {zoomControl: false, attributionControl: true, preferCanvas: true, maxZoom: 19, minZoom: 3})
  .setView(S.lastPos || DEFAULT, 16);
const renderer = L.canvas({padding: .3});
const streetL = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
  {maxZoom: 19, maxNativeZoom: 19, subdomains: 'abcd', attribution: '© OpenStreetMap © CARTO'});
const satL = L.layerGroup([
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, maxNativeZoom: 19, attribution: 'Imagery © Esri'}),
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, maxNativeZoom: 19})
]);
streetL.addTo(map);
let isSat = false;
$('bLayer').onclick = () => {
  isSat = !isSat;
  if (isSat) { map.removeLayer(streetL); satL.addTo(map); } else { map.removeLayer(satL); streetL.addTo(map); }
  $('bLayer').textContent = isSat ? 'MAP' : 'SAT'; $('bLayer').classList.toggle('on', isSat);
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

/* who holds a hex that isn't yours: deterministic per week, so rivals look alive without a server */
function rivalOf(q, r) {
  const w = weekNum(), h = hash(q, r, w, 11);
  if (h > 0.11) return null;
  const t = ['orange', 'red', 'blue'][Math.floor(hash(q, r, w, 12) * 3)];
  return t;
}
/* rivals raid your old zones now and then (once a day) */
function runRaids() {
  const d = dayNum(); if (S.lastRaid === d) return; S.lastRaid = d;
  const now = Date.now(); let lost = 0;
  for (const [id, ts] of Object.entries(S.own)) {
    if (now - ts < 3 * 864e5) continue;
    const [q, r] = id.split(',').map(Number);
    if (hash(q, r, d, 9) < 0.035) { delete S.own[id]; lost++; }
  }
  if (lost) { S.steals = lost; setTimeout(() => toast(`Rivals took ${lost} of your zones!`), 1800); }
  save();
}

const ownLayer = L.layerGroup().addTo(map), rivLayer = L.layerGroup().addTo(map);
const ownShapes = {};
let viewCounts = {orange: 0, red: 0, blue: 0};
function drawOwn(id) {
  if (ownShapes[id]) return;
  const [q, r] = id.split(',').map(Number), col = TEAMS[S.team].col;
  ownShapes[id] = L.polygon(hexPoly(q, r), {renderer, color: col, weight: 2, fillColor: col, fillOpacity: .42, interactive: false}).addTo(ownLayer);
}
function undrawOwn(id) { if (ownShapes[id]) { ownLayer.removeLayer(ownShapes[id]); delete ownShapes[id]; } }
function redrawAllOwn() { ownLayer.clearLayers(); for (const k in ownShapes) delete ownShapes[k]; Object.keys(S.own).forEach(drawOwn); }
function drawRivals() {
  rivLayer.clearLayers();
  viewCounts = {orange: 0, red: 0, blue: 0};
  if (map.getZoom() < 14) return;
  const b = map.getBounds().pad(.1), a = proj(b.getNorthWest()), c = proj(b.getSouthEast());
  const r0 = Math.floor(Math.min(a.y, c.y) / (R * 1.5)) - 1, r1 = Math.ceil(Math.max(a.y, c.y) / (R * 1.5)) + 1;
  let n = 0;
  for (let r = r0; r <= r1 && n < 3000; r++) {
    const q0 = Math.floor(Math.min(a.x, c.x) / (R * SQ3) - r / 2) - 1, q1 = Math.ceil(Math.max(a.x, c.x) / (R * SQ3) - r / 2) + 1;
    for (let q = q0; q <= q1; q++, n++) {
      const id = q + ',' + r;
      if (S.own[id]) { viewCounts[S.team]++; continue; }
      if (S.home && map.distance(hexCenter(q, r), S.home) < 150) continue;
      const t = rivalOf(q, r); if (!t) continue;
      viewCounts[t]++;
      const mine = t === S.team, col = TEAMS[t].col;
      L.polygon(hexPoly(q, r), {renderer, color: col, weight: mine ? 1 : 1.5, dashArray: mine ? '3 4' : null, fillColor: col, fillOpacity: mine ? .12 : .26, interactive: false}).addTo(rivLayer);
    }
  }
}

/* ---------------- tokens (per ~250 m cell, new set every day) ---------------- */
const CELL = 330;
const tokLayer = L.layerGroup().addTo(map);
let tokMarks = {};
function cellTokens(cx, cy) {
  const d = dayNum(), out = [], n = 1 + Math.floor(hash(cx, cy, d, 1) * 3);
  for (let i = 0; i < n; i++) {
    const rr = hash(cx, cy, d, 20 + i), v = rr < .03 ? 200 : rr < .15 ? 50 : 10;
    const p = L.point((cx + hash(cx, cy, d, 40 + i)) * CELL, (cy + hash(cx, cy, d, 60 + i)) * CELL);
    out.push({id: cx + ',' + cy + ',' + i, ll: unproj(p), v});
  }
  return out;
}
const gotToday = () => (S.collected[dayKey()] ||= []);
function drawTokens() {
  const want = {}, got = new Set(gotToday());
  if (map.getZoom() >= 14) {
    const b = map.getBounds(), a = proj(b.getNorthWest()), c = proj(b.getSouthEast());
    const x0 = Math.floor(Math.min(a.x, c.x) / CELL), x1 = Math.floor(Math.max(a.x, c.x) / CELL);
    const y0 = Math.floor(Math.min(a.y, c.y) / CELL), y1 = Math.floor(Math.max(a.y, c.y) / CELL);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 400)
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++)
        for (const t of cellTokens(x, y)) if (!got.has(t.id)) want[t.id] = t;
  }
  for (const id in tokMarks) if (!want[id]) { tokLayer.removeLayer(tokMarks[id]); delete tokMarks[id]; }
  for (const id in want) if (!tokMarks[id]) {
    const t = want[id], cls = t.v === 200 ? ' epic' : t.v === 50 ? ' rare' : '';
    tokMarks[id] = L.marker(t.ll, {icon: L.divIcon({className: '', html: `<div class="tok-ico${cls}">${t.v}</div>`, iconSize: [28, 28], iconAnchor: [14, 14]}), interactive: false}).addTo(tokLayer);
  }
}
function collectNear(ll, mult) {
  const p = proj(ll), cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL), got = gotToday();
  for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++)
    for (const t of cellTokens(x, y)) {
      if (got.includes(t.id) || map.distance(t.ll, ll) > 30) continue;
      got.push(t.id);
      const gain = t.v * Math.max(1, mult);
      S.tokens += gain; addPts(gain); if (sess) { sess.tokens += gain; sess.pts += gain; }
      if (tokMarks[t.id]) { tokLayer.removeLayer(tokMarks[t.id]); delete tokMarks[t.id]; }
      toast('+' + gain + ' tokens'); buzz('HEAVY');
    }
}
map.on('moveend', () => { drawRivals(); drawTokens(); });

/* ---------------- player + sessions ---------------- */
let me = null, meMark = null, follow = true, sess = null, trail = null, lastFix = null, speeds = [];
const MULT = {Walking: 3, Running: 3, Cycling: 2, Driving: 1, Idle: 0};
const classify = v => v < 0.5 ? 'Idle' : v < 2.6 ? 'Walking' : v < 5 ? 'Running' : v < 9 ? 'Cycling' : 'Driving';
map.on('dragstart', () => { follow = false; });
$('bMe').onclick = () => { follow = true; if (me) map.setView(me, Math.max(map.getZoom(), 17)); };

function onPos(lat, lng, speed, acc, time) {
  const ll = L.latLng(lat, lng), first = !me;
  me = ll; S.lastPos = [lat, lng];
  if (!meMark) meMark = L.marker(ll, {icon: L.divIcon({className: '', html: '<div class="me-ico"></div>', iconSize: [24, 24], iconAnchor: [12, 12]}), zIndexOffset: 1000, interactive: false}).addTo(map);
  else meMark.setLatLng(ll);
  if (first) map.setView(ll, 17); else if (follow) map.panTo(ll, {animate: true, duration: .5});

  // speed: GPS value if valid, else from distance/time; median of recent values for stable mode
  let v = speed;
  if (!(v >= 0) && lastFix) v = map.distance(lastFix.ll, ll) / Math.max(.5, (time - lastFix.t) / 1000);
  if (!(v >= 0)) v = 0;
  const good = !(acc > 50);
  speeds.push(good ? v : 0); if (speeds.length > 5) speeds.shift();
  const med = [...speeds].sort((a, b) => a - b)[Math.floor(speeds.length / 2)];
  const mode = classify(med);

  if (sess && good) {
    if (lastFix) {
      const d = map.distance(lastFix.ll, ll), dt = (time - lastFix.t) / 1000;
      if (d < 400 && !(dt > 0 && d / dt > 70)) {
        sess.m += d; if (mode !== 'Idle') { sess.byMode[mode] = (sess.byMode[mode] || 0) + d; if (mode !== 'Driving') sess.activeSec += Math.min(dt, 30); }
      }
    }
    if (trail) trail.addLatLng(ll); else trail = L.polyline([ll], {color: '#fff', weight: 3, opacity: .75, dashArray: '4 7'}).addTo(map);
    if (mode !== 'Idle') {
      const id = hexId(ll);
      if (!S.own[id]) {
        const [q, r] = id.split(',').map(Number), was = rivalOf(q, r), stolen = was && was !== S.team;
        S.own[id] = Date.now(); drawOwn(id);
        const p = (stolen ? 25 : 10) * MULT[mode];
        addPts(p); sess.zones++; sess.pts += p;
        toast(stolen ? `Zone taken from ${TEAMS[was].name}! +${p}` : `Zone claimed +${p}`); buzz('LIGHT');
        if (stolen) drawRivals();
      }
    }
    $('modeBadge').textContent = mode + (MULT[mode] ? ' ×' + MULT[mode] : '');
  }
  if (good) collectNear(ll, sess ? MULT[mode] : 1);
  lastFix = {ll, t: time};
  hud(); save();
}

function hud() {
  $('cLvl').textContent = 'Lv ' + level();
  $('cTok').textContent = num(S.tokens) + ' tokens';
  $('cZone').textContent = num(Object.keys(S.own).length) + ' zones';
  if (sess) {
    $('lDist').textContent = miOrKm(sess.m).toFixed(2); $('lDistU').textContent = S.units;
    $('lZones').textContent = sess.zones; $('lPts').textContent = num(sess.pts);
  }
}
setInterval(() => { if (sess) $('lTime').textContent = fmtTime((Date.now() - sess.t0) / 1000); }, 1000);

async function startSession() {
  if (NATIVE && SK) {
    const st = (await SK.requestLocation({always: true}).catch(() => ({}))).status;
    if (st === 'denied' || st === 'restricted') { toast('Location is off. Turn it on in Settings'); return; }
    if (st === 'whenInUse') setTimeout(() => toast('Tip: allow "Always" to track with the screen off'), 1600);
    SK.startTracking().catch(() => {});
    if (S.opts.awake) SK.keepAwake({on: true}).catch(() => {});
  }
  sess = {t0: Date.now(), m: 0, zones: 0, tokens: 0, pts: 0, byMode: {}, activeSec: 0};
  speeds = []; lastFix = me ? {ll: me, t: Date.now()} : null;
  if (trail) { map.removeLayer(trail); trail = null; }
  $('goBtn').textContent = 'Stop session'; $('goBtn').classList.add('stop');
  $('liveStats').classList.add('on'); $('modeBadge').classList.add('on'); $('modeBadge').textContent = 'Waiting for movement';
  hud(); buzz('MEDIUM');
}
function stopSession() {
  const s = sess; sess = null;
  if (NATIVE && SK) { SK.keepAwake({on: false}).catch(() => {}); if (document.hidden) SK.stopTracking().catch(() => {}); }
  $('goBtn').textContent = 'Start session'; $('goBtn').classList.remove('stop');
  $('liveStats').classList.remove('on'); $('modeBadge').classList.remove('on');
  const dur = (Date.now() - s.t0) / 1000;
  if (dur > 20 || s.m > 30) {
    S.sessions.unshift({t: s.t0, dur, m: s.m, zones: s.zones, tokens: s.tokens, pts: s.pts, byMode: s.byMode, activeSec: s.activeSec});
    S.sessions = S.sessions.slice(0, 300);
    const top = Object.entries(s.byMode).sort((a, b) => b[1] - a[1])[0];
    $('sumStats').innerHTML = [
      [distTxt(s.m), 'distance'], [fmtTime(dur), 'time'], [s.zones, 'zones claimed'], [num(s.pts), 'points'],
      [num(s.tokens), 'tokens'], [top ? top[0] : '—', 'mostly']
    ].map(([b, l]) => `<div class="stat"><b>${esc(b)}</b><span>${l}</span></div>`).join('');
    $('sumModal').classList.add('on');
  }
  save(); buzz('MEDIUM');
}
$('goBtn').onclick = () => sess ? stopSession() : startSession();
$('sumOk').onclick = () => $('sumModal').classList.remove('on');

/* ---------------- location sources ---------------- */
let watchId = null, simTarget = null, simSpeed = 1.4;
function startBrowserGPS() {
  if (watchId != null || !navigator.geolocation) return;
  try {
    watchId = navigator.geolocation.watchPosition(p => {
      if (S.opts.test) return;
      onPos(p.coords.latitude, p.coords.longitude, p.coords.speed, p.coords.accuracy, p.timestamp);
    }, () => { if (!S.opts.test && !me) { setTest(true); toast('No GPS here, test mode on'); } }, {enableHighAccuracy: true, maximumAge: 1000, timeout: 20000});
  } catch (e) { setTest(true); }
}
if (NATIVE && SK) {
  SK.addListener('location', d => { if (!S.opts.test) onPos(d.lat, d.lng, d.speed, d.accuracy, d.time); });
  SK.addListener('locationError', () => {});
}
async function startNativeGPS() {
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

/* test mode: tap the map to walk there */
function setTest(on) {
  S.opts.test = on; $('sTest').checked = on; $('testBar').classList.toggle('on', on);
  if (on && !me) onPos(...(S.lastPos || DEFAULT), 0, 5, Date.now());
  save();
}
document.querySelectorAll('#testBar button').forEach(b => b.onclick = () => {
  simSpeed = +b.dataset.s; document.querySelectorAll('#testBar button').forEach(x => x.classList.toggle('on', x === b));
});
map.on('click', e => { if (S.opts.test) { simTarget = e.latlng; follow = true; } });
setInterval(() => {
  if (!S.opts.test || !simTarget || !me) return;
  const d = map.distance(me, simTarget), step = simSpeed * .5;
  if (d <= step) { onPos(simTarget.lat, simTarget.lng, simSpeed, 5, Date.now()); simTarget = null; setTimeout(() => { if (!simTarget && me) onPos(me.lat, me.lng, 0, 5, Date.now()); }, 600); return; }
  const f = step / d; onPos(me.lat + (simTarget.lat - me.lat) * f, me.lng + (simTarget.lng - me.lng) * f, simSpeed, 5, Date.now());
}, 500);

/* ---------------- Apple Health ---------------- */
let H = null;
async function refreshHealth() {
  if (!(NATIVE && SK && S.health)) return;
  const r = await SK.healthToday().catch(() => null);
  if (r && r.ok) { H = r; if ($('v-fit').classList.contains('on')) renderFit(); if ($('v-log').classList.contains('on')) renderLog(); }
}
$('bHealth').onclick = async () => {
  if (!(NATIVE && SK)) { toast('Apple Health works in the iPhone app'); return; }
  const a = await SK.healthAvailable().catch(() => ({}));
  if (!a.available) { toast('Apple Health is not available'); return; }
  const r = await SK.healthAuthorize().catch(() => ({}));
  S.health = !!r.ok; save(); await refreshHealth(); renderFit();
};

/* ---------------- fitness tab ---------------- */
function todayFromSessions() {
  const k = dayKey(); let foot = 0, bike = 0, act = 0;
  for (const s of S.sessions) { if (dayKey(new Date(s.t)) !== k) continue; foot += (s.byMode.Walking || 0) + (s.byMode.Running || 0); bike += s.byMode.Cycling || 0; act += s.activeSec || 0; }
  if (sess) { foot += (sess.byMode.Walking || 0) + (sess.byMode.Running || 0); bike += sess.byMode.Cycling || 0; act += sess.activeSec; }
  return {foot, bike, act};
}
function metrics() {
  const t = todayFromSessions();
  if (H) return {steps: H.steps || 0, meters: (H.walkRunMeters || 0) + (H.cycleMeters || 0), kcal: H.activeKcal || 0, act: t.act, src: 'Apple Health'};
  return {steps: t.foot / 0.76, meters: t.foot + t.bike, kcal: t.foot / 1000 * 60 + t.bike / 1000 * 25, act: t.act, src: 'sessions (estimate)'};
}
function ring(cx, r, frac, col) {
  const c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<circle cx="64" cy="64" r="${r}" fill="none" stroke="${col}" stroke-opacity=".18" stroke-width="11"/>` +
    (f > 0 ? `<circle cx="64" cy="64" r="${r}" fill="none" stroke="${col}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 64 64)"/>` : '');
}
function renderFit() {
  const m = metrics(), w = today().water.reduce((a, b) => a + b, 0);
  $('fitDate').textContent = new Date().toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'});
  $('rings').innerHTML = ring(64, 56, m.steps / S.goals.steps, '#ff8a1f') + ring(64, 42, w / S.goals.water, '#38bdf8') + ring(64, 28, m.act / 1800, '#3ccf91');
  $('ringList').innerHTML =
    `<div><span style="color:#ff8a1f">●</span> Steps<br><b>${num(m.steps)}</b> / ${num(S.goals.steps)}</div>` +
    `<div><span style="color:#38bdf8">●</span> Water<br><b>${num(w)}</b> / ${num(S.goals.water)} ml</div>` +
    `<div><span style="color:#3ccf91">●</span> Active<br><b>${Math.round(m.act / 60)}</b> / 30 min</div>` +
    `<div class="note">${distTxt(m.meters)} · ${num(m.kcal)} kcal · from ${m.src}</div>`;
  $('healthState').textContent = S.health ? 'Connected' : 'Not connected';
  $('bHealth').style.display = S.health ? 'none' : '';
  $('healthNote').textContent = S.health ? 'Steps, distance and active calories come from Apple Health.' : 'Connect to use your real steps, distance and active calories.';
  // week chart
  const days = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push({k: dayKey(d), l: d.toLocaleDateString(undefined, {weekday: 'narrow'}), m: 0}); }
  for (const s of S.sessions) { const k = dayKey(new Date(s.t)), d = days.find(x => x.k === k); if (d) d.m += s.m - (s.byMode.Driving || 0); }
  const mx = Math.max(1, ...days.map(d => d.m));
  $('weekChart').innerHTML = days.map(d => `<div><i style="height:${Math.max(3, d.m / mx * 80)}px" title="${esc(distTxt(d.m))}"></i><span>${esc(d.l)}</span></div>`).join('');
  // sessions
  $('sessCount').textContent = S.sessions.length ? S.sessions.length + ' total' : '';
  $('sessList').innerHTML = S.sessions.length ? S.sessions.slice(0, 20).map(s => {
    const top = Object.entries(s.byMode).sort((a, b) => b[1] - a[1])[0];
    return `<div class="item"><div class="grow"><b>${esc(distTxt(s.m))}</b> · ${esc(fmtTime(s.dur))}<small>${esc(new Date(s.t).toLocaleString(undefined, {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}))} · ${top ? esc(top[0]) : 'Idle'}</small></div><div style="text-align:right"><b style="color:var(--me)">${s.zones}</b> zones<small>${num(s.pts)} pts</small></div></div>`;
  }).join('') : '<p class="empty">No sessions yet. Go to the map and press Start session.</p>';
}

/* ---------------- log tab ---------------- */
function renderLog() {
  const d = today(), w = d.water.reduce((a, b) => a + b, 0), g = S.goals.water;
  $('waterTxt').textContent = `${num(w)} / ${num(g)} ml`;
  const cups = 8, full = Math.min(cups, Math.round(w / g * cups));
  $('glass').innerHTML = Array.from({length: cups}, (_, i) => `<i class="${i < full ? 'full' : ''}"></i>`).join('');
  const kin = d.food.reduce((a, f) => a + (f.k || 0), 0), kout = metrics().kcal;
  $('kIn').textContent = num(kin); $('kOut').textContent = num(kout); $('kNet').textContent = num(kin - kout);
  $('kcalTxt').textContent = `${num(kin)} in · ${num(kout)} burned`;
  $('foodList').innerHTML = d.food.length ? d.food.map((f, i) => `<div class="item"><div class="grow"><b>${esc(f.n)}</b><small>${esc(f.m)} · ${esc(new Date(f.t).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'}))}</small></div><b>${f.k ? num(f.k) + ' kcal' : ''}</b><button class="x" data-i="${i}" aria-label="Remove">×</button></div>`).join('') : '<p class="empty">Nothing logged yet today.</p>';
  $('foodList').querySelectorAll('.x').forEach(b => b.onclick = () => { today().food.splice(+b.dataset.i, 1); save(); renderLog(); });
  $('recentWrap').style.display = S.recentFood.length ? '' : 'none';
  $('recent').innerHTML = S.recentFood.map((f, i) => `<button class="btn ghost small" data-i="${i}">${esc(f.n)}${f.k ? ' · ' + num(f.k) : ''}</button>`).join('');
  $('recent').querySelectorAll('button').forEach(b => b.onclick = () => { const f = S.recentFood[+b.dataset.i]; addFood(f.n, f.k, mealNow()); });
}
document.querySelectorAll('[data-ml]').forEach(b => b.onclick = () => {
  const ml = +b.dataset.ml; today().water.push(ml); save(); renderLog(); toast('+' + ml + ' ml'); buzz('LIGHT');
  if (S.opts.healthWater && NATIVE && SK) SK.healthWriteWater({ml}).catch(() => {});
});
$('bWaterUndo').onclick = () => { if (today().water.pop() != null) { save(); renderLog(); } };
const mealNow = () => { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snack'; };
function addFood(n, k, m) {
  today().food.push({n, k, m, t: Date.now()});
  S.recentFood = [{n, k}, ...S.recentFood.filter(f => f.n.toLowerCase() !== n.toLowerCase())].slice(0, 8);
  save(); renderLog(); toast('Logged ' + n);
}
$('bAddFood').onclick = () => { $('fName').value = ''; $('fKcal').value = ''; $('fMeal').value = mealNow(); $('foodModal').classList.add('on'); setTimeout(() => $('fName').focus(), 50); };
$('fCancel').onclick = () => $('foodModal').classList.remove('on');
$('fSave').onclick = () => {
  const n = $('fName').value.trim(); if (!n) { $('fName').focus(); return; }
  const k = Math.max(0, Math.min(5000, parseInt($('fKcal').value, 10) || 0));
  addFood(n.slice(0, 60), k, $('fMeal').value); $('foodModal').classList.remove('on');
};

/* ---------------- ranks tab ---------------- */
function renderRank() {
  const ws = weekStart(), hrs = Math.max(1, (Date.now() - ws.getTime()) / 36e5), w = weekNum();
  if (S.week.id !== weekKey()) S.week = {id: weekKey(), pts: 0};
  $('weekLbl').textContent = 'Week of ' + ws.toLocaleDateString(undefined, {month: 'long', day: 'numeric'});
  const players = AI.map(([n, t, rate], i) => ({n, t, p: Math.floor(rate * 0.45 * hrs * (0.7 + 0.6 * hash(i, w, 3)))}));
  players.push({n: S.name || 'You', t: S.team, p: S.week.pts, me: true});
  players.sort((a, b) => b.p - a.p);
  $('rankList').innerHTML = players.map((p, i) => `<div class="rank${p.me ? ' me' : ''}"><span class="n">${i + 1}</span><i class="dot" style="background:${TEAMS[p.t].col}"></i><span class="nm">${esc(p.n)}${p.me ? ' (you)' : ''}</span><span class="pt">${num(p.p)}</span></div>`).join('');
  drawRivals();
  const tot = Math.max(1, viewCounts.orange + viewCounts.red + viewCounts.blue);
  $('teamBars').innerHTML = Object.entries(TEAMS).map(([k, t]) => `<div class="team"><span style="color:${t.col}">${esc(t.name)}${k === S.team ? ' ★' : ''}</span><div class="tb"><i style="width:${viewCounts[k] / tot * 100}%;background:${t.col}"></i></div><span style="text-align:right">${num(viewCounts[k])}</span></div>`).join('');
  const myRank = players.findIndex(p => p.me) + 1;
  $('youStats').innerHTML = [
    ['Lv ' + level(), num(S.xp) + ' XP'], ['#' + myRank, 'this week'], [num(Object.keys(S.own).length), 'zones held'],
    [num(S.tokens), 'tokens'], [num(S.sessions.length), 'sessions'], [distTxt(S.sessions.reduce((a, s) => a + s.m, 0)), 'all-time distance']
  ].map(([b, l]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(l)}</span></div>`).join('');
  // settings
  $('sName').value = S.name; $('sSteps').value = S.goals.steps; $('sWater').value = S.goals.water;
  $('sRemind').checked = S.opts.remind; $('sHealthWater').checked = S.opts.healthWater; $('sAwake').checked = S.opts.awake; $('sTest').checked = S.opts.test;
  document.querySelectorAll('#sUnits button').forEach(b => b.classList.toggle('on', b.dataset.u === S.units));
  $('homeNote').textContent = S.home ? 'Set. Zones within 150 m of home stay private.' : 'Not set. Zones around home stay private once multiplayer arrives.';
  $('bHome').textContent = S.home ? 'Clear' : 'Set here';
}
$('sName').onchange = () => { S.name = $('sName').value.trim().slice(0, 20); save(); renderRank(); };
$('sSteps').onchange = () => { S.goals.steps = Math.max(500, Math.min(60000, +$('sSteps').value || 8000)); save(); };
$('sWater').onchange = () => { S.goals.water = Math.max(250, Math.min(8000, +$('sWater').value || 2500)); save(); };
document.querySelectorAll('#sUnits button').forEach(b => b.onclick = () => { S.units = b.dataset.u; save(); renderRank(); hud(); });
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
  await NOTIF.schedule({notifications: ids.map((id, i) => ({id, title: 'Water break', body: 'Time for a glass of water. Log it in Street Kings.', schedule: {on: {hour: 9 + i * 2, minute: 0}, allowWhileIdle: true}}))}).catch(() => {});
  toast('Water reminders on');
};
$('bHome').onclick = () => {
  if (S.home) S.home = null; else if (me) S.home = [me.lat, me.lng]; else { toast('Waiting for your location'); return; }
  save(); renderRank(); drawRivals();
};
let resetArm = 0;
$('bReset').onclick = () => {
  if (Date.now() - resetArm > 3000) { resetArm = Date.now(); $('bReset').textContent = 'Tap again to erase everything'; return; }
  const keep = {name: S.name, team: S.team, onboarded: true};
  S = Object.assign(fresh(), keep); save(); redrawAllOwn(); drawTokens(); renderAll(); $('bReset').textContent = 'Reset all data'; toast('All data reset');
};

/* ---------------- tabs ---------------- */
function show(v) {
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'map') setTimeout(() => map.invalidateSize(), 50);
  if (v === 'fit') { renderFit(); refreshHealth(); }
  if (v === 'log') renderLog();
  if (v === 'rank') renderRank();
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => show(b.dataset.v));
function renderAll() { hud(); if ($('v-fit').classList.contains('on')) renderFit(); if ($('v-log').classList.contains('on')) renderLog(); if ($('v-rank').classList.contains('on')) renderRank(); }

/* ---------------- onboarding ---------------- */
let pick = 'orange';
function renderPick() {
  $('teamPick').innerHTML = Object.entries(TEAMS).map(([k, t]) => `<button data-t="${k}" class="${k === pick ? 'on' : ''}"><i style="background:${t.col}"></i><span><b>${esc(t.name)}</b><small>${esc(t.tag)}</small></span></button>`).join('');
  $('teamPick').querySelectorAll('button').forEach(b => b.onclick = () => { pick = b.dataset.t; renderPick(); });
}
$('oGo').onclick = () => {
  S.name = $('oName').value.trim().slice(0, 20) || 'Street King'; S.team = pick; S.onboarded = true; save();
  $('onb').classList.remove('on'); boot2();
};

/* ---------------- boot ---------------- */
function boot2() {
  redrawAllOwn(); runRaids(); drawRivals(); drawTokens(); hud();
  $('testBar').classList.toggle('on', S.opts.test);
  if (S.opts.test && !me) onPos(...(S.lastPos || DEFAULT), 0, 5, Date.now());
  startNativeGPS(); refreshHealth();
}
async function boot() {
  let st = null;
  if (PREFS) { try { const r = await PREFS.get({key: KEY}); if (r && r.value) { const j = JSON.parse(r.value); if (j && j.v === 1) st = j; } } catch (e) {} }
  st = st || loadLocal();
  if (st) S = Object.assign(fresh(), st, {goals: Object.assign(fresh().goals, st.goals), opts: Object.assign(fresh().opts, st.opts)});
  // drop collected-token lists older than 3 days
  for (const k of Object.keys(S.collected)) if (dayNum() - dayNum(new Date(k + 'T12:00')) > 3) delete S.collected[k];
  if (S.lastPos) map.setView(S.lastPos, 16);
  if (!S.onboarded) { renderPick(); $('onb').classList.add('on'); }
  else boot2();
}
boot();
})();
