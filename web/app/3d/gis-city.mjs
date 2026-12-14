#!/usr/bin/env node
// Fetches three public layers of the city's map portal (gis.karvina.cz) and writes them as small JSON files that the
// Karviná 3D page reads: where the waste containers really stand and how many of which kind, the parking places, and the
// street-light poles (heights included).
//
//   node app/3d/gis-city.mjs [--src <Karvina-3D folder>] [--out <dir>] [--refresh] [--force] [--dry]
//
// - Reads the 3D project's own data from --src (default ~/Downloads/Karvina-3D): the road graph (lamps are turned towards
//   the nearest road) and the parking places it already has (new places get the kind of the nearest one).
// - Writes --out (default <src>/data/city): containers.json, parking.json, lamps.json and SOURCES.md. The page loads them
//   next to its own data (js/citydata.js); a missing file simply means "as before".
// - Answers are cached in the system temp folder for 12 hours (--refresh to fetch again), so that repeated runs while
//   working do not hit the city's server. Each layer is fetched once per run, one after another.
// - A layer that cannot be fetched completely (timeout, bad JSON, far fewer features than expected) stops the run before
//   anything is written; a result much smaller than the file already there is refused unless --force.
//
// The data are published by Statutární město Karviná on its map portal. The terms of reuse are NOT settled (see
// SOURCES.md), so these files are kept apart from the OpenStreetMap-derived data of the 3D project.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cityGet } from './city-https.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const SRC = path.resolve(opt('--src', path.join(os.homedir(), 'Downloads', 'Karvina-3D')));
const OUT = path.resolve(opt('--out', path.join(SRC, 'data', 'city')));
const CACHE = path.join(os.tmpdir(), 'karvina-gis-cache');
const REFRESH = flag('--refresh'), FORCE = flag('--force'), DRY = flag('--dry');

const BASE = 'https://gis.karvina.cz/services/mapserver/common';
const WFS = 'service=WFS&version=1.1.0&request=GetFeature&srsName=EPSG:4326&outputformat=json';
const UA = 'karvina-3d-data-build/1.0';
const CACHE_HOURS = 12, TIMEOUT_MS = 150000;

// ---------------------------------------------------------------- the 3D project's frame (as in the Python pipeline and live.js)
const LAT0 = 49.85415, LON0 = 18.5414, KZ = 6378137 * Math.PI / 180, KX = KZ * Math.cos(LAT0 * Math.PI / 180);
const proj = (lon, lat) => [(lon - LON0) * KX, -(lat - LAT0) * KZ];          // metres east, metres south of the origin
const dm = (v) => Math.round(v * 10);
const hash01 = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- fetching
async function layer(name, query, minFeatures) {
  fs.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, name + '.json');
  let text, from = 'city', fetched = false;
  if (!REFRESH && fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < CACHE_HOURS * 3600e3) { text = fs.readFileSync(file, 'utf8'); from = 'cache'; }
  else {
    fetched = true;
    const t0 = Date.now();
    const res = await cityGet(`${BASE}/${query}`, { headers: { 'User-Agent': UA }, timeoutMs: TIMEOUT_MS, maxBytes: 60e6 }).catch((e) => { throw new Error(`${name}: ${e.message}`); });
    if (res.status !== 200) throw new Error(`${name}: the server answered ${res.status}`);
    text = res.text;
    from = `city, ${((Date.now() - t0) / 1000).toFixed(1)} s`;
  }
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`${name}: the answer is not complete JSON (${text.length} bytes)`); }
  if (json.type !== 'FeatureCollection' || !Array.isArray(json.features)) throw new Error(`${name}: not a FeatureCollection`);
  if (json.features.length < minFeatures) throw new Error(`${name}: only ${json.features.length} features, expected at least ${minFeatures}`);
  if (fetched) fs.writeFileSync(file, text);          // (only a complete, valid answer is cached)
  console.log(`  ${name}: ${json.features.length} features (${(text.length / 1e3).toFixed(0)} kB, ${from})`);
  return json.features;
}

// ---------------------------------------------------------------- geometry helpers (metres)
const polysOf = (g) => (g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [])
  .map((rings) => rings.map((r) => r.map(([lon, lat]) => proj(lon, lat))));      // [polygon][ring][point]
function inRing(x, z, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) c = !c;
  }
  return c;
}
const inPoly = (x, z, poly) => inRing(x, z, poly[0]) && !poly.slice(1).some((h) => inRing(x, z, h));
function distToRing(x, z, ring) {
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const ax = ring[i - 1][0], az = ring[i - 1][1], bx = ring[i][0] - ax, bz = ring[i][1] - az, l2 = bx * bx + bz * bz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2));
    best = Math.min(best, Math.hypot(x - ax - bx * t, z - az - bz * t));
  }
  return best;
}
// smallest rectangle round the outer ring: centre, unit vector u along the long side, v across, lengths L >= W
function obb(ring) {
  const pts = ring.slice(0, -1), cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const at = (a) => { const c = Math.cos(a), s = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of pts) { const u = (x - cx) * c + (z - cz) * s, v = -(x - cx) * s + (z - cz) * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    return { a, area: (u1 - u0) * (v1 - v0), u0, u1, v0, v1 }; };
  let best = at(0);
  for (let d = 0; d < 180; d++) { const r = at(d * Math.PI / 180); if (r.area < best.area) best = r; }
  for (let d = -10; d <= 10; d++) { const r = at(best.a + d * 0.1 * Math.PI / 180); if (r.area < best.area) best = r; }
  let { a, u0, u1, v0, v1 } = best;
  let L = u1 - u0, W = v1 - v0;
  if (W > L) { a += Math.PI / 2; [u0, u1, v0, v1] = [v0, v1, -u1, -u0]; [L, W] = [W, L]; }   // make u the long side
  const c = Math.cos(a), s = Math.sin(a), mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  return { cx: cx + c * mu - s * mv, cz: cz + s * mu + c * mv, ux: c, uz: s, vx: -s, vz: c, L, W };
}
// a grid of cells, for "what is near here"
class Grid {
  constructor(cell) { this.cell = cell; this.m = new Map(); }
  add(x, z, item) { const k = Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell); let l = this.m.get(k); if (!l) this.m.set(k, l = []); l.push(item); }
  near(x, z, r) { const out = [], c = this.cell;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const l = this.m.get(i + ',' + j); if (l) out.push(...l); }
    return out; }
}
// the 3D project's own road graph, to turn the lamps towards the road
function loadGraph(kind) {
  const G = JSON.parse(fs.readFileSync(path.join(SRC, 'data', 'graphs.json'), 'utf8'))[kind];
  const grid = new Grid(60);
  for (const e of G.edges) {
    const pts = []; let x = 0, z = 0;
    for (let i = 0; i < e[2].length; i += 2) { x += e[2][i]; z += e[2][i + 1]; pts.push([x / 10, z / 10]); }
    const w = (kind === 'drive' ? e[6] : e[5]) / 10, ed = { pts, w };
    const seen = new Set();
    for (const [px, pz] of pts) { const k = Math.floor(px / 60) + ',' + Math.floor(pz / 60); if (!seen.has(k)) { seen.add(k); grid.add(px, pz, ed); } }
  }
  const seenE = new Set();
  return { nearest(x, z, r) {
    let best = null; seenE.clear();
    for (const e of grid.near(x, z, r)) { if (seenE.has(e)) continue; seenE.add(e);
      for (let i = 1; i < e.pts.length; i++) {
        const [ax, az] = e.pts[i - 1], bx = e.pts[i][0] - ax, bz = e.pts[i][1] - az, l2 = bx * bx + bz * bz || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2)), px = ax + bx * t, pz = az + bz * t, d = Math.hypot(x - px, z - pz);
        if (d < r && (!best || d < best.d)) { const bl = Math.sqrt(l2); best = { d, px, pz, w: e.w, tx: bx / bl, tz: bz / bl }; }
      } }
    return best; } };
}

// the model's own building footprints, so that nothing from the register is put inside a building
function loadBuildings() {
  const B = JSON.parse(fs.readFileSync(path.join(SRC, 'data', 'buildings.json'), 'utf8')), grid = new Grid(100);
  for (const rs of B.rings) {
    const r = rs[0], ring = []; let x = 0, z = 0;
    for (let i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; ring.push([x / 10, z / 10]); }
    if (ring.length < 4) continue;
    const rec = { ring, x0: Math.min(...ring.map((q) => q[0])), x1: Math.max(...ring.map((q) => q[0])), z0: Math.min(...ring.map((q) => q[1])), z1: Math.max(...ring.map((q) => q[1])) };
    for (let cx = rec.x0; cx <= rec.x1 + 100; cx += 100) for (let cz = rec.z0; cz <= rec.z1 + 100; cz += 100) { const k = Math.floor(cx / 100) + ',' + Math.floor(cz / 100); if (!(grid.m.get(k) || []).includes(rec)) grid.add(cx, cz, rec); }
  }
  return { inside: (x, z) => grid.near(x, z, 0).some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && inRing(x, z, b.ring)) };
}

// ---------------------------------------------------------------- 1. waste containers
const FRACTIONS = ['komunal', 'plast', 'papir', 'sklo', 'bio', 'textil', 'kov', 'elektro', 'olej'];
const FRACTION_NAME = [['kom', 'komunal'], ['plast', 'plast'], ['plat', 'plast'], ['pap', 'papir'], ['sk', 'sklo'], ['bio', 'bio'], ['text', 'textil'], ['kov', 'kov'], ['elek', 'elektro'], ['olej', 'olej']];
const fractionOf = (word) => { const w = word.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); const f = FRACTION_NAME.find(([p]) => w.startsWith(p)); return f ? FRACTIONS.indexOf(f[1]) : -1; };
// the note says how many of which: "4x komunál; 1x plast; 1x sklo" or "Kom. odpad: 3, BIO: 0, plasty: 2, sklo: 1, ..." (and a few typos)
function parseCounts(note) {
  const n = new Array(FRACTIONS.length).fill(0), s = String(note || '');
  for (const m of s.matchAll(/(\d+)\s*(?:x|×|-|–)\s*([a-zA-ZěščřžýáíéúůďťňóĚŠČŘŽÝÁÍÉÚŮĎŤŇÓ]+)/g)) { const f = fractionOf(m[2]); if (f >= 0) n[f] += +m[1]; }
  for (const m of s.matchAll(/([a-zA-ZěščřžýáíéúůďťňóĚŠČŘŽÝÁÍÉÚŮĎŤŇÓ.]+(?: odpad)?)\s*:\s*(\d+)/g)) { const f = fractionOf(m[1]); if (f >= 0) n[f] += +m[2]; }
  return n;
}
// Containers stand in rows along the long side of the pad (1.3 m wide each, 1.45 m apart); a pad too small for them gets
// more rows or, past that, simply a little overhang.
function containers(features, drive, walk, bld) {
  const pads = [], names = [], counted = [], bins = [], stats = { pads: 0, points: 0, zero: 0, bins: 0, overhang: 0, inBuilding: 0, byFraction: new Array(FRACTIONS.length).fill(0) };
  for (const f of features) {
    if (f.properties.druh !== 'Kontejnerové stání') continue;
    let o;
    if (f.geometry.type === 'MultiPoint') {            // a few stands are only a point ("doplnění geometrie"): a row along the nearest road
      const ps = f.geometry.coordinates.map(([lon, lat]) => proj(lon, lat)), cx = ps.reduce((a, p) => a + p[0], 0) / ps.length, cz = ps.reduce((a, p) => a + p[1], 0) / ps.length;
      const road = drive.nearest(cx, cz, 30) || walk.nearest(cx, cz, 30), tx = road ? road.tx : 1, tz = road ? road.tz : 0;
      o = { cx, cz, ux: tx, uz: tz, vx: -tz, vz: tx, L: 6 * 1.45, W: 4 * 1.3 }; stats.points++;
    } else {
      const polys = polysOf(f.geometry); if (!polys.length) continue;
      o = obb(polys.reduce((a, b) => (b[0].length > a[0].length ? b : a))[0]);
    }
    const counts = parseCounts(f.properties.poznamka); stats.pads++;
    const total = counts.reduce((a, b) => a + b, 0); if (!total) { stats.zero++; continue; }
    const order = []; for (const fi of [1, 2, 3, 4, 5, 6, 7, 8, 0]) for (let k = 0; k < counts[fi]; k++) order.push(fi);    // komunál last
    const pitch = 1.45, rowD = 1.3;
    const perRowMax = Math.max(1, Math.floor((o.L - 0.1) / pitch)), rowsMax = Math.max(1, Math.floor((o.W + 0.2) / rowD));
    let rows = Math.min(Math.ceil(total / perRowMax), rowsMax), perRow = Math.ceil(total / rows);
    if (perRow > perRowMax) stats.overhang++;
    const yaw = Math.round(Math.atan2(-o.uz, o.ux) * 1000);     // the bin's long side (local x) lies along the pad's long side
    for (let k = 0; k < order.length; k++) {
      const r = Math.floor(k / perRow), c = k % perRow, inRow = Math.min(perRow, total - r * perRow);
      const du = (c - (inRow - 1) / 2) * pitch, dv = (r - (rows - 1) / 2) * rowD;
      const bx = o.cx + o.ux * du + o.vx * dv, bz = o.cz + o.uz * du + o.vz * dv;
      if (bld.inside(bx, bz)) { stats.inBuilding++; continue; }                                  // (a point stand beside a wall: this one is in it)
      bins.push(dm(bx), dm(bz), yaw, order[k]); stats.byFraction[order[k]]++;
    }
    pads.push(dm(o.cx), dm(o.cz), dm(Math.max(4, Math.hypot(o.L, o.W) / 2)), total); names.push(f.properties.nazev || ''); counted.push(...counts);
    stats.bins += total;
  }
  return { data: { fractions: FRACTIONS, pads, names, counts: counted, bins }, stats };
}

// ---------------------------------------------------------------- 2. parking places
// Each polygon is a strip or a lot of bays. Bays are laid along its long side, their pitch from the kind of parking
// ("kolmé" 2.55 m at right angles, "šikmé" ~3.2 m at 60 degrees, "podélné" ~6 m along the kerb; "neurčeno" by the strip's
// width), at most as many as the register says. A polygon that the 3D model already has bays in or beside (within 3 m)
// is left alone: those bays come from OpenStreetMap lots and are laid out along their aisles.
function rowOffsets(W, depth) {                       // centres of the rows of bays across a polygon W wide (0 = its middle)
  if (W < depth * 1.55) return [0];
  const aisle = 5.5, centres = []; let v = 0;         // rows come in back-to-back pairs with an aisle after each pair
  while (v + depth <= W + 0.6) { centres.push(v + depth / 2); v += depth; if (centres.length % 2 === 0) v += aisle; }
  const mid = (centres[0] + centres[centres.length - 1]) / 2;
  return centres.map((c) => c - mid);
}
function parking(features, existing, bld) {
  const have = new Grid(50), kinds = new Grid(80);
  for (let i = 0; i < existing.length; i += 4) { const x = existing[i] / 10, z = existing[i + 1] / 10; have.add(x, z, [x, z]); kinds.add(x, z, [x, z, Math.floor(existing[i + 3] / 1000)]); }
  const bays = [], stats = { polygons: features.length, covered: 0, added: 0, bays: 0, capacityAdded: 0, inBuilding: 0, byType: { kolme: 0, sikme: 0, podelne: 0 } };
  for (const f of features) {
    const p = f.properties, cap = /^\d+$/.test(String(p.pocet_mist)) ? +p.pocet_mist : 0;
    const parts = polysOf(f.geometry); if (!parts.length) continue;
    const area = parts.map((q) => Math.abs(q[0].reduce((s, pt, i, a) => s + (a[(i + 1) % a.length][0] - pt[0]) * (a[(i + 1) % a.length][1] + pt[1]), 0) / 2));
    const totalArea = area.reduce((a, b) => a + b, 0) || 1;
    // already in the 3D model?
    const covered = parts.some((q) => { const xs = q[0].map((v) => v[0]), zs = q[0].map((v) => v[1]); const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, r = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2 + 3;
      return have.near(cx, cz, r).some(([x, z]) => inPoly(x, z, q) || distToRing(x, z, q[0]) <= 3); });
    if (covered) { stats.covered++; continue; }
    let added = 0;
    parts.forEach((q, qi) => {
      const o = obb(q[0]); if (o.L < 2.2 || o.W < 2) return;
      const typ = (p.typ || '').trim();
      const kind = typ === 'podélné' ? 'podelne' : typ === 'šikmé' ? 'sikme' : typ === 'kolmé' ? 'kolme' : (o.W < 3.7 ? 'podelne' : 'kolme');
      const pitch = kind === 'podelne' ? 6.0 : kind === 'sikme' ? 3.2 : 2.55, depth = kind === 'podelne' ? 2.5 : 5.0;
      // direction of the cars: across the strip, along it, or at 60 degrees (the side of the slant is the polygon's own luck)
      let dx, dz;
      if (kind === 'kolme') { dx = o.vx; dz = o.vz; }
      else if (kind === 'podelne') { dx = o.ux; dz = o.uz; }
      else { const s = hash01(+p.ogc_fid || 1, 7) < 0.5 ? 1 : -1, a = s * Math.PI / 6, c = Math.cos(a), sn = Math.sin(a); dx = o.vx * c + o.ux * sn; dz = o.vz * c + o.uz * sn; }   // across, turned 30 degrees along
      const yaw = Math.round(Math.atan2(dx, dz) * 1000);
      const cand = [];
      const nU = Math.max(1, Math.floor(o.L / pitch + 0.15)), start = -((nU - 1) / 2) * pitch;
      for (const ov of rowOffsets(o.W, depth)) for (let i = 0; i < nU; i++) {
        const du = start + i * pitch, x = o.cx + o.ux * du + o.vx * ov, z = o.cz + o.uz * du + o.vz * ov;
        if (inPoly(x, z, q)) cand.push([x, z]);
      }
      const share = cap ? Math.max(1, Math.round(cap * area[qi] / totalArea)) : cand.length;
      let pick = cand;
      if (cand.length > share) pick = Array.from({ length: share }, (_, i) => cand[Math.floor((i + 0.5) * cand.length / share)]);
      pick = pick.filter(([x, z]) => { if (bld.inside(x, z)) { stats.inBuilding++; return false; } return true; });
      pick.forEach(([x, z], i) => {
        let kd = 0, bd = 80; for (const [kx, kz, k] of kinds.near(x, z, 80)) { const d = Math.hypot(kx - x, kz - z); if (d < bd) { bd = d; kd = k; } }
        bays.push(dm(x), dm(z), yaw, kd * 1000 + Math.floor(hash01((+p.ogc_fid || 0) + qi * 977, i) * 1000));
      });
      added += pick.length; stats.byType[kind] += pick.length;
    });
    if (added) { stats.added++; stats.capacityAdded += cap; stats.bays += added; }
  }
  return { data: { bays }, stats };
}

// ---------------------------------------------------------------- 3. street lights
// Poles only: wall brackets, lamps set in the ground or in ceilings, clocks and advertising boards are not poles.
const NOT_A_POLE = /Konzola na stěně|Uložení v zemi|Zapuštění|zapuštěno|Připevnění|Zastávkový|konstrukci mostu/i;
const NOT_A_LAMP = /^(HODINY|POUTAČ)$/i;
function lamps(features, drive, walk, bld) {
  const stats = { features: features.length, notPole: 0, kept: 0, moved: 0, toRoad: 0, toPath: 0, unturned: 0, historic: 0, merged: 0, inBuilding: 0 };
  const out = [], dedup = new Grid(1.2);
  for (const f of features) {
    const pr = f.properties, druh = String(pr.druh || ''), no = String(pr.cislo || '');
    if (!f.geometry || f.geometry.type !== 'Point' || NOT_A_POLE.test(druh) || NOT_A_LAMP.test(no) || pr.pocet_lamp === 0) { stats.notPole++; continue; }
    let [x, z] = proj(...f.geometry.coordinates);
    const heads = Math.max(1, Math.min(4, +pr.pocet_lamp || 1));
    const twin = dedup.near(x, z, 1.2).find((e) => Math.hypot(e.x - x, e.z - z) < 1.0);       // two records for one pole
    if (twin) { twin.heads = Math.min(4, twin.heads + heads); stats.merged++; continue; }
    const hm = +pr.vyska_stozaru; let h = Number.isFinite(hm) && hm > 0 ? Math.max(3.5, Math.min(14, hm)) : 7;
    if (/Zahradní/i.test(druh) && !(hm > 0)) h = 4.5;
    // towards the nearest road (the bracket reaches over it); a pole standing in the carriageway is moved to its edge
    let tgt = drive.nearest(x, z, 30); const onRoad = !!tgt; if (tgt) stats.toRoad++;
    if (!tgt) { tgt = walk.nearest(x, z, 30); if (tgt) stats.toPath++; }
    let a = 0;
    if (tgt && tgt.d > 0.05) {
      a = Math.atan2(tgt.px - x, tgt.pz - z);
      if (onRoad && tgt.w && tgt.d < tgt.w / 2) { const k = (tgt.w / 2 + 0.8) / tgt.d; x = tgt.px + (x - tgt.px) * k; z = tgt.pz + (z - tgt.pz) * k; stats.moved++; }
    } else stats.unturned++;
    const historic = /Historický/i.test(druh); if (historic) stats.historic++;
    if (bld.inside(x, z)) stats.inBuilding++;
    const rec = { x, z, a, h, heads, historic }; out.push(rec); dedup.add(x, z, rec);
  }
  stats.kept = out.length;
  const flat = []; for (const r of out) flat.push(dm(r.x), dm(r.z), Math.round(r.a * 100), Math.round(r.h * 10), r.heads + (r.historic ? 8 : 0));
  return { data: { lamps: flat }, stats, records: out };
}

// ---------------------------------------------------------------- 4. traffic signs
// The road passport's signs (pk-dzs-z-i) stand on posts (pk-dzs-s-i), up to five to a post; the lowest has poradi 0, so the order
// goes upwards. A sign has no place of its own in the register (its point lies beside the post: a map symbol), so signs take the
// post's. How a post faces: its rotace is the bearing of the plates' normal counter-clockwise from north (checked against the
// roads: for the priority and prohibition signs it runs along the road, which is how they face the traffic); 0 means "not set" (a third
// of the posts), then along the nearest road. The side is chosen so that the post stands on the right of the traffic the plates face
// (right-hand traffic); a plate across the road faces the road.
// Which posts get a pole of their own: those on a lamp pole (a city pole within 1.5 m) and those on a building wall get none.
const NO_SIGN_GROUP = /^Dopravní zařízení$/;                       // mirrors, delineators: equipment, not signs
function signs(signFeatures, postFeatures, drive, walk, poles, bld) {
  const stats = { signs: 0, posts: 0, skipped: 0, postsWithoutSigns: 0, ownPole: 0, onLamp: 0, onWall: 0, facing: 0, across: 0, notSet: 0, noRoad: 0, rotaceSetOnRight: 0, rotaceSetOnLeft: 0, inBuilding: 0, onCarriageway: 0 };
  const byPost = new Map();
  for (const f of signFeatures) {
    const p = f.properties;
    if (p.platnost === 'schází' || NO_SIGN_GROUP.test(p.skupina || '') || !p.oznaceni) { stats.skipped++; continue; }
    let l = byPost.get(p.sloupky_znacky_ogc_fid); if (!l) byPost.set(p.sloupky_znacky_ogc_fid, l = []); l.push(p);
  }
  const lampAt = new Grid(5); for (const r of poles) lampAt.add(r.x, r.z, r);
  const codeCount = new Map(); for (const l of byPost.values()) for (const p of l) codeCount.set(p.oznaceni, (codeCount.get(p.oznaceni) || 0) + 1);
  const codes = [...codeCount.keys()].sort((a, b) => codeCount.get(b) - codeCount.get(a) || a.localeCompare(b)), codeIx = new Map(codes.map((c, i) => [c, i]));
  const outPosts = [], outSigns = [], texts = [], textIx = new Map();
  // the wording of an additional plate (E), a direction board (IS) or a zone sign (IZ): the register's "dodatkovy_text", tidied
  const textOf = (p) => { if (!/^(E|IS|IZ|B20)/.test(p.oznaceni) || !p.dodatkovy_text) return -1; const t = String(p.dodatkovy_text).replace(/\s+/g, ' ').trim().slice(0, 60); if (!t) return -1; let i = textIx.get(t); if (i === undefined) { i = texts.length; texts.push(t); textIx.set(t, i); } return i; };
  for (const f of postFeatures) {
    const pr = f.properties, list = byPost.get(pr.ogc_fid);
    if (!f.geometry || f.geometry.type !== 'Point') continue;
    if (!list) { stats.postsWithoutSigns++; continue; }
    const [x, z] = proj(...f.geometry.coordinates), rot = Number(pr.rotace) || 0, road = drive.nearest(x, z, 30) || walk.nearest(x, z, 30);
    let nx, nz;
    // rotace is a bearing counter-clockwise from north, and it is the DIRECTION OF TRAVEL the plates speak to (the plates face the
    // other way): measured on the 1,415 posts with a set rotace that run along a road, 88 % of them then stand on the right of the
    // traffic, as they do in right-hand traffic (the 12 % are kept as the city has them). Not set: the plates face the traffic along
    // the nearest road, the post on its right; across the road they face the road.
    const ox0 = road ? x - road.px : 0, oz0 = road ? z - road.pz : 0;
    if (rot !== 0) { const b = -rot * Math.PI / 180; nx = -Math.sin(b); nz = Math.cos(b); }          // the opposite of the travel bearing
    else { stats.notSet++; if (road) { nx = road.tx; nz = road.tz; } else { nx = 0; nz = -1; } }
    if (road) {
      const alongRoad = Math.abs(nx * road.tx + nz * road.tz) > 0.7, rightOfTraffic = ox0 * nz - oz0 * nx >= 0;
      if (alongRoad) { stats.facing++; if (rot !== 0) stats[rightOfTraffic ? 'rotaceSetOnRight' : 'rotaceSetOnLeft']++; else if (!rightOfTraffic) { nx = -nx; nz = -nz; } }
      else { stats.across++; if (rot === 0 && nx * (road.px - x) + nz * (road.pz - z) < 0) { nx = -nx; nz = -nz; } }
    } else stats.noRoad++;
    // 0 a pole of its own, 1 on a lamp pole (the plates are put on that pole, not at the register's point beside it)
    let mount = 0, px = x, pz = z;
    const lamp = lampAt.near(x, z, 1.5).filter((r) => Math.hypot(r.x - x, r.z - z) < 1.5).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    if (/stavba|budova/i.test(pr.nosic || '')) stats.onWall++;                                                                        // (on a wall: a pole is drawn all the same, a plate must not hang in the air)
    else if (lamp) { mount = 1; px = lamp.x; pz = lamp.z; stats.onLamp++; }
    else stats.ownPole++;
    if (bld.inside(px, pz)) stats.inBuilding++;
    { const d = drive.nearest(px, pz, 12); if (d && d.d < d.w / 2 - 0.3) stats.onCarriageway++; }
    const pi = outPosts.length / 4;
    outPosts.push(dm(px), dm(pz), Math.round(Math.atan2(nx, nz) * 1000), mount);
    list.sort((a, b) => (a.poradi - b.poradi) || (a.ogc_fid - b.ogc_fid));
    list.forEach((p, rank) => { outSigns.push(pi, codeIx.get(p.oznaceni), rank, textOf(p)); stats.signs++; });
    stats.posts++;
  }
  stats.texts = texts.length;
  return { data: { codes, texts, posts: outPosts, signs: outSigns }, stats };
}

// ---------------------------------------------------------------- write
function write(name, data, extra) {
  const file = path.join(OUT, name), body = { source: 'Statutární město Karviná, mapový portál gis.karvina.cz', fetched: new Date().toISOString().slice(0, 10), ...extra, ...data };
  const text = JSON.stringify(body);
  if (DRY) { console.log(`  [dry] ${name}: ${(text.length / 1e3).toFixed(0)} kB`); return; }
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(file, text); console.log(`  wrote ${name}: ${(text.length / 1e3).toFixed(0)} kB`);
}
function guard(name, length, key) {                 // refuse a result far smaller than what is already there (lengths of the flat arrays)
  const file = path.join(OUT, name); if (FORCE || !fs.existsSync(file)) return;
  try { const old = JSON.parse(fs.readFileSync(file, 'utf8'))[key].length; if (length < old * 0.7) throw new Error(`${name}: ${length} numbers against ${old} in the file now there (use --force if that is right)`); }
  catch (e) { if (/--force/.test(e.message)) throw e; }
}

async function main() {
  for (const f of ['graphs.json', 'furniture.json']) if (!fs.existsSync(path.join(SRC, 'data', f))) { console.error(`No ${f} in ${path.join(SRC, 'data')}. Give the 3D project folder with --src.`); process.exit(1); }
  console.log(`Fetching the city's layers (cache: ${CACHE})`);
  const cont = await layer('containers', `pakom-pg/pakom-pg-objekty-s/gservice?${WFS}`, 200);
  const park = await layer('parking', `pakom-pg/pakom-pg-park-s/gservice?${WFS}`, 700);
  const poles = await layer('lamps', `paosv/gservice?${WFS}&typeName=osv-sto-i&propertyName=cislo,druh,vyska_stozaru,pocet_lamp,msGeometry`, 5000);
  const signF = await layer('signs', `pakom/gservice?${WFS}&typeName=pk-dzs-z-i`, 3000);
  const postF = await layer('sign-posts', `pakom/gservice?${WFS}&typeName=pk-dzs-s-i`, 2000);
  const furn = JSON.parse(fs.readFileSync(path.join(SRC, 'data', 'furniture.json'), 'utf8'));

  const drive = loadGraph('drive'), walk = loadGraph('walk');
  const bld = loadBuildings();
  const C = containers(cont, drive, walk, bld), P = parking(park, furn.parked, bld), L = lamps(poles, drive, walk, bld), S = signs(signF, postF, drive, walk, L.records, bld);
  console.log('\nContainers :', JSON.stringify({ ...C.stats, bins: C.stats.bins }));
  console.log('Parking    :', JSON.stringify(P.stats));
  console.log('Lamps      :', JSON.stringify(L.stats));
  console.log('Signs      :', JSON.stringify(S.stats), '| codes', S.data.codes.length);
  guard('containers.json', C.data.bins.length, 'bins'); guard('parking.json', P.data.bays.length, 'bays'); guard('lamps.json', L.data.lamps.length, 'lamps'); guard('signs.json', S.data.signs.length, 'signs');
  console.log('\nWriting ' + OUT);
  write('containers.json', C.data, { layer: 'pakom-pg-objekty-s (Kontejnerová stání)', stride: 'pads: x dm, z dm, radius dm, containers; counts: per pad, one number per fraction; bins: x dm, z dm, yaw mrad, fraction' });
  write('parking.json', P.data, { layer: 'pakom-pg-park-s (parkoviště)', note: 'only places in polygons that the 3D model had no bays in or within 3 m of' });
  write('signs.json', S.data, { layer: 'pakom pk-dzs-z-i (dopravní značky) + pk-dzs-s-i (sloupky)', stride: 'posts: x dm, z dm, yaw mrad of the plates\' front, mount (0 own pole, 1 on a lamp pole, 2 on a wall); signs: post index, code index, rank on the post from the bottom, text index (-1 none); texts: the wording of additional plates, direction boards and zone signs' });
  write('lamps.json', L.data, { layer: 'paosv osv-sto-i (stožáry veřejného osvětlení)', stride: 'x dm, z dm, yaw rad*100, height dm, lamp heads (+8 historic)' });
  if (!DRY) fs.writeFileSync(path.join(OUT, 'SOURCES.md'), `# City data (gis.karvina.cz)

Files here come from the public map portal of Statutární město Karviná (https://gis.karvina.cz), read by \`web/app/3d/gis-city.mjs\`
on ${new Date().toISOString().slice(0, 10)}:

| File | Layer | Used for |
| --- | --- | --- |
| containers.json | pakom-pg-objekty-s ("Kontejnerová stání") | where the waste containers stand and how many of which kind |
| parking.json | pakom-pg-park-s ("Parkoviště") | parking places the model did not have |
| lamps.json | paosv osv-sto-i (public lighting poles) | where the street lamps stand, how tall they are |
| signs.json | pakom pk-dzs-z-i (traffic signs) and pk-dzs-s-i (their posts) | every sign on its post, which way it faces, its wording |

**Source and attribution.** Data: mapový portál Statutárního města Karviná (https://gis.karvina.cz). The portal states no licence for
these layers; permission to reuse them can be requested from the city (the portal has a "Žádost o výdej dat" form). They are kept apart
from the OpenStreetMap-derived data of the project (ODbL), whose attribution rules differ.
`);
}
main().catch((e) => { console.error('\nFAILED: ' + e.message); process.exit(1); });
