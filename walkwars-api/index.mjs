// WalkWars API: one AWS Lambda (Node 20) behind a Function URL, DynamoDB single table, S3 for report photos.
// Routes: POST /v1/register, POST /v1/sync, GET /v1/zones, GET /v1/leaderboard, POST /v1/report, POST /v1/food-photo
// A scheduled event ({"tick":true}, every 30 min) moves the computer players.
import crypto from 'node:crypto';

const TABLE = process.env.TABLE || 'walkwars';
const BUCKET = process.env.BUCKET || '';
const RE = 6378137, HR = 50, SQ3 = Math.sqrt(3), TILE = 32; // hex radius 50 m (Web Mercator), tiles of 32x32 hexes (~1.2 km)
const DAY = 864e5;

/* ---------------- storage (DynamoDB, or in-memory for tests) ---------------- */
let db;
export function useMemoryDb() {
  const rows = new Map(), k = (pk, sk) => pk + '\u0000' + sk;
  db = {
    async get(pk, sk) { const r = rows.get(k(pk, sk)); return r ? structuredClone(r) : null; },
    async put(item) { rows.set(k(item.pk, item.sk), structuredClone(item)); },
    async del(pk, sk) { rows.delete(k(pk, sk)); },
    async query(pk, prefix = '') { return [...rows.values()].filter(r => r.pk === pk && r.sk.startsWith(prefix)).map(r => structuredClone(r)); },
    async top(index, key, limit) { const f = index === 'g1' ? ['g1pk', 'g1sk'] : ['g2pk', 'g2sk']; return [...rows.values()].filter(r => r[f[0]] === key).sort((a, b) => b[f[1]] - a[f[1]]).slice(0, limit).map(r => structuredClone(r)); },
    async countAbove(index, key, val) { const f = index === 'g1' ? ['g1pk', 'g1sk'] : ['g2pk', 'g2sk']; let n = 0, all = 0; for (const r of rows.values()) if (r[f[0]] === key) { all++; if (r[f[1]] > val) n++; } return {above: n, total: all}; },
    _rows: rows
  };
  return db;
}
async function useDynamo() {
  const {DynamoDBClient} = await import('@aws-sdk/client-dynamodb');
  const {DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, QueryCommand} = await import('@aws-sdk/lib-dynamodb');
  const c = DynamoDBDocumentClient.from(new DynamoDBClient({}), {marshallOptions: {removeUndefinedValues: true}});
  const pages = async (input) => { const out = []; let start; do { const r = await c.send(new QueryCommand({...input, ExclusiveStartKey: start})); out.push(...(r.Items || [])); start = r.LastEvaluatedKey; } while (start && out.length < 5000); return out; };
  db = {
    async get(pk, sk) { return (await c.send(new GetCommand({TableName: TABLE, Key: {pk, sk}}))).Item || null; },
    async put(item) { await c.send(new PutCommand({TableName: TABLE, Item: item})); },
    async del(pk, sk) { await c.send(new DeleteCommand({TableName: TABLE, Key: {pk, sk}})); },
    async query(pk, prefix = '') { return pages({TableName: TABLE, KeyConditionExpression: prefix ? 'pk = :p AND begins_with(sk, :s)' : 'pk = :p', ExpressionAttributeValues: prefix ? {':p': pk, ':s': prefix} : {':p': pk}}); },
    async top(index, key, limit) { const f = index === 'g1' ? 'g1pk' : 'g2pk'; return (await c.send(new QueryCommand({TableName: TABLE, IndexName: index + 'i', KeyConditionExpression: `${f} = :k`, ExpressionAttributeValues: {':k': key}, ScanIndexForward: false, Limit: limit}))).Items || []; },
    async countAbove(index, key, val) {
      const f = index === 'g1' ? ['g1pk', 'g1sk'] : ['g2pk', 'g2sk'];
      const cnt = async (cond, vals) => { let n = 0, start; do { const r = await c.send(new QueryCommand({TableName: TABLE, IndexName: index + 'i', KeyConditionExpression: cond, ExpressionAttributeValues: vals, Select: 'COUNT', ExclusiveStartKey: start})); n += r.Count; start = r.LastEvaluatedKey; } while (start); return n; };
      return {above: await cnt(`${f[0]} = :k AND ${f[1]} > :v`, {':k': key, ':v': val}), total: await cnt(`${f[0]} = :k`, {':k': key})};
    }
  };
  return db;
}

/* ---------------- geometry ---------------- */
const proj = (lat, lng) => ({x: RE * lng * Math.PI / 180, y: RE * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))});
const unproj = (x, y) => ({lat: (2 * Math.atan(Math.exp(y / RE)) - Math.PI / 2) * 180 / Math.PI, lng: x / RE * 180 / Math.PI});
function hexAt(lat, lng) {
  const p = proj(lat, lng), q = (SQ3 / 3 * p.x - p.y / 3) / HR, r = (2 / 3 * p.y) / HR;
  let x = q, z = r, y = -x - z, rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
  const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
  return [rx, rz];
}
const hexCenter = (q, r) => unproj(HR * SQ3 * (q + r / 2), HR * 1.5 * r);
const tileOf = (q, r) => Math.floor(q / TILE) + '_' + Math.floor(r / TILE);
const parseHex = h => { const m = /^(-?\d{1,9}),(-?\d{1,9})$/.exec(h || ''); return m ? [+m[1], +m[2]] : null; };
const dist = (a, b) => { const R = 6371000, t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t; const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(s)); };
const tilesAround = (tile, rad) => { const [tx, ty] = tile.split('_').map(Number), out = []; for (let x = tx - rad; x <= tx + rad; x++) for (let y = ty - rad; y <= ty + rad; y++) out.push(x + '_' + y); return out; };
const NEIGH = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

/* ---------------- time ---------------- */
function weekId(t = Date.now()) { const d = new Date(t), day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0, 10); } // Monday (UTC)
const dayId = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

/* ---------------- names for computer players ---------------- */
const FIRST = {
  US: ['Jake', 'Emily', 'Tyler', 'Ashley', 'Marcus', 'Kayla', 'Ryan', 'Madison', 'DeShawn', 'Brooke', 'Chris', 'Megan', 'Jordan', 'Taylor', 'Logan', 'Hannah', 'Andre', 'Lauren', 'Kevin', 'Nicole'],
  IN: ['Rohan', 'Priya', 'Arjun', 'Ananya', 'Vikram', 'Sneha', 'Karthik', 'Divya', 'Aditya', 'Meera', 'Rahul', 'Kavya', 'Nikhil', 'Pooja', 'Siddharth', 'Lakshmi', 'Varun', 'Aishwarya'],
  MX: ['Diego', 'Sofia', 'Mateo', 'Valentina', 'Carlos', 'Lucia', 'Javier', 'Camila', 'Alejandro', 'Ximena'],
  CN: ['Wei', 'Li Na', 'Chen', 'Mei', 'Hao', 'Xin'], KR: ['Minjun', 'Jiwoo', 'Seo-yeon', 'Hyun'], PH: ['Paolo', 'Angel', 'Mark', 'Joy', 'Bea'],
  GB: ['Oliver', 'Amelia', 'Harry', 'Isla', 'George', 'Freya'], CA: ['Liam', 'Chloe', 'Noah', 'Ava'], NG: ['Chidi', 'Ada', 'Tunde', 'Ngozi'],
  JM: ['Andre', 'Shanice', 'Kemar'], BR: ['Lucas', 'Gabriela', 'Rafael', 'Beatriz'], PK: ['Ali', 'Ayesha', 'Hamza', 'Zara'], VN: ['Minh', 'Linh'],
  AE: ['Khalid', 'Fatima', 'Saeed', 'Mariam'], EG: ['Omar', 'Nour'], LK: ['Nuwan', 'Dilini'], BD: ['Rafi', 'Nusrat'], NP: ['Bibek', 'Sita'],
  SA: ['Faisal', 'Lama'], PL: ['Kuba', 'Zofia'], IE: ['Sean', 'Aoife'], FR: ['Hugo', 'Léa'], DE: ['Lukas', 'Mia', 'Jonas'], AU: ['Jack', 'Ruby', 'Lachlan']
};
const MIX = {US: ['US', 'US', 'US', 'US', 'US', 'US', 'IN', 'IN', 'MX', 'MX', 'CN', 'KR', 'PH', 'GB', 'CA', 'NG', 'JM', 'BR', 'PK', 'VN'], IN: ['IN'], MX: ['MX', 'MX', 'MX', 'MX', 'US'], AE: ['AE', 'IN', 'IN', 'IN', 'PK', 'PH', 'PH', 'EG', 'GB', 'LK', 'BD', 'NP', 'SA'], GB: ['GB', 'GB', 'GB', 'GB', 'IN', 'PK', 'PL', 'IE', 'NG', 'BD'], CA: ['CA', 'CA', 'CA', 'CA', 'IN', 'CN', 'PH', 'US', 'PK', 'FR']};
const pick = a => a[Math.floor(Math.random() * a.length)];
function botName(cc) {
  const f = pick(FIRST[cc] || ['Alex', 'Sam', 'Kai', 'Noor', 'Ravi', 'Mia', 'Leo', 'Yara']), r = Math.random();
  return r < .45 ? f + ' ' + 'ABCDEFGHJKLMNPRSTVW'[Math.floor(Math.random() * 19)] : r < .75 ? f + '_' + pick(['runs', 'rides', 'walks', 'fit', 'moves', 'steps']) : f + Math.floor(10 + Math.random() * 89);
}
const CREWS = ['orange', 'red', 'blue'];

/* ---------------- helpers ---------------- */
// CORS headers come from the Function URL settings; adding them here too makes browsers reject the reply
const json = (code, body) => ({statusCode: code, headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const okCC = cc => /^[A-Z]{2}$/.test(cc || '') ? cc : 'US';
const okCrew = c => CREWS.includes(c) ? c : 'orange';

async function auth(event) {
  const h = event.headers || {}, tok = (h.authorization || h.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!/^[a-f0-9]{48}$/.test(tok)) return null;
  const t = await db.get('TOK#' + tok, 'T'); if (!t) return null;
  return db.get('P#' + t.uid, 'PROFILE');
}
// keep the player's leaderboard rows (world, country, and their local tile) in step
async function savePlayer(p) {
  const wk = weekId();
  if (p.week !== wk) { p.week = wk; p.pts = 0; }
  p.g1pk = 'W#' + wk; p.g1sk = p.pts; p.g2pk = 'W#' + wk + '#' + p.cc; p.g2sk = p.pts;
  await db.put(p);
  if (p.tile) await db.put({pk: 'PT#' + p.tile, sk: 'P#' + p.id, id: p.id, n: p.name, cc: p.cc, c: p.crew, b: !!p.bot, pts: p.pts, week: p.week, pro: !!p.pro, av: p.av});
}
async function moveTile(p, tile) { if (p.tile && p.tile !== tile) await db.del('PT#' + p.tile, 'P#' + p.id); p.tile = tile; }

/* ---------------- computer players ---------------- */
async function playersNear(tile, rad) {
  const out = []; for (const t of tilesAround(tile, rad)) out.push(...await db.query('PT#' + t, 'P#')); return out;
}
// when someone signs up (or opens the app somewhere new) and few players are around, create computer players nearby
export async function seedBots(lat, lng, cc, want = 18) {
  const [q, r] = hexAt(lat, lng), tile = tileOf(q, r), near = await playersNear(tile, 1);
  const need = Math.max(0, want - near.length); if (!need) return 0;
  const mix = MIX[cc] || [cc, cc, cc, 'US', 'IN', 'GB'];
  for (let i = 0; i < need; i++) {
    const a = Math.random() * Math.PI * 2, d = 300 + Math.random() * 2700; // 0.3 to 3 km away
    const hlat = lat + d * Math.cos(a) / 111320, hlng = lng + d * Math.sin(a) / (111320 * Math.cos(lat * Math.PI / 180));
    const [bq, br] = hexAt(hlat, hlng), bcc = pick(mix), id = 'b' + crypto.randomBytes(6).toString('hex');
    const start = pick([6, 7, 7, 8, 17, 18, 18, 19]), skill = +(0.5 + Math.random() * 1.1).toFixed(2);
    const p = {pk: 'P#' + id, sk: 'PROFILE', id, bot: true, name: botName(bcc), cc: bcc, crew: pick(CREWS), lat: hlat, lng: hlng, home: [bq, br], pos: [bq, br], skill, hours: [start, start + 1 + Math.floor(Math.random() * 2)], tz: Math.round(lng / 15), pts: Math.floor(Math.random() * 120 * skill), week: weekId(), created: Date.now()};
    await moveTile(p, tileOf(bq, br)); await savePlayer(p);
    await db.put({pk: 'BOTS', sk: 'B#' + id, id});
    // give each a few zones around home so the map isn't empty
    let cq = bq, cr = br;
    for (let k = 0; k < 3 + Math.floor(Math.random() * 6); k++) { const [nq, nr] = pick(NEIGH); cq += nq; cr += nr; await takeZone(cq, cr, p, {quiet: true}); }
  }
  return need;
}
async function takeZone(q, r, p, opt = {}) {
  const tile = tileOf(q, r), sk = 'H#' + q + ',' + r, cur = await db.get('T#' + tile, sk);
  if (cur && cur.o === p.id) { cur.ts = Date.now(); await db.put(cur); return 'refresh'; }
  if (cur && !cur.b && p.bot && !opt.force) return 'owned'; // computer players never take a real player's zone directly: they attack it first
  if (cur && !cur.b && cur.o !== p.id) { await db.put({pk: 'LOST#' + cur.o, sk: sk.slice(2) + '#' + Date.now(), h: q + ',' + r, by: p.name, byBot: !!p.bot, c: p.crew, t: Date.now()}); }
  await db.put({pk: 'T#' + tile, sk, h: q + ',' + r, o: p.id, n: p.name, c: p.crew, b: !!p.bot, cc: p.cc, zs: p.zs, ts: Date.now(), lv: cur && cur.o === p.id ? cur.lv : 0});
  return cur ? 'stolen' : 'claimed';
}
// every 30 minutes: computer players who are "out" walk a short loop, claim zones, attack real players' old zones, and settle attacks
export async function tick(now = Date.now()) {
  const bots = await db.query('BOTS', 'B#'); let moved = 0, attacks = 0, settled = 0;
  for (const {id} of bots) {
    const p = await db.get('P#' + id, 'PROFILE'); if (!p) continue;
    const hr = ((new Date(now).getUTCHours() + p.tz) % 24 + 24) % 24;
    const active = hr >= p.hours[0] && hr < p.hours[1] && Math.random() < 0.8 || Math.random() < 0.06;
    if (!active) { if (p.week !== weekId(now)) await savePlayer(p); continue; }
    moved++;
    let [q, r] = Math.random() < .3 ? p.home : p.pos, gained = 0;
    const steps = Math.round((4 + Math.random() * 8) * p.skill);
    for (let s = 0; s < steps; s++) {
      const [dq, dr] = pick(NEIGH); q += dq; r += dr;
      if (Math.abs(q - p.home[0]) + Math.abs(r - p.home[1]) > 40) { q -= 2 * dq; r -= 2 * dr; } // stay around home (~2 km)
      const res = await takeZone(q, r, p);
      if (res === 'claimed' || res === 'stolen') gained += res === 'stolen' ? 25 : 10;
      if (res === 'owned') {
        // a real player's zone: attack only if it's old and unshielded, at most 2 attacks a day per player
        const z = await db.get('T#' + tileOf(q, r), 'H#' + q + ',' + r);
        if (z && !z.a && !z.lv && now - z.ts > 3 * DAY) {
          const k = 'ATK#' + z.o, today = dayId(now), cnt = (await db.get(k, today)) || {pk: k, sk: today, n: 0};
          if (cnt.n < 2) { cnt.n++; await db.put(cnt); z.a = {by: p.id, n: p.name, c: p.crew, end: now + 10 * 36e5}; await db.put(z); await db.put({pk: 'ATTACKS', sk: z.h, tile: tileOf(q, r)}); attacks++; }
        }
      }
    }
    p.pos = [q, r]; p.pts = (p.week === weekId(now) ? p.pts : 0) + Math.round(gained * p.skill);
    await moveTile(p, tileOf(q, r)); await savePlayer(p);
  }
  // settle attacks whose time ran out (the owner didn't walk through to defend)
  for (const ix of await db.query('ATTACKS')) {
    const z = await db.get('T#' + ix.tile, 'H#' + ix.sk);
    if (!z || !z.a) { await db.del('ATTACKS', ix.sk); continue; }
    if (now >= z.a.end) { const att = await db.get('P#' + z.a.by, 'PROFILE'); const [q, r] = z.h.split(',').map(Number); if (att) await takeZone(q, r, att, {force: true}); else { delete z.a; await db.put(z); } await db.del('ATTACKS', ix.sk); settled++; }
  }
  return {bots: bots.length, moved, attacks, settled};
}

// one-time: computer players in big cities worldwide, so country and world boards aren't empty on day one
const CITIES = [['US',40.71,-74.0],['US',34.05,-118.24],['US',41.88,-87.63],['US',29.76,-95.37],['US',33.45,-112.07],['US',37.77,-122.42],['US',47.61,-122.33],['US',25.76,-80.19],['US',42.36,-71.06],['US',40.35,-74.66],['US',39.95,-75.17],['US',32.78,-96.8],
  ['IN',19.08,72.88],['IN',28.61,77.21],['IN',12.97,77.59],['IN',13.08,80.27],['IN',17.39,78.49],['IN',22.57,88.36],['IN',18.52,73.86],['IN',23.02,72.57],['IN',9.93,76.27],
  ['GB',51.51,-0.13],['GB',53.48,-2.24],['CA',43.65,-79.38],['CA',49.28,-123.12],['AU',-33.87,151.21],['AU',-37.81,144.96],['AE',25.2,55.27],['AE',24.45,54.38],['SG',1.35,103.82],
  ['MX',19.43,-99.13],['MX',20.67,-103.35],['BR',-23.55,-46.63],['BR',-22.91,-43.17],['DE',52.52,13.4],['FR',48.86,2.35],['ES',40.42,-3.7],['IT',41.9,12.5],['NL',52.37,4.9],['IE',53.35,-6.26],
  ['JP',35.68,139.69],['KR',37.57,126.98],['PH',14.6,120.98],['NG',6.52,3.38],['KE',-1.29,36.82],['ZA',-26.2,28.05],['EG',30.04,31.24],['PK',24.86,67.0],['BD',23.81,90.41],['SA',24.71,46.68]];
export async function seedWorld(per = 21, budgetMs = 240000) {
  if (await db.get('META', 'seedWorld')) return {skipped: true};
  const t0 = Date.now(); let n = 0;
  for (const [cc, lat, lng] of CITIES) {
    const k = 'seed#' + cc + '#' + lat + ',' + lng; if (await db.get('META', k)) continue;
    if (Date.now() - t0 > budgetMs) return {created: n, more: true}; // run again to continue
    n += await seedBots(lat, lng, cc, per); await db.put({pk: 'META', sk: k, t: Date.now()});
  }
  await db.put({pk: 'META', sk: 'seedWorld', t: Date.now()}); return {created: n, done: true};
}

/* ---------------- Apple Maps: short-lived MapKit JS tokens and signed map snapshots ---------------- */
// Needs env: MAPKIT_KEY (the .p8 private key text), MAPKIT_KEY_ID, APPLE_TEAM_ID. The key never leaves the server.
const b64u = buf => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const mapkitReady = () => !!(process.env.MAPKIT_KEY && process.env.MAPKIT_KEY_ID && process.env.APPLE_TEAM_ID);
const pem = () => { const b = process.env.MAPKIT_KEY.replace(/\\n/g, '\n').replace(/-----(BEGIN|END)[A-Z ]*-----/g, '').replace(/[^A-Za-z0-9+/=]/g, ''); return '-----BEGIN PRIVATE KEY-----\n' + b.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n'; };
const es256 = data => crypto.sign('sha256', Buffer.from(data), {key: pem(), dsaEncoding: 'ieee-p1363'});
function mapkitToken() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({alg: 'ES256', kid: process.env.MAPKIT_KEY_ID, typ: 'JWT'})), body = b64u(JSON.stringify({iss: process.env.APPLE_TEAM_ID, iat: now, exp: now + 1800}));
  return head + '.' + body + '.' + b64u(es256(head + '.' + body));
}
function snapshotUrl(q) {
  const lat = +q.lat, lng = +q.lng, w = Math.min(640, Math.max(100, +q.w || 600)), h = Math.min(640, Math.max(100, +q.h || 600));
  const spanLat = Math.min(1, Math.max(0.001, +q.slat || 0.01)), spanLng = Math.min(1, Math.max(0.001, +q.slng || 0.01));
  const type = q.t === 'satellite' ? 'satellite' : 'standard';
  const path = `/api/v1/snapshot?center=${lat.toFixed(6)},${lng.toFixed(6)}&span=${spanLat.toFixed(5)},${spanLng.toFixed(5)}&size=${w}x${h}&scale=2&t=${type}&poi=0&teamId=${process.env.APPLE_TEAM_ID}&keyId=${process.env.MAPKIT_KEY_ID}`;
  return 'https://snapshot.apple-mapkit.com' + path + '&signature=' + b64u(es256(path));
}

/* ---------------- routes ---------------- */
async function register(b) {
  const lat = +b.lat, lng = +b.lng; if (!(Math.abs(lat) <= 85 && Math.abs(lng) <= 180)) return json(400, {error: 'location needed'});
  const id = 'u' + crypto.randomBytes(8).toString('hex'), tok = crypto.randomBytes(24).toString('hex'), [q, r] = hexAt(lat, lng);
  const p = {pk: 'P#' + id, sk: 'PROFILE', id, bot: false, name: clean(b.name, 24) || 'Walker', cc: okCC(b.cc), crew: okCrew(b.crew), lat, lng, pts: 0, week: weekId(), created: Date.now(), last: {lat, lng, t: Date.now()}};
  await moveTile(p, tileOf(q, r)); await savePlayer(p);
  await db.put({pk: 'TOK#' + tok, sk: 'T', uid: id});
  const seeded = await seedBots(lat, lng, p.cc);
  return json(200, {id, token: tok, seeded});
}
async function sync(p, b) {
  const lat = +b.lat, lng = +b.lng, now = Date.now(), out = {claimed: 0, rejected: 0, lost: [], attacks: []};
  if (Math.abs(lat) <= 85 && Math.abs(lng) <= 180) {
    // basic anti-cheat: no teleporting between syncs
    if (p.last && p.last.t) { const v = dist(p.last, {lat, lng}) / Math.max(1, (now - p.last.t) / 1000); if (v > 60 && dist(p.last, {lat, lng}) > 2000) out.flag = 'jump'; }
    const [q, r] = hexAt(lat, lng), tile = tileOf(q, r);
    if (p.tile !== tile) { await moveTile(p, tile); out.seeded = await seedBots(lat, lng, okCC(b.areaCC || p.cc), 12); }
    p.last = {lat, lng, t: now}; p.lat = lat; p.lng = lng;
    if (!out.flag) for (const c of (b.claims || []).slice(0, 80)) {
      const h = parseHex(c); if (!h) { out.rejected++; continue; }
      if (dist(hexCenter(...h), {lat, lng}) > 4000) { out.rejected++; continue; } // must be near where you are
      const res = await takeZone(h[0], h[1], p, {force: true}); if (res !== 'refresh') out.claimed++;
    }
    for (const d of (b.defend || []).slice(0, 20)) { const h = parseHex(d); if (!h) continue; const z = await db.get('T#' + tileOf(...h), 'H#' + d); if (z && z.o === p.id && z.a && dist(hexCenter(...h), {lat, lng}) < 400) { delete z.a; z.ts = now; await db.put(z); await db.del('ATTACKS', d); } }
  }
  if (Number.isFinite(+b.weekPts)) p.pts = Math.max(p.week === weekId() ? p.pts : 0, Math.min(+b.weekPts, (p.week === weekId() ? p.pts : 0) + 5000)); // points can only go up, and not absurdly fast
  if (b.name) p.name = clean(b.name, 24) || p.name; if (b.crew) p.crew = okCrew(b.crew); if (b.cc) p.cc = okCC(b.cc); p.pro = !!b.pro; if (b.av && /^[\w.]{5,60}$/.test(b.av)) p.av = b.av; if (b.zs && /^[a-z]{2,12}$/.test(b.zs)) p.zs = b.zs;
  await savePlayer(p);
  for (const l of await db.query('LOST#' + p.id)) { out.lost.push({h: l.h, by: l.by, bot: l.byBot, c: l.c, t: l.t}); await db.del(l.pk, l.sk); }
  if (p.tile) for (const t of tilesAround(p.tile, 2)) for (const z of await db.query('T#' + t, 'H#')) if (z.o === p.id && z.a) out.attacks.push({h: z.h, by: z.a.n, c: z.a.c, end: z.a.end});
  return json(200, out);
}
async function zones(qs) {
  const tiles = String(qs.tiles || '').split(',').filter(t => /^-?\d+_-?\d+$/.test(t)).slice(0, 30), out = [];
  for (const t of tiles) for (const z of await db.query('T#' + t, 'H#')) out.push({h: z.h, o: z.o, n: z.n, c: z.c, b: z.b, ts: z.ts, lv: z.lv || 0, zs: z.zs, a: z.a ? {n: z.a.n, c: z.a.c, end: z.a.end} : undefined});
  return json(200, {zones: out});
}
async function leaderboard(p, qs) {
  const scope = ['area', 'country', 'world'].includes(qs.scope) ? qs.scope : 'area', wk = weekId();
  const row = x => ({id: x.id, n: x.name || x.n, cc: x.cc, c: x.crew || x.c, p: x.week === wk ? (x.pts || 0) : 0, b: !!(x.bot || x.b), pro: !!x.pro, av: x.av});
  let rows, size, rank = 0;
  if (scope === 'area') {
    rows = (await playersNear(p.tile, 2)).map(row).sort((a, b) => b.p - a.p); size = rows.length; rank = rows.findIndex(r => r.id === p.id) + 1; rows = rows.slice(0, 50);
  } else {
    const cc = scope === 'country' ? okCC(qs.cc || p.cc) : null, idx = cc ? 'g2' : 'g1', key = cc ? 'W#' + wk + '#' + cc : 'W#' + wk;
    rows = (await db.top(idx, key, 50)).map(row);
    if (!cc || cc === p.cc) { const c = await db.countAbove(idx, key, p.week === wk ? p.pts : 0); rank = c.above + 1; size = c.total; } else size = (await db.countAbove(idx, key, -1)).total;
  }
  const bots = rows.filter(r => r.b).length;
  return json(200, {scope, rows, me: {id: p.id, rank, p: p.week === wk ? p.pts : 0}, size, bots});
}
async function report(p, b) {
  // only in person: the player's last check-in must be recent and near the spot; at most 10 a day
  const lat = +b.lat, lng = +b.lng;
  if (!(Math.abs(lat) <= 85 && Math.abs(lng) <= 180)) return json(400, {error: 'spot location needed'});
  if (!p.last || Date.now() - p.last.t > 15 * 60000 || dist(p.last, {lat, lng}) > 300) return json(403, {error: 'be at the spot to report it'});
  const day = new Date().toISOString().slice(0, 10); if (p.rpDay !== day) { p.rpDay = day; p.rpN = 0; }
  if (p.rpN >= 10) return json(429, {error: 'daily report limit reached'});
  p.rpN++; await db.put(p);
  const id = 'r' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  let photo = null;
  if (b.photo && BUCKET) {
    const m = /^data:image\/jpeg;base64,(.+)$/.exec(String(b.photo));
    if (m && m[1].length < 3_000_000) {
      const {S3Client, PutObjectCommand} = await import('@aws-sdk/client-s3');
      photo = 'reports/' + id + '.jpg';
      await new S3Client({}).send(new PutObjectCommand({Bucket: BUCKET, Key: photo, Body: Buffer.from(m[1], 'base64'), ContentType: 'image/jpeg'}));
    }
  }
  await db.put({pk: 'REPORT', sk: id, by: p.id, kind: clean(b.kind, 20), ref: clean(b.ref, 40), zone: clean(b.zone, 30), lat: +b.lat, lng: +b.lng, why: clean(b.why, 20), note: clean(b.note, 300), photo, status: 'pending', t: Date.now()});
  return json(200, {ok: true, id});
}
async function foodPhoto(b) {
  if (!process.env.ANTHROPIC_API_KEY) return json(503, {error: 'photo calories not set up yet'});
  if (!b.image || b.image.length > 2_000_000) return json(400, {error: 'image missing or too big'});
  const r = await fetch('https://api.anthropic.com/v1/messages', {method: 'POST', headers: {'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json'},
    body: JSON.stringify({model: process.env.MODEL || 'claude-sonnet-5-5', max_tokens: 600, messages: [{role: 'user', content: [{type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: b.image}}, {type: 'text', text: 'Estimate calories from this photo of food for a fitness app. List each food with a home-style serving and calories. Use the cuisine\u2019s usual dish names (e.g. masala dosa, dal tadka, chicken burrito). If it is not food, return an empty list. Answer JSON only: {"items":[{"name":"...","serving":"...","kcal":123}]}'}]}]})});
  const out = await r.json(), text = (out.content || []).map(c => c.text || '').join('');
  try { const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); const items = (j.items || []).slice(0, 8).map(i => ({name: clean(i.name, 60), serving: clean(i.serving, 40) || '1 serving', kcal: Math.round(+i.kcal || 0)})); return json(200, {items, total: items.reduce((a, i) => a + i.kcal, 0)}); }
  catch (e) { return json(502, {error: 'could not read the photo'}); }
}


// delete my account: profile, sign-in token, leaderboard rows, zones I own, notices; my reports stay (needed for map safety) but lose my ID
async function deleteAccount(p, event, b) {
  const tok = String((event.headers || {}).authorization || (event.headers || {}).Authorization || '').replace(/^Bearer\s+/i, '');
  let zones = 0;
  const own = new Set((Array.isArray(b.own) ? b.own : []).slice(0, 5000).map(String));
  if (p.tile) { const [tq, tr] = p.tile.split('_').map(Number); for (let dq = -2; dq <= 2; dq++) for (let dr = -2; dr <= 2; dr++) for (const z of await db.query('T#' + (tq + dq) + '_' + (tr + dr), 'H#')) if (z.o === p.id) own.add(z.h); }
  for (const h of own) { const hx = parseHex(h); if (!hx) continue; const z = await db.get('T#' + tileOf(...hx), 'H#' + h); if (z && z.o === p.id) { await db.del(z.pk, z.sk); await db.del('ATTACKS', h); zones++; } }
  for (const l of await db.query('LOST#' + p.id)) await db.del(l.pk, l.sk);
  for (const r of await db.query('REPORT')) if (r.by === p.id) { r.by = 'deleted'; await db.put(r); }
  if (p.tile) await db.del('PT#' + p.tile, 'P#' + p.id);
  if (tok) await db.del('TOK#' + tok, 'T');
  await db.del('P#' + p.id, 'PROFILE');
  return json(200, {ok: true, zones});
}
const PAGES = {'/privacy': "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>WalkWars privacy policy</title>\n<style>body{font:16px/1.6 -apple-system,system-ui,sans-serif;max-width:720px;margin:0 auto;padding:24px;color:#1b1b1f}h1{font-size:28px}h2{font-size:19px;margin-top:28px}small{color:#666}a{color:#e2561b}</style></head><body>\n<h1>WalkWars privacy policy</h1><small>Last updated 21 December 2026 \u00b7 WalkWars: Walking App &amp; Steps, by Clink Game Studio</small>\n<p>WalkWars turns your walks, runs and rides into a map game. This page explains what the app uses, why, and what you can do about it. Short version: no ads, no tracking across other apps, we never sell your data, and you can delete your account from the app at any time.</p>\n\n<h2>What you give us</h2>\n<ul>\n<li><b>Display name, crew colour, country flag and avatar look.</b> Shown to other players on leaderboards and on zones you own. Pick any name; it doesn't need to be your real one.</li>\n<li><b>No email, phone number or password.</b> The app makes an anonymous account ID for you automatically.</li>\n</ul>\n\n<h2>Location</h2>\n<ul>\n<li>The game needs your precise location to know which map zones you walk through. While you record a walk, the app reads your location, including in the background if you allow it, so a walk keeps counting when your phone is locked.</li>\n<li>Your full route stays on your phone. Our server receives only: the zones you claim, your rough area (to build \"your area\" leaderboards), and your position when the app checks in, which we use to stop cheating (for example impossible jumps).</li>\n<li>To show weather we send your location to Apple Weather (WeatherKit) or, as a backup, Open-Meteo. To draw the map we use Apple Maps; map requests go to Apple. Walking routes use OpenStreetMap services.</li>\n</ul>\n\n<h2>Health and fitness</h2>\n<ul>\n<li>If you allow it, the app reads steps, distance and workouts from Apple Health to score your activity. This data stays on your phone. We only send your weekly game points to the server, never your Health data.</li>\n<li>Health data is never used for advertising or sold, and never shared with anyone.</li>\n<li>Your food and water log stays on your phone. Food searches and barcode scans look up the item on Open Food Facts.</li>\n</ul>\n\n<h2>Spot reports and photos</h2>\n<ul>\n<li>If you report an unsafe or wrong map spot, we receive the spot's location, the reason, your note and an optional photo. Faces in the photo are blurred on your phone before it is sent. Photos are deleted automatically after 30 days.</li>\n<li>Please don't photograph people or private property. We're not responsible for photos you choose to take.</li>\n</ul>\n\n<h2>Purchases</h2>\n<p>Pro and skin packs are bought through Apple. We never see your payment details. Manage or cancel a subscription in your Apple ID settings.</p>\n\n<h2>Computer players</h2>\n<p>Until your area has enough real players, some leaderboard names and zones belong to computer players. They are marked with \ud83e\udd16.</p>\n\n<h2>Where data is kept</h2>\n<p>Game data is stored on Amazon Web Services in the United States (us-east-1), protected in transit with HTTPS.</p>\n\n<h2>Deleting your data</h2>\n<p>In the app go to <b>Settings \u2192 Delete my account</b>. This removes your profile, your zones and your leaderboard entry from our server, and all WalkWars data on your phone. Spot reports you sent stay on the map for safety but are no longer linked to you. Deleting the app alone removes the data on your phone only.</p>\n\n<h2>Children</h2>\n<p>WalkWars is not directed at children under 13, and we don't knowingly collect data from them.</p>\n\n<h2>Changes and contact</h2>\n<p>If this policy changes we'll update this page and the date above. Questions or requests: <a href=\"mailto:robomaze2@gmail.com\">robomaze2@gmail.com</a>.</p>\n</body></html>\n", '/support': "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>WalkWars support</title>\n<style>body{font:16px/1.6 -apple-system,system-ui,sans-serif;max-width:720px;margin:0 auto;padding:24px;color:#1b1b1f}h1{font-size:28px}h2{font-size:19px;margin-top:24px}a{color:#e2561b}</style></head><body>\n<h1>WalkWars support</h1>\n<p>Need help with WalkWars: Walking App &amp; Steps? Email <a href=\"mailto:robomaze2@gmail.com\">robomaze2@gmail.com</a> and we'll get back to you.</p>\n<h2>Common questions</h2>\n<p><b>My walk didn't claim zones.</b> Allow location \"While Using\" or \"Always\" in Settings \u2192 WalkWars, and keep recording until you pass through a zone.</p>\n<p><b>Steps don't show.</b> Allow Apple Health access in Settings \u2192 Health \u2192 Data Access \u2192 WalkWars.</p>\n<p><b>Who are the \ud83e\udd16 players?</b> Computer players that keep your area lively until more people join.</p>\n<p><b>Restore purchases.</b> Leaderboard \u2192 Customize \u2192 Packs \u2192 Restore. Pro: Settings \u2192 WalkWars Pro.</p>\n<p><b>Delete my account.</b> Settings \u2192 Delete my account.</p>\n<p><a href=\"privacy\">Privacy policy</a></p>\n</body></html>\n"};
export const handler = async (event) => {
  if (!db) await useDynamo();
  if (event && event.tick) return tick();
  if (event && event.seedWorld) return seedWorld();
  const method = event.requestContext?.http?.method || 'GET', path = event.rawPath || '/';
  if (method === 'OPTIONS') return json(204, {});
  let b = {};
  try { if (event.body) b = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body); } catch (e) { return json(400, {error: 'bad json'}); }
  const qs = event.queryStringParameters || {};
  try {
    if (PAGES[path]) return {statusCode: 200, headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600'}, body: PAGES[path]};
    if (path === '/v1/health') return json(200, {ok: true, week: weekId()});
    if (path === '/v1/register' && method === 'POST') return await register(b);
    const p = await auth(event); if (!p) return json(401, {error: 'sign in again'});
    if (path === '/v1/sync' && method === 'POST') return await sync(p, b);
    if (path === '/v1/account/delete' && method === 'POST') return await deleteAccount(p, event, b);
    if (path === '/v1/zones') return await zones(qs);
    if (path === '/v1/leaderboard') return await leaderboard(p, qs);
    if (path === '/v1/report' && method === 'POST') return await report(p, b);
    if (path === '/v1/food-photo' && method === 'POST') return await foodPhoto(b);
    if (path === '/v1/mapkit-token') return mapkitReady() ? json(200, {token: mapkitToken()}) : json(503, {error: 'apple maps not set up yet'});
    if (path === '/v1/snapshot') return mapkitReady() ? json(200, {url: snapshotUrl(qs)}) : json(503, {error: 'apple maps not set up yet'});
    return json(404, {error: 'not found'});
  } catch (e) { console.error(e); return json(500, {error: 'server error'}); }
};
export const _test = {hexAt, tileOf, weekId, takeZone, setDb: d => { db = d; }};
