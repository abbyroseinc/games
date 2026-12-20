/* Street Kings — own your city by moving through it.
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
const ic = (name, style = '') => `<svg class="i"${style ? ` style="${style}"` : ''}><use href="#i-${name}"/></svg>`;

/* ---------------- crews + AI rivals ---------------- */
const TEAMS = {
  orange: {name: 'Orange Kings', col: '#ff8a1f', tag: 'Fast and loud', icon: 'crown'},
  red:    {name: 'Red Vipers',   col: '#ef4b55', tag: 'Sneaky raiders', icon: 'bolt'},
  blue:   {name: 'Blue Sharks',  col: '#3b82f6', tag: 'Calm, everywhere', icon: 'shield'}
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
  health: false, lastRaid: 0, steals: 0, streak: {n: 0, last: 0}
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
const fmtTime = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + ':' + pad(m) + ':' + pad(s % 60) : m + ':' + pad(s % 60); };
const num = n => Math.round(n).toLocaleString();
function addPts(p) {
  const before = lvlOf(S.xp);
  if (S.week.id !== weekKey()) S.week = {id: weekKey(), pts: 0};
  S.week.pts += p; S.xp += p;
  const after = lvlOf(S.xp);
  if (after > before) setTimeout(() => { toast('Level up! You are level ' + after); buzz('HEAVY'); }, 700);
}
const initial = n => (String(n || '?').trim()[0] || '?').toUpperCase();
const avatar = (name, team) => `<span class="av" style="background:${TEAMS[team].col}">${esc(initial(name))}</span>`;
function openM(id) { $(id).classList.add('on'); }
$$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) m.classList.remove('on'); }));

/* ---------------- map ---------------- */
const DEFAULT = [40.334, -74.600];
const map = L.map('map', {zoomControl: false, attributionControl: true, preferCanvas: true, maxZoom: 19, minZoom: 3}).setView(DEFAULT, 16);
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

/* rival zones: deterministic per week so the map looks alive without a server */
function rivalOf(q, r) {
  if (S.home && map.distance(hexCenter(q, r), S.home) < 150) return null;
  const w = weekNum(); if (hash(q, r, w, 11) > 0.11) return null;
  return ['orange', 'red', 'blue'][Math.floor(hash(q, r, w, 12) * 3)];
}
function runRaids() {
  const d = dayNum(); if (S.lastRaid === d) return; S.lastRaid = d;
  const now = Date.now(); let lost = 0;
  for (const [id, ts] of Object.entries(S.own)) {
    if (now - ts < 3 * 864e5) continue;
    const [q, r] = id.split(',').map(Number);
    if (hash(q, r, d, 9) < 0.035) { delete S.own[id]; lost++; }
  }
  if (lost) setTimeout(() => toast(`Rivals took ${lost} of your zones. Take them back!`), 1800);
  save();
}

const ownLayer = L.layerGroup().addTo(map), rivLayer = L.layerGroup().addTo(map);
const ownShapes = {};
let viewCounts = {orange: 0, red: 0, blue: 0};
function drawOwn(id) {
  if (ownShapes[id]) return;
  const [q, r] = id.split(',').map(Number), col = TEAMS[S.team].col;
  ownShapes[id] = L.polygon(hexPoly(q, r), {renderer, color: '#fff', weight: 1.5, opacity: .9, fillColor: col, fillOpacity: .5, interactive: false}).addTo(ownLayer);
}
function redrawAllOwn() { ownLayer.clearLayers(); for (const k in ownShapes) delete ownShapes[k]; Object.keys(S.own).forEach(drawOwn); }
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
      L.polygon(hexPoly(q, r), {renderer, color: col, weight: mate ? 1 : 1.6, dashArray: mate ? '3 4' : null, fillColor: col, fillOpacity: mate ? .12 : .28, interactive: false}).addTo(rivLayer);
    }
  }
}

/* ---------------- tokens (per ~250 m cell, new set each day) ---------------- */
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
function tokensAround(ll, radiusCells) {
  const p = proj(ll), cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL), got = new Set(gotToday()), out = [];
  for (let x = cx - radiusCells; x <= cx + radiusCells; x++) for (let y = cy - radiusCells; y <= cy + radiusCells; y++)
    for (const t of cellTokens(x, y)) if (!got.has(t.id)) out.push(t);
  return out;
}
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
    tokMarks[id] = L.marker(t.ll, {icon: L.divIcon({className: '', html: `<div class="tok-ico${cls}">${t.v}</div>`, iconSize: [30, 30], iconAnchor: [15, 15]}), interactive: false}).addTo(tokLayer);
  }
}
function collectNear(ll, mult) {
  const got = gotToday();
  for (const t of tokensAround(ll, 1)) {
    if (map.distance(t.ll, ll) > 30) continue;
    got.push(t.id);
    const gain = t.v * Math.max(1, mult);
    S.tokens += gain; today().tokens++; addPts(gain); if (sess) { sess.tokens += gain; sess.pts += gain; }
    if (tokMarks[t.id]) { tokLayer.removeLayer(tokMarks[t.id]); delete tokMarks[t.id]; }
    toast('+' + gain + ' tokens'); buzz('HEAVY');
  }
}
map.on('moveend', () => { drawRivals(); drawTokens(); hud(); });

/* ---------------- zone info (tap a zone; long-press in test mode) ---------------- */
function zoneInfo(ll) {
  const id = hexId(ll), [q, r] = id.split(',').map(Number);
  let col, title, body;
  if (S.own[id]) {
    col = TEAMS[S.team].col; title = 'Your zone';
    body = `<b>Held by you</b><div class="note">Since ${esc(new Date(S.own[id]).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}))}. Rivals can raid zones older than 3 days, so pass through again to keep it safe.</div>`;
  } else {
    const t = rivalOf(q, r);
    if (t && t !== S.team) { col = TEAMS[t].col; title = TEAMS[t].name; body = `<b>Rival zone</b><div class="note">Move through it during a session to take it. Steals pay 25 points × your mode bonus.</div>`; }
    else if (t) { col = TEAMS[t].col; title = 'Crew zone'; body = `<b>Held by your crew</b><div class="note">A teammate owns this one. Claim it yourself for points.</div>`; }
    else { col = '#5b6386'; title = 'Open zone'; body = `<b>Nobody owns this</b><div class="note">Move through it during a session to claim it: 10 points × your mode bonus.</div>`; }
  }
  if (me) body += `<div class="note" style="margin-top:6px">${esc(shortDist(map.distance(me, hexCenter(q, r))))} away</div>`;
  $('zTitle').firstChild.textContent = title + ' ';
  $('zHex').setAttribute('fill', col); $('zBody').innerHTML = body; openM('mZone');
}

/* ---------------- player + sessions ---------------- */
let me = null, meMark = null, follow = true, sess = null, trail = null, lastFix = null, speeds = [];
const MULT = {Walking: 3, Running: 3, Cycling: 2, Driving: 1, Idle: 0};
const MODEICON = {Walking: 'walk', Running: 'run', Cycling: 'bike', Driving: 'car', Idle: 'pause'};
const classify = v => v < 0.5 ? 'Idle' : v < 2.6 ? 'Walking' : v < 5 ? 'Running' : v < 9 ? 'Cycling' : 'Driving';
map.on('dragstart', () => { follow = false; });
$('bMe').onclick = () => { follow = true; if (me) map.setView(me, Math.max(map.getZoom(), 17)); };

function onPos(lat, lng, speed, acc, time) {
  const ll = L.latLng(lat, lng), first = !me;
  me = ll; S.lastPos = [lat, lng];
  if (!meMark) meMark = L.marker(ll, {icon: L.divIcon({className: '', html: '<div class="me-ico"></div>', iconSize: [26, 26], iconAnchor: [13, 13]}), zIndexOffset: 1000, interactive: false}).addTo(map);
  else meMark.setLatLng(ll);
  if (first) map.setView(ll, 17); else if (follow) map.panTo(ll, {animate: true, duration: .5});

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
        sess.m += d;
        if (mode !== 'Idle') {
          sess.byMode[mode] = (sess.byMode[mode] || 0) + d;
          if (mode !== 'Driving') sess.activeSec += Math.min(dt, 30);
          if (mode === 'Walking' || mode === 'Running') today().foot += d;
        }
      }
    }
    if (trail) trail.addLatLng(ll); else trail = L.polyline([ll], {color: '#fff', weight: 4, opacity: .8, dashArray: '2 8', lineCap: 'round'}).addTo(map);
    if (mode !== 'Idle') {
      const id = hexId(ll);
      if (!S.own[id]) {
        const [q, r] = id.split(',').map(Number), was = rivalOf(q, r), stolen = was && was !== S.team;
        S.own[id] = Date.now(); drawOwn(id);
        const p = (stolen ? 25 : 10) * MULT[mode];
        addPts(p); sess.zones++; sess.pts += p; today().zones++;
        if (stolen) { S.steals++; today().steals++; drawRivals(); }
        toast(stolen ? `Taken from ${TEAMS[was].name}! +${p}` : `Zone claimed +${p}`); buzz('LIGHT');
      }
    }
    $('modeTxt').textContent = mode === 'Idle' ? 'Paused' : mode;
    $('modeSub').textContent = mode === 'Idle' ? 'Start moving to claim zones' : (S.units === 'mi' ? (med * 2.237).toFixed(1) + ' mph' : (med * 3.6).toFixed(1) + ' km/h');
    $('modeUse').setAttribute('href', '#i-' + MODEICON[mode]);
    $('mult').textContent = '×' + MULT[mode];
  }
  if (good) collectNear(ll, sess ? MULT[mode] : 1);
  lastFix = {ll, t: time};
  hud(); save();
}

function hud() {
  const l = lvlOf(S.xp), t = TEAMS[S.team];
  $('pAv').firstChild.textContent = initial(S.name); $('pAv').style.background = t.col;
  $('pLv').textContent = l; $('pName').textContent = S.name || 'Street King';
  $('pXp').style.width = ((S.xp - xpFor(l)) / (xpFor(l + 1) - xpFor(l)) * 100) + '%';
  $('wTok').textContent = num(S.tokens); $('wZone').textContent = num(Object.keys(S.own).length);
  $('wHexP').setAttribute('fill', t.col);
  $('wStreak').textContent = streakNow();
  if (sess) {
    $('lDist').textContent = miOrKm(sess.m).toFixed(2); $('lDistU').textContent = S.units;
    $('lZones').textContent = sess.zones; $('lPts').textContent = num(sess.pts);
  }
  const ready = quests().filter(q => q.done && !q.claimed).length;
  $('questN').style.display = ready ? '' : 'none'; $('questN').textContent = ready;
  const near = me ? tokensAround(me, 1).filter(x => map.distance(x.ll, me) < 300).length : 0;
  $('radarN').style.display = near ? '' : 'none'; $('radarN').textContent = near;
}
setInterval(() => { if (sess) $('lTime').textContent = fmtTime((Date.now() - sess.t0) / 1000); }, 1000);

async function startSession() {
  if (NATIVE && SK) {
    const st = (await SK.requestLocation({always: true}).catch(() => ({}))).status;
    if (st === 'denied' || st === 'restricted') { toast('Location is off. Turn it on in Settings'); return; }
    if (st === 'whenInUse') setTimeout(() => toast('Tip: allow "Always" to track with the screen off'), 1800);
    SK.startTracking().catch(() => {});
    if (S.opts.awake) SK.keepAwake({on: true}).catch(() => {});
  }
  sess = {t0: Date.now(), m: 0, zones: 0, tokens: 0, pts: 0, byMode: {}, activeSec: 0};
  speeds = []; lastFix = me ? {ll: me, t: Date.now()} : null;
  if (trail) { map.removeLayer(trail); trail = null; }
  $('go').classList.add('stop'); $('goUse').setAttribute('href', '#i-stop'); $('goTxt').textContent = 'STOP';
  $('live').classList.add('on');
  $('modeTxt').textContent = 'Waiting for movement'; $('modeSub').textContent = 'Start moving to claim zones'; $('mult').textContent = '×0';
  $('modeUse').setAttribute('href', '#i-pause'); $('lTime').textContent = '0:00';
  hud(); buzz('MEDIUM'); toast('Session started. Go claim your streets!');
}
function stopSession() {
  const s = sess; sess = null;
  if (NATIVE && SK) { SK.keepAwake({on: false}).catch(() => {}); if (document.hidden) SK.stopTracking().catch(() => {}); }
  $('go').classList.remove('stop'); $('goUse').setAttribute('href', '#i-play'); $('goTxt').textContent = 'START';
  $('live').classList.remove('on');
  const dur = (Date.now() - s.t0) / 1000;
  if (dur > 20 || s.m > 30) {
    S.sessions.unshift({t: s.t0, dur, m: s.m, zones: s.zones, tokens: s.tokens, pts: s.pts, byMode: s.byMode, activeSec: s.activeSec});
    S.sessions = S.sessions.slice(0, 300);
    const top = Object.entries(s.byMode).sort((a, b) => b[1] - a[1])[0];
    $('sumStats').innerHTML = [
      ['pin', distTxt(s.m), 'distance', '#ff8a1f'], ['clock', fmtTime(dur), 'time', '#38bdf8'],
      ['hex', s.zones, 'zones', '#ff8a1f'], ['star', num(s.pts), 'points', '#ffd34d'],
      ['bolt', num(s.tokens), 'tokens', '#ffd34d'], [top ? MODEICON[top[0]] : 'pause', top ? top[0] : 'Idle', 'mostly', '#34d399']
    ].map(([i, b, l, c]) => `<div class="tile"><span class="ti" style="background:${c}22;color:${c}">${ic(i)}</span><span><b>${esc(b)}</b><span>${l}</span></span></div>`).join('');
    openM('mSum');
  }
  save(); hud(); buzz('MEDIUM');
}
$('go').onclick = () => sess ? stopSession() : startSession();

/* ---------------- location sources ---------------- */
let watchId = null, simTarget = null, simSpeed = 1.4;
function startBrowserGPS() {
  if (watchId != null || !navigator.geolocation) { if (!me) setTest(true); return; }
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
  S.opts.test = on; $('sTest').checked = on; $('testBar').classList.toggle('on', on);
  if (on && !me) onPos(...(S.lastPos || DEFAULT), 0, 5, Date.now());
  save();
}
$$('#testBar button').forEach(b => b.onclick = () => { simSpeed = +b.dataset.s; $$('#testBar button').forEach(x => x.classList.toggle('on', x === b)); });
map.on('click', e => { if (S.opts.test) { simTarget = e.latlng; follow = true; } else zoneInfo(e.latlng); });
map.on('contextmenu', e => zoneInfo(e.latlng));
setInterval(() => {
  if (!S.opts.test || !simTarget || !me) return;
  const d = map.distance(me, simTarget), step = simSpeed * .5;
  if (d <= step) { onPos(simTarget.lat, simTarget.lng, simSpeed, 5, Date.now()); simTarget = null; setTimeout(() => { if (!simTarget && me) onPos(me.lat, me.lng, 0, 5, Date.now()); }, 600); return; }
  const f = step / d; onPos(me.lat + (simTarget.lat - me.lat) * f, me.lng + (simTarget.lng - me.lng) * f, simSpeed, 5, Date.now());
}, 500);

/* ---------------- daily quests + streak ---------------- */
const QUEST_POOL = [
  {k: 'zones', n: [8, 15, 25], t: n => `Claim ${n} zones`, ic: 'hex', col: '#ff8a1f', rw: n => n * 8},
  {k: 'foot', n: [800, 1600, 3200], t: n => `Walk or run ${shortDist(n)}`, ic: 'walk', col: '#34d399', rw: n => Math.round(n / 16)},
  {k: 'tokens', n: [3, 6, 10], t: n => `Grab ${n} tokens`, ic: 'star', col: '#ffd34d', rw: n => n * 12},
  {k: 'steals', n: [1, 3, 5], t: n => `Take ${n} rival zone${n > 1 ? 's' : ''}`, ic: 'bolt', col: '#ef4b55', rw: n => n * 40},
  {k: 'session', n: [1], t: () => 'Finish a 10-minute session', ic: 'clock', col: '#a78bfa', rw: () => 60}
];
function quests() {
  const d = dayNum(), td = today(), picks = [];
  const order = QUEST_POOL.map((q, i) => [hash(d, i, 77), q]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 3);
  for (const q of order) {
    const n = q.n[Math.floor(hash(d, q.k.length, 78) * q.n.length)];
    const prog = q.k === 'session' ? (S.sessions.some(s => dayKey(new Date(s.t)) === dayKey() && s.dur >= 600) ? 1 : 0) : (td[q.k] || 0);
    picks.push({id: q.k, title: q.t(n), ic: q.ic, col: q.col, n, prog: Math.min(prog, n), rw: q.rw(n)});
  }
  const w = td.water.reduce((a, b) => a + b, 0);
  picks.push({id: 'water', title: `Drink ${num(S.goals.water)} ml of water`, ic: 'drop', col: '#38bdf8', n: S.goals.water, prog: Math.min(w, S.goals.water), rw: 80});
  for (const p of picks) { p.done = p.prog >= p.n; p.claimed = td.quests.includes(p.id); }
  return picks;
}
function streakNow() { const d = dayNum(); return S.streak.last >= d - 1 ? S.streak.n : 0; }
function renderQuests() {
  const qs = quests();
  $('questList').innerHTML = qs.map(q => {
    const pct = q.prog / q.n * 100, progTxt = q.id === 'foot' ? `${miOrKm(q.prog).toFixed(2)} / ${miOrKm(q.n).toFixed(2)} ${S.units}` : q.id === 'water' ? `${num(q.prog)} / ${num(q.n)} ml` : `${num(q.prog)} / ${num(q.n)}`;
    const right = q.claimed ? `<span class="rw">Claimed</span>` : q.done ? `<button class="btn" data-q="${q.id}">Claim ${q.rw}</button>` : `<span class="rw">+${q.rw}</span>`;
    return `<div class="quest${q.claimed ? ' done' : ''}"><span class="ico" style="background:${q.col}22;color:${q.col}">${ic(q.ic)}</span><div class="grow"><b>${esc(q.title)}</b><div class="note">${esc(progTxt)}</div><div class="bar"><i style="width:${pct}%;background:${q.col}"></i></div></div>${right}</div>`;
  }).join('') + `<p class="note" style="margin:14px 0 0;text-align:center">${ic('flame', 'width:14px;height:14px;vertical-align:-2px;color:#ff7a59')} Day streak: ${streakNow()}. Claim at least one quest a day to keep it.</p>`;
  $('questList').querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const q = quests().find(x => x.id === b.dataset.q); if (!q || !q.done || q.claimed) return;
    today().quests.push(q.id); S.tokens += q.rw; addPts(q.rw);
    const d = dayNum(); if (S.streak.last !== d) { S.streak.n = S.streak.last === d - 1 ? S.streak.n + 1 : 1; S.streak.last = d; }
    save(); renderQuests(); hud(); toast('+' + q.rw + ' tokens'); buzz('HEAVY');
  });
}
$('bQuests').onclick = () => { renderQuests(); openM('mQuests'); };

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
    const col = t.v === 200 ? '#a78bfa' : t.v === 50 ? '#38bdf8' : '#ffd34d';
    return `<button class="item" data-i="${i}" style="border:0;text-align:left;width:100%"><span class="ico" style="background:${col}22;color:${col};font-weight:900">${t.v}</span><div class="grow"><b>${t.v === 200 ? 'Epic token' : t.v === 50 ? 'Rare token' : 'Token'}</b><small>${esc(shortDist(t.d))} away</small></div><svg class="i" viewBox="0 0 24 24" style="transform:rotate(${bearing(me, t.ll).toFixed(0)}deg);color:var(--mute)"><path d="M12 20V4M5 11l7-7 7 7"/></svg></button>`;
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
  S.health = !!r.ok; save(); await refreshHealth(); renderFit(); if (S.health) toast('Apple Health connected');
}
$('bHealth').onclick = connectHealth; $('bHealthTop').onclick = connectHealth;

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
  return {steps: t.foot / 0.76, meters: t.foot + t.bike, kcal: t.foot / 1000 * 60 + t.bike / 1000 * 25, act: t.act, src: 'estimates from your sessions'};
}
function ring(r, frac, col) {
  const c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${col}" stroke-opacity=".16" stroke-width="13"/>` +
    (f > 0 ? `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${col}" stroke-width="13" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 70 70)"/>` : '');
}
function renderFit() {
  const m = metrics(), w = today().water.reduce((a, b) => a + b, 0);
  $('fitDate').textContent = new Date().toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'});
  $('rings').innerHTML = ring(60, m.steps / S.goals.steps, '#ff8a1f') + ring(44, w / S.goals.water, '#38bdf8') + ring(28, m.act / 1800, '#34d399');
  $('legend').innerHTML =
    `<div><i style="background:#ff8a1f"></i><span><b>${num(m.steps)}</b> <span>/ ${num(S.goals.steps)} steps</span></span></div>` +
    `<div><i style="background:#38bdf8"></i><span><b>${num(w)}</b> <span>/ ${num(S.goals.water)} ml water</span></span></div>` +
    `<div><i style="background:#34d399"></i><span><b>${Math.round(m.act / 60)}</b> <span>/ 30 active min</span></span></div>`;
  $('fitTiles').innerHTML = [
    ['pin', distTxt(m.meters), 'distance', '#ff8a1f'], ['flame', num(m.kcal), 'active kcal', '#ff7a59'],
    ['hex', num(today().zones), 'zones today', '#ff8a1f'], ['star', num(today().tokens), 'tokens today', '#ffd34d']
  ].map(([i, b, l, c]) => `<div class="tile"><span class="ti" style="background:${c}22;color:${c}">${ic(i)}</span><span><b>${esc(b)}</b><span>${l}</span></span></div>`).join('');
  $('healthState').textContent = S.health ? 'Connected' : 'Not connected';
  $('bHealth').style.display = S.health ? 'none' : '';
  $('healthNote').textContent = S.health ? 'Steps, distance and active calories come from Apple Health.' : `Showing ${m.src}. Connect for your real steps, distance and calories.`;
  const days = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push({k: dayKey(d), l: d.toLocaleDateString(undefined, {weekday: 'narrow'}), m: 0, t: i === 0}); }
  for (const s of S.sessions) { const k = dayKey(new Date(s.t)), d = days.find(x => x.k === k); if (d) d.m += s.m - (s.byMode.Driving || 0); }
  const mx = Math.max(1, ...days.map(d => d.m)), tot = days.reduce((a, d) => a + d.m, 0);
  $('weekTot').textContent = distTxt(tot) + ' on foot and bike';
  $('weekChart').innerHTML = days.map(d => `<div class="${d.t ? 'today' : ''}"><em>${d.m ? esc(miOrKm(d.m).toFixed(1)) : ''}</em><i style="height:${Math.max(4, d.m / mx * 80)}px"></i><span>${esc(d.l)}</span></div>`).join('');
  $('sessCount').textContent = S.sessions.length ? S.sessions.length + ' total' : '';
  $('sessList').innerHTML = S.sessions.length ? S.sessions.slice(0, 20).map(s => {
    const top = Object.entries(s.byMode).sort((a, b) => b[1] - a[1])[0], mode = top ? top[0] : 'Idle';
    return `<div class="item"><span class="ico" style="background:rgba(255,138,31,.15);color:var(--me)">${ic(MODEICON[mode])}</span><div class="grow"><b>${esc(distTxt(s.m))}</b> · ${esc(fmtTime(s.dur))}<small>${esc(new Date(s.t).toLocaleString(undefined, {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}))}</small></div><div style="text-align:right"><b style="color:var(--me)">${s.zones}</b><small>zones</small></div></div>`;
  }).join('') : '<p class="empty">No sessions yet. Tap START on the map.</p>';
}

/* ---------------- log tab ---------------- */
const MEALS = [['Breakfast', 'sunrise', '#fbbf24'], ['Lunch', 'sun', '#fb923c'], ['Dinner', 'moon', '#a78bfa'], ['Snack', 'cookie', '#34d399']];
function renderLog() {
  const d = today(), w = d.water.reduce((a, b) => a + b, 0), g = S.goals.water, pct = Math.min(100, Math.round(w / g * 100));
  $('waterGoalTxt').textContent = 'Goal ' + num(g) + ' ml';
  $('bottleFill').style.height = pct + '%'; $('bottlePct').textContent = pct + '%';
  $('waterBig').innerHTML = `${num(w)} <small>ml · ${num(Math.max(0, g - w))} to go</small>`;
  const kin = d.food.reduce((a, f) => a + (f.k || 0), 0), kout = metrics().kcal;
  $('kIn').textContent = num(kin); $('kOut').textContent = num(kout); $('kNet').textContent = num(kin - kout);
  const html = MEALS.map(([m, i, c]) => {
    const items = d.food.map((f, idx) => ({...f, idx})).filter(f => f.m === m);
    if (!items.length) return '';
    const sum = items.reduce((a, f) => a + (f.k || 0), 0);
    return `<div class="meal"><h4><span style="color:${c}">${ic(i, 'width:16px;height:16px')}</span>${m}<b>${sum ? num(sum) + ' kcal' : ''}</b></h4><div class="list">` +
      items.map(f => `<div class="item"><div class="grow"><b>${esc(f.n)}</b><small>${esc(new Date(f.t).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'}))}</small></div><b>${f.k ? num(f.k) : ''}</b><button class="x" data-i="${f.idx}" aria-label="Remove">×</button></div>`).join('') + '</div></div>';
  }).join('');
  $('foodList').innerHTML = html || `<p class="empty">${ic('fork', 'width:30px;height:30px;display:block;margin:6px auto 8px;color:#3a4266')}Nothing logged yet today.</p>`;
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
$('bAddFood').onclick = () => { $('fName').value = ''; $('fKcal').value = ''; setMeal(mealNow()); openM('mFood'); setTimeout(() => $('fName').focus(), 60); };
$('fSave').onclick = () => {
  const n = $('fName').value.trim(); if (!n) { $('fName').focus(); return; }
  const k = Math.max(0, Math.min(5000, parseInt($('fKcal').value, 10) || 0));
  addFood(n.slice(0, 60), k, fMeal); $('mFood').classList.remove('on');
};

/* ---------------- ranks tab ---------------- */
function leaderboard() {
  const ws = weekStart(), hrs = Math.max(1, (Date.now() - ws.getTime()) / 36e5), w = weekNum();
  if (S.week.id !== weekKey()) S.week = {id: weekKey(), pts: 0};
  const players = AI.map(([n, t, rate], i) => ({n, t, p: Math.floor(rate * 0.45 * hrs * (0.7 + 0.6 * hash(i, w, 3)))}));
  players.push({n: S.name || 'You', t: S.team, p: S.week.pts, me: true});
  return players.sort((a, b) => b.p - a.p);
}
function renderRank() {
  $('weekLbl').textContent = 'Week of ' + weekStart().toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) + ' · resets Monday';
  const pl = leaderboard();
  const pod = (p, place, h) => p ? `<div class="pod${place === 1 ? ' first' : ''}">${avatar(p.n, p.t)}<span class="nm">${esc(p.n)}${p.me ? ' (you)' : ''}</span><span class="pt">${num(p.p)}</span><div class="step" style="height:${h}px;background:linear-gradient(180deg,${TEAMS[p.t].col},${TEAMS[p.t].col}44)">${place}</div></div>` : '<div></div>';
  $('podium').innerHTML = pod(pl[1], 2, 64) + pod(pl[0], 1, 92) + pod(pl[2], 3, 46);
  const myRank = pl.findIndex(p => p.me) + 1;
  $('rankList').innerHTML = (myRank <= 3 ? `<p class="note" style="margin:0 0 8px">You're #${myRank} this week. Keep it up!</p>` : '') +
    pl.slice(3).map((p, i) => `<div class="rank${p.me ? ' me' : ''}"><span class="n">${i + 4}</span>${avatar(p.n, p.t)}<span class="nm">${esc(p.n)}${p.me ? ' (you)' : ''}<small>${esc(TEAMS[p.t].name)}</small></span><span class="pt">${num(p.p)}</span></div>`).join('');
  drawRivals();
  const tot = Math.max(1, viewCounts.orange + viewCounts.red + viewCounts.blue);
  $('crews').innerHTML = Object.entries(TEAMS).map(([k, t]) => `<div class="crew"><span class="ico" style="background:${t.col};color:#1a1206">${ic(t.icon)}</span><div class="grow"><b>${esc(t.name)}</b>${k === S.team ? ' <span class="note">· your crew</span>' : ''}<div class="bar"><i style="width:${viewCounts[k] / tot * 100}%;background:${t.col}"></i></div></div><b>${num(viewCounts[k])}</b></div>`).join('');
}

/* ---------------- profile + badges ---------------- */
function badgeList() {
  const zones = Object.keys(S.own).length, foot = S.sessions.reduce((a, s) => a + (s.byMode.Walking || 0) + (s.byMode.Running || 0), 0);
  const waterDays = Object.values(S.days).filter(d => (d.water || []).reduce((a, b) => a + b, 0) >= S.goals.water).length;
  const drove = S.sessions.some(s => (s.byMode.Driving || 0) > 1000);
  return [
    ['hex', 'First zone', zones >= 1], ['crown', '50 zones', zones >= 50], ['shield', '250 zones', zones >= 250], ['bolt', 'First steal', S.steals >= 1],
    ['walk', '5 km on foot', foot >= 5000], ['run', 'Marathon total', foot >= 42195], ['flame', '7-day streak', S.streak.n >= 7], ['star', '1,000 tokens', S.tokens >= 1000],
    ['drop', 'Water goal ×3', waterDays >= 3], ['car', 'Road trip', drove], ['clock', '10 sessions', S.sessions.length >= 10], ['trophy', 'Level 10', lvlOf(S.xp) >= 10]
  ];
}
function renderProfile() {
  const l = lvlOf(S.xp), t = TEAMS[S.team];
  $('ppAv').textContent = initial(S.name); $('ppAv').style.background = t.col;
  $('ppName').textContent = S.name || 'Street King'; $('ppCrew').textContent = t.name + ' · Level ' + l;
  $('ppXp').style.width = ((S.xp - xpFor(l)) / (xpFor(l + 1) - xpFor(l)) * 100) + '%';
  $('ppXpTxt').textContent = `${num(S.xp - xpFor(l))} / ${num(xpFor(l + 1) - xpFor(l))} XP to level ${l + 1}`;
  const rank = leaderboard().findIndex(p => p.me) + 1;
  $('ppStats').innerHTML = [[num(Object.keys(S.own).length), 'zones'], ['#' + rank, 'this week'], [streakNow(), 'day streak'], [num(S.tokens), 'tokens'], [num(S.sessions.length), 'sessions'], [distTxt(S.sessions.reduce((a, s) => a + s.m, 0)), 'all time']]
    .map(([b, l2]) => `<div class="stat"><b>${esc(b)}</b><span>${esc(l2)}</span></div>`).join('');
  const bl = badgeList();
  $('badges').innerHTML = bl.map(([i, n, got]) => `<div class="bdg${got ? ' got' : ''}"><i>${ic(i)}</i>${esc(n)}</div>`).join('');
}
$('prof').onclick = () => { renderProfile(); openM('mProf'); };

/* ---------------- settings ---------------- */
function renderSettings() {
  $('sName').value = S.name; $('sSteps').value = S.goals.steps; $('sWater').value = S.goals.water;
  $('sRemind').checked = S.opts.remind; $('sHealthWater').checked = S.opts.healthWater; $('sAwake').checked = S.opts.awake; $('sTest').checked = S.opts.test;
  $$('#sUnits button').forEach(b => b.classList.toggle('on', b.dataset.u === S.units));
  $('homeNote').textContent = S.home ? 'On. Zones within 150 m of home stay private.' : 'Off. Hide the zones around your home.';
  $('bHomeTxt').textContent = S.home ? 'Clear' : 'Set here';
}
const openSettings = () => { renderSettings(); $('mProf').classList.remove('on'); openM('mSet'); };
$('bSettings').onclick = openSettings; $('bSettings2').onclick = openSettings;
$('sName').onchange = () => { S.name = $('sName').value.trim().slice(0, 20) || 'Street King'; save(); hud(); };
$('sSteps').onchange = () => { S.goals.steps = Math.max(500, Math.min(60000, +$('sSteps').value || 8000)); save(); };
$('sWater').onchange = () => { S.goals.water = Math.max(250, Math.min(8000, +$('sWater').value || 2500)); save(); };
$$('#sUnits button').forEach(b => b.onclick = () => { S.units = b.dataset.u; save(); renderSettings(); hud(); });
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
  save(); renderSettings(); drawRivals(); toast(S.home ? 'Home zone set' : 'Home zone cleared');
};
let resetArm = 0;
$('bReset').onclick = () => {
  if (Date.now() - resetArm > 3000) { resetArm = Date.now(); $('bReset').textContent = 'Tap again'; return; }
  const keep = {name: S.name, team: S.team, onboarded: true, opts: S.opts};
  S = Object.assign(fresh(), keep); save(); redrawAllOwn(); drawTokens(); drawRivals(); hud(); $('bReset').textContent = 'Reset'; toast('All data reset');
};

/* ---------------- tabs ---------------- */
function show(v) {
  $$('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'map') setTimeout(() => map.invalidateSize(), 50);
  if (v === 'fit') { renderFit(); refreshHealth(); }
  if (v === 'log') renderLog();
  if (v === 'rank') renderRank();
}
$$('#tabs button').forEach(b => b.onclick = () => show(b.dataset.v));
function renderAll() { hud(); if ($('v-fit').classList.contains('on')) renderFit(); if ($('v-log').classList.contains('on')) renderLog(); if ($('v-rank').classList.contains('on')) renderRank(); }

/* ---------------- onboarding ---------------- */
let pick = 'orange';
function renderPick() {
  $('teamPick').innerHTML = Object.entries(TEAMS).map(([k, t]) => `<button data-t="${k}" class="${k === pick ? 'on' : ''}"><i style="background:${t.col}">${ic(t.icon)}</i><b>${esc(t.name)}</b><small>${esc(t.tag)}</small></button>`).join('');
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
  startGPS(); refreshHealth();
}
async function boot() {
  let st = null;
  if (PREFS) { try { const r = await PREFS.get({key: KEY}); if (r && r.value) { const j = JSON.parse(r.value); if (j && j.v === 1) st = j; } } catch (e) {} }
  st = st || loadLocal();
  if (st) S = Object.assign(fresh(), st, {goals: Object.assign(fresh().goals, st.goals), opts: Object.assign(fresh().opts, st.opts), streak: Object.assign(fresh().streak, st.streak || {})});
  for (const k of Object.keys(S.collected)) if (dayNum() - dayNum(new Date(k + 'T12:00')) > 3) delete S.collected[k];
  if (S.lastPos) map.setView(S.lastPos, 16);
  hud();
  if (!S.onboarded) { renderPick(); $('onb').classList.add('on'); }
  else boot2();
}
boot();
})();
