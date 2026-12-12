// Windows, doors, entrance steps and canopies as real geometry near the camera.
// Far away the building shader paints the windows (city.js). Within uW3R metres of the camera it cuts the openings out of
// the wall instead (discard), and this module puts the window behind each hole: the reveal, the frame with its glazing
// bars, the glass, the sill outside; doors sit deeper, with a landing, steps and a canopy in front. The openings are laid
// out by the very rules the shader uses (the same hashes, ported to 32-bit floats), so every hole gets its window.
// Walls are read straight off the building geometry: any wall triangle the shader may cut (a measured wall: aLev.x < 0)
// gives a wall record, so there is never a hole without a window behind it. Work is done in 40-m cells around the camera,
// a few per frame; uW3R only grows as far as every cell inside it is built.
import * as THREE from 'three';
import { ORDER, patch } from './city.js';
import { noTerrain } from './terrain.js';
import { PANELS, panelOf, layout, sections } from './panels.js';

const F = Math.fround, fr = (x) => F(x - Math.floor(x));
// the shader's hashes (Dave Hoskins), step by step in single precision
function hash12(x, y) {
  let a = fr(F(x * F(0.1031))), b = fr(F(y * F(0.1031))), c = a;
  const d = F(F(F(a * F(b + F(33.33))) + F(b * F(c + F(33.33)))) + F(c * F(a + F(33.33))));
  a = F(a + d); b = F(b + d); c = F(c + d);
  return fr(F(F(a + b) * c));
}
function hash13(x, y, z) {
  let a = fr(F(x * F(0.1031))), b = fr(F(y * F(0.1031))), c = fr(F(z * F(0.1031)));
  const d = F(F(F(a * F(c + F(31.32))) + F(b * F(b + F(31.32)))) + F(c * F(a + F(31.32))));
  a = F(a + d); b = F(b + d); c = F(c + d);
  return fr(F(F(a + b) * c));
}
const CW = (k) => (k < 0.5 ? 2.7 : k < 1.5 ? 2.9 : k < 2.5 ? 3.4 : k < 3.5 ? 6.5 : k < 5.5 ? 3.3 : 4.2);
const LVH = (k) => (k < 0.5 ? 2.95 : k < 1.5 ? 2.8 : k < 2.5 ? 3.7 : k < 3.5 ? 6.0 : k < 5.5 ? 3.8 : 5.0);
export const W3_KINDS = [0, 1, 2, 5, 6];            // the kinds whose windows are cut (city.js discards the same)
const PB = [[0.859, 0.752, 0.580], [0.843, 0.680, 0.494], [0.797, 0.767, 0.730], [0.774, 0.652, 0.465], [0.836, 0.797, 0.573], [0.745, 0.812, 0.723], [0.828, 0.680, 0.632], [0.782, 0.782, 0.767], [0.883, 0.797, 0.560], [0.767, 0.797, 0.828]];
const FRAME = (h7) => (h7 < 0.55 ? [0.84, 0.84, 0.82] : h7 < 0.75 ? [0.24, 0.15, 0.09] : h7 < 0.9 ? [0.13, 0.14, 0.16] : [0.16, 0.26, 0.2]);
const CELL = 40;

// ---------------------------------------------------------------- the walls, read off the geometry
function collectWalls(group) {
  const recs = new Map(), list = [];        // recs: walls by building (seed and kind)
  group.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  group.traverse((m) => {
    if (!m.isMesh || !m.geometry || !m.geometry.attributes.aLev || !m.geometry.attributes.aWin) return;
    const g = m.geometry, P = g.attributes.position.array, Wn = g.attributes.aWin.array, L = g.attributes.aLev.array, N = g.attributes.normal && g.attributes.normal.array;
    const C = g.attributes.color, Ca = C && C.array, cs = C && Ca instanceof Uint8Array ? 1 / 255 : 1, S = g.attributes.aSide && g.attributes.aSide.array;
    const I = g.index ? g.index.array : null, nt = I ? I.length : P.length / 3, ident = m.matrixWorld.equals(new THREE.Matrix4());
    const pos = (i) => { if (ident) return [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; p.set(P[3 * i], P[3 * i + 1], P[3 * i + 2]).applyMatrix4(m.matrixWorld); return [p.x, p.y, p.z]; };
    for (let t = 0; t < nt; t += 3) {
      const v = I ? [I[t], I[t + 1], I[t + 2]] : [t, t + 1, t + 2];
      if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
      const a = v[0], kind = Math.round(Wn[4 * a + 3]);
      if (!(L[2 * a] < 0) || W3_KINDS.indexOf(kind) < 0 || Math.abs(Wn[4 * a + 3] - kind) > 0.01) continue;
      const Q = v.map(pos);
      // the two corners furthest apart along the ground: the direction of the wall
      let bi = 0, bj = 1, bd = -1;
      for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) { const d = Math.hypot(Q[j][0] - Q[i][0], Q[j][2] - Q[i][2]); if (d > bd) { bd = d; bi = i; bj = j; } }
      if (bd < 0.05) continue;
      const du = Wn[4 * v[bj]] - Wn[4 * v[bi]]; if (Math.abs(Math.abs(du) - bd) > 0.03 * bd + 0.02) continue;     // win.x must run at a metre a metre
      const sg = du >= 0 ? 1 : -1, ex = (Q[bj][0] - Q[bi][0]) / bd * sg, ez = (Q[bj][2] - Q[bi][2]) / bd * sg;
      let nx = ez, nz = -ex;
      if (N) { const ax = N[3 * a] + N[3 * v[1]] + N[3 * v[2]], az = N[3 * a + 2] + N[3 * v[1] + 2] + N[3 * v[2] + 2], ay = N[3 * a + 1] + N[3 * v[1] + 1] + N[3 * v[2] + 1]; if (Math.abs(ay) > 0.6 * Math.hypot(ax, ay, az)) continue; if (ax * nx + az * nz < 0) { nx = -nx; nz = -nz; } }
      const ox = Q[bi][0] - ex * Wn[4 * v[bi]], oz = Q[bi][2] - ez * Wn[4 * v[bi]], base = Q[0][1] - Wn[4 * a + 1], sz = Wn[4 * a + 2];
      // the same wall from another triangle? (positions and win.x are both rounded: the origins differ by some centimetres)
      const sk = sz + ',' + kind; let bucket = recs.get(sk); if (!bucket) recs.set(sk, bucket = []);
      let w = null;
      for (const r of bucket) {
        if (r.ex0 * ex + r.ez0 * ez < (bd > 3 ? 0.999 : 0.99) || r.nx * nx + r.nz * nz < 0.9 || Math.abs(r.base - base) > 0.3) continue;
        let ok = true;      // every corner on the wall's line, at its own win.x along it
        for (let e = 0; e < 3 && ok; e++) { const dx = Q[e][0] - r.ox0, dz = Q[e][2] - r.oz0; ok = Math.abs(dx * r.nx + dz * r.nz) < 0.2 && Math.abs(dx * r.ex0 + dz * r.ez0 - Wn[4 * v[e]]) < 0.35; }
        if (ok) { w = r; break; }
      }
      if (w && bd > w.bd0) { w.bd0 = bd; w.ox0 = ox; w.oz0 = oz; w.ex0 = ex; w.ez0 = ez; }        // the longest edge seen gives the line to match against
      if (!w) {
        const len = -L[2 * a];
        w = { ox0: ox, oz0: oz, ex0: ex, ez0: ez, bd0: bd, ox, oz, ex, ez, nx, nz, lh: nx * -ez + nz * ex < 0, len, eave: L[2 * a + 1], base, sz, kind, col: Ca ? [Ca[3 * a] * cs, Ca[3 * a + 1] * cs, Ca[3 * a + 2] * cs] : [0.8, 0.8, 0.8],
          role: S ? Math.floor(S[2 * a] + 0.5) : 0, rsv: S ? S[2 * a + 1] : 0, cov: new Float32Array(Math.ceil(len / 0.5) + 1 << 1).fill(NaN), fit: [0, 0, 0, 0, 0, 0, 0] };
        bucket.push(w); list.push(w);
      }
      // a straight-line fit of position against win.x over all the wall's corners: x = ax u + bx, z = az u + bz
      for (let e = 0; e < 3; e++) { const u = Wn[4 * v[e]], F7 = w.fit; F7[0]++; F7[1] += u; F7[2] += u * u; F7[3] += Q[e][0]; F7[4] += Q[e][2]; F7[5] += u * Q[e][0]; F7[6] += u * Q[e][2]; }
      // which parts of the wall the triangle covers: per half-metre strip, from what height to what height
      const U = v.map((i) => Wn[4 * i]), Y = v.map((i) => Wn[4 * i + 1]);
      const u0 = Math.min(...U), u1 = Math.max(...U), cov = w.cov, nb = cov.length >> 1;
      for (let k = Math.max(0, Math.floor(u0 / 0.5)); k <= Math.min(nb - 1, Math.floor(u1 / 0.5)); k++) {
        const uc = Math.min(Math.max((k + 0.5) * 0.5, u0 + 1e-4), u1 - 1e-4); let lo = 1e9, hi = -1e9;
        for (let e = 0; e < 3; e++) { const i = e, j = (e + 1) % 3; if ((U[i] - uc) * (U[j] - uc) > 0 || U[i] === U[j]) continue; const y = Y[i] + (Y[j] - Y[i]) * (uc - U[i]) / (U[j] - U[i]); lo = Math.min(lo, y); hi = Math.max(hi, y); }
        if (hi < lo) continue;
        cov[2 * k] = isNaN(cov[2 * k]) ? lo : Math.min(cov[2 * k], lo); cov[2 * k + 1] = isNaN(cov[2 * k + 1]) ? hi : Math.max(cov[2 * k + 1], hi);
      }
    }
  });
  for (const w of list) {
    const [n, su, suu, sx, sz2, sux, suz] = w.fit, d = n * suu - su * su;
    if (n >= 3 && d > 1e-6 * n * n) {
      const ax = (n * sux - su * sx) / d, az = (n * suz - su * sz2) / d, k = Math.hypot(ax, az);
      if (Math.abs(k - 1) < 0.05 && (ax * w.ex0 + az * w.ez0) / k > 0.995) { w.ex = ax / k; w.ez = az / k; w.ka = k; w.ox = (sx - ax * su) / n; w.oz = (sz2 - az * su) / n; }
    }
    // the normal square to the fitted line, on the side it was
    const nx = w.ez, nz = -w.ex, sg = nx * w.nx + nz * w.nz < 0 ? -1 : 1; w.nx = nx * sg; w.nz = nz * sg; w.lh = w.nx * -w.ez + w.nz * w.ex < 0;
    w.fit = null;
  }
  return list;
}
// The opening fitted to the wall that is there. Its middle must be wall from below it; it is cut off where the wall ends
// lower (a sloping roof edge). A strip at its side may be missing: a wall is sometimes made of two buildings' triangles,
// each with its own windows, and the shader cuts whatever part of a window falls on its own triangles - the rest of the
// window then simply sits behind the neighbour's wall. false: no wall there.
function fitToWall(w, o) {
  const c = w.cov, nb = c.length >> 1, km = Math.floor((o.u0 + o.u1) / 2 / 0.5); let top = 1e9, n = 0;
  if (km < 0 || km >= nb || isNaN(c[2 * km])) return false;
  let bot = -1e9;
  for (let k = Math.max(0, Math.floor((o.u0 - 0.04) / 0.5)); k <= Math.min(nb - 1, Math.floor((o.u1 + 0.04) / 0.5)); k++) {
    if (isNaN(c[2 * k])) continue;
    top = Math.min(top, c[2 * k + 1]); bot = Math.max(bot, c[2 * k]); n++;
  }
  if (!n || top < o.y0 + 0.03 || bot > o.y1 - 0.03) return false;
  if (top < o.y1 + 0.02) o.y1 = top - 0.02;
  if (bot > o.y0 - 0.02) o.y0 = bot + 0.02;          // (a wall that starts above the ground: a door is cut off below too)
  return true;
}

// ---------------------------------------------------------------- the openings of one wall, by the shader's rules
function styleOf(w) {
  const sz = F(Math.floor(w.sz * 65280 + 0.5) / 65280), sd = F(sz * 255), kind = w.kind;
  const h = [0, 1.7, 5.3, 9.1, 13.9, 21.3, 33.7, 47.1, 59.9].map((k) => (k ? hash12(sd, k) : 0));
  const st = { sz, sd, kind, h, bs: fr(F(sz * F(7.31))), resid: kind < 1.5 || kind > 4.5, oldSt: (kind === 0 && h[1] < 0.34) || (kind > 4.5 && h[1] < 0.62) };
  const lvhN = LVH(kind), eave = w.eave;
  st.floors = Math.max(1, Math.floor(Math.max(eave, 2.6) / lvhN + 0.35)); st.lvh = Math.max(eave, 2.6) / st.floors;
  const cwN = CW(kind) * (0.85 + 0.35 * fr(F(sz * F(13.1)))); st.n = Math.max(1, Math.floor(w.len / cwN + 0.5)); st.cw = w.len / st.n;
  // the photographed (now drawn) panel façade of a block of flats
  const rs = w.rsv > 0 ? Math.floor(w.rsv * 4096 + 0.5) / 4096 : sz;
  st.rs = rs; st.photo = PANELS.n > 0 && PANELS.ready && kind === 1 && eave > 10.5 && w.role < 4.5 && fr(F(rs * F(71.9))) < 0.66;
  st.pI = Math.min(Math.floor(fr(F(rs * F(43.7))) * PANELS.n), Math.max(PANELS.n - 1, 0));
  // the colour of the wall (as the shader starts it; the bands and textures it adds are left out)
  let c = w.col.map((v, i) => v * (0.94 + 0.12 * h[2 + i]) * (0.93 + 0.14 * h[5]));
  if (st.photo) { const t = PANELS.tiles[st.pI]; if (!t.lin) { const k = new THREE.Color(t.wall); t.lin = [k.r, k.g, k.b]; } c = t.lin.map((v) => v * (0.95 + 0.1 * fr(F(rs * F(3.3))))); }
  else if (kind === 1 && eave > 10.5 && fr(F(sz * F(61.3))) < 0.86) { const s = PB[Math.min(9, Math.floor(fr(F(sz * F(91.7))) * 10))]; c = s.map((v) => v * (0.9 + 0.16 * fr(F(sz * F(3.3))))); }
  st.wall = c;
  return st;
}
function openingsOf(w, st, out) {
  const { kind, sz, sd, h, cw, lvh, floors, n } = st, eave = w.eave, L = w.len;
  if (L < 1.6) return;
  if (st.photo) return panelOpenings(w, st, out);
  const h6 = h[6], h7 = h[7], h1 = h[1];
  let core = false, per = 0;
  if (kind === 1 && L > 11 && h[4] < 0.7) per = 5 + Math.floor(h[5] * 4);
  const plOf = () => { let pl = Math.floor(h[3] * 5); if (kind === 1) pl = h[3] < 0.5 ? 1 : h[3] < 0.8 ? 2 : 3; return pl; };
  for (let ci = 0; ci < n; ci++) {
    core = per > 0 && ((ci + Math.floor(h6 * per)) % per) < 0.5;
    const ua = ci * cw;
    // the door on the ground floor
    // (where the hash sits right on the threshold both are built: one of them hides behind the wall)
    let door = false, doorSure = false;
    if (kind < 1.5 || kind > 4.5) { const dh = hash13(F(sz * F(31.3)), ci, 7), th = kind === 0 ? 0.12 : 0.08; door = dh < th + 0.002 || core; doorSure = dh < th - 0.002 || core; }
    if (door) out.push({ t: 'door', u0: ua + 0.3 * cw, u1: ua + 0.7 * cw, y0: 0.02 * lvh, y1: 0.8 * lvh, fi: 0, ci, core, glazed: kind === 1 || core || hash13(F(sz * F(5.1)), ci, 3) < 0.35 });
    if (core) {
      // the stair core: glazing up the wall, broken by the floor slabs
      for (let k = 0; k < floors + 1; k++) {
        const y0 = Math.max((k + 0.5) * lvh, 0.82 * lvh), y1 = Math.min((k + 1.36) * lvh, eave - 0.6); if (y1 - y0 < 0.3) continue;
        out.push({ t: 'core', u0: ua + 0.3 * cw, u1: ua + 0.7 * cw, y0, y1, fi: k + 1, ci, pl: 0 });
      }
      continue;
    }
    for (let fi = 0; fi < floors; fi++) {
      if (doorSure && fi === 0) continue;
      const r = hash13(F(sz * F(97.1)), fi, ci);
      if (kind === 0 && r < 0.16 - 0.002) continue;
      let ww = kind === 2 ? 0.62 : 0.46, wh = kind === 2 ? 0.56 : kind > 5.5 ? 0.72 : 0.47;
      const shop = kind === 2 && fi === 0;
      if (shop) { ww = 0.84; wh = 0.66; }
      else { ww *= 0.86 + 0.34 * h6; wh *= 0.9 + 0.2 * h7; if (st.oldSt) { ww *= 0.78; wh = Math.min(wh * 1.2, 0.64); } if (kind === 2 && h1 < 0.3) { ww = 0.97; wh = 0.5; } }
      const y0 = Math.max((fi + 0.54 - wh / 2) * lvh, 0.6), y1 = Math.min((fi + 0.54 + wh / 2) * lvh, eave - 0.3); if (y1 - y0 < 0.25) continue;
      let pl = plOf(); if (kind === 2) pl = ww > 0.8 ? 3 : 0;
      out.push({ t: shop ? 'shop' : 'win', u0: ua + (0.5 - ww / 2) * cw, u1: ua + (0.5 + ww / 2) * cw, y0, y1, fi, ci, r, pl, arch: st.oldSt && h[8] < 0.3 && !shop });
    }
  }
}
// openings of the drawn panel façades: the tile's windows (tex/panel/index.json), bay by bay as panels.js lays them out
function panelOpenings(w, st, out) {
  const t = PANELS.tiles[st.pI], role = w.role, ent = role === 2, lvh = st.lvh, eave = w.eave;
  if (role === 3 || !t.windows) return;
  const nS = ent ? sections(w.len) : 1, Ls = w.len / nS, tw = t.width, [p0, p1, pz] = t.plain;
  const bwP = (p1 - p0) * tw / pz, Tx = w.nz, Tz = -w.nx, sw = ent && w.len / nS >= 9 ? Math.max(t.stair[1] - t.stair[0], 0) * tw : 0;
  for (let si = 0; si < nS; si++) {
    const bays = layout(Ls, t, role), us = si * Ls;
    // the tile u range each bay shows
    let wi = 0;
    for (const b of bays) {
      let ua, ub;
      if (b.kind === 'stair') { ua = t.stair[0]; ub = t.stair[1]; }
      else if (ent || role === 4 || t.plainOnly) { const j = wi++; ua = p0 + (j % pz) * (p1 - p0) / pz; ub = ua + (p1 - p0) / pz; }
      else { ua = b.tu0; ub = b.tu1; }
      const sc = (b.x1 - b.x0) / ((ub - ua) * tw);
      const mapU = (u) => us + b.x0 + (u - ua) * tw * sc;
      const xc = us + (b.x0 + b.x1) / 2;
      // the entrance: in the stair bay, or in place of the middle window of one bay in every 18 m or so
      let entr = false;
      if (ent) {
        if (b.kind === 'stair') entr = true;
        else if (sw < 0.01) { const cx = w.ox + w.ex * xc, cz = w.oz + w.ez * xc, c = cx * Tx + cz * Tz; entr = fr(c / 18 + st.rs * 7.7) < bwP / 18; }
      }
      if (entr) { const hw = 0.82 + (b.kind === 'stair' ? 0.13 : 0); out.push({ t: 'entr', u0: xc - hw, u1: xc + hw, y0: 0.1, y1: 2.3, fi: 0, ci: 0, hw }); }
      for (const q of t.windows) {
        const a = Math.max(q[0], ua), bq = Math.min(q[2], ub); if (bq - a < 0.02) continue;
        const stair = q[4] === 's' || b.kind === 'stair';
        for (let fi = 0; fi < st.floors + 1; fi++) {
          if (entr && fi === 0) continue;
          if (stair && b.kind === 'stair' && fi === 0) continue;
          const y0 = Math.max((fi + q[1]) * lvh, 0.6), y1 = Math.min((fi + q[3]) * lvh, eave - 0.3); if (y1 - y0 < 0.25) continue;
          const ci = Math.round(xc * 7);
          out.push({ t: 'win', u0: mapU(a), u1: mapU(bq), y0, y1, fi, ci, r: hash13(F(F(st.rs * F(97.1)) + F(st.sz * F(3.7))), fi, ci), pl: q[5] ?? 1, panel: true, stairW: stair });
        }
      }
    }
  }
}

// ---------------------------------------------------------------- geometry
export class Acc {
  constructor(glass) { this.p = []; this.n = []; this.c = []; this.l = []; this.r = []; this.f = []; this.i = []; this.glass = glass; if (glass) { this.g = []; this.uv = []; } }
  geometry() {
    if (!this.i.length) return null;
    const g = new THREE.BufferGeometry(), A = (a, s) => new THREE.Float32BufferAttribute(a, s);
    g.setAttribute('position', A(this.p, 3)); g.setAttribute('normal', A(this.n, 3)); g.setAttribute('color', A(this.c, 3));
    g.setAttribute('aLoc', A(this.l, 3)); g.setAttribute('aRect', A(this.r, 2)); g.setAttribute('aWF', A(this.f, 4));
    if (this.glass) { g.setAttribute('aG', A(this.g, 4)); g.setAttribute('aUV', A(this.uv, 2)); }
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); return g;
  }
}
// one wall's frame: u along it, y up from its foot, d out of it
class Frame {
  set(w) { this.w = w; return this; }
  // the opening the next pieces belong to (for the sunlight inside it): centre and half sizes; none = outside any recess
  hole(o) { this.uc = o ? (o.u0 + o.u1) / 2 : 0; this.yc = o ? (o.y0 + o.y1) / 2 : 0; this.hw = o ? (o.u1 - o.u0) / 2 + 0.03 : 1e3; this.hh = o ? (o.y1 - o.y0) / 2 + 0.03 : 1e3; }
  quad(A, Q, nrm, col, gl, uvs) {
    const w = this.w, b = A.p.length / 3;
    const nx = w.ex * nrm[0] + w.nx * nrm[2], nz = w.ez * nrm[0] + w.nz * nrm[2];
    for (let k = 0; k < 4; k++) {
      const [u, y, d] = Q[k];
      const s = u * (w.ka || 1); A.p.push(w.ox + w.ex * s + w.nx * d, w.base + y, w.oz + w.ez * s + w.nz * d); A.n.push(nx, nrm[1], nz); A.c.push(col[0], col[1], col[2]);
      A.l.push(u - this.uc, y - this.yc, -d); A.r.push(this.hw, this.hh); A.f.push(w.ex, w.ez, w.nx, w.nz);
      if (A.glass) { A.g.push(gl[0], gl[1], gl[2], gl[3]); A.uv.push(uvs[k][0], uvs[k][1]); }
    }
    // wind the face so that it looks along its normal (the wall's frame may be left-handed)
    const ax = Q[1][0] - Q[0][0], ay = Q[1][1] - Q[0][1], az = Q[1][2] - Q[0][2], bx = Q[2][0] - Q[0][0], by = Q[2][1] - Q[0][1], bz = Q[2][2] - Q[0][2];
    const dot = (ay * bz - az * by) * nrm[0] + (az * bx - ax * bz) * nrm[1] + (ax * by - ay * bx) * nrm[2];
    if ((dot < 0) !== !!w.lh) A.i.push(b, b + 2, b + 1, b, b + 3, b + 2); else A.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  // a box in wall coordinates; the face against the wall (d0 side) is left out when it would never show
  box(A, u0, u1, y0, y1, d0, d1, col, keepBack = false) {
    const q = (P, n, s) => this.quad(A, P, n, s === 1 ? col : col.map((v) => v * s));
    q([[u0, y0, d1], [u1, y0, d1], [u1, y1, d1], [u0, y1, d1]], [0, 0, 1], 1);                                   // front
    q([[u1, y0, d0], [u1, y0, d1], [u1, y1, d1], [u1, y1, d0]], [1, 0, 0], 1);                                   // right (+u)
    q([[u0, y0, d1], [u0, y0, d0], [u0, y1, d0], [u0, y1, d1]], [-1, 0, 0], 1);                                  // left
    q([[u0, y1, d1], [u1, y1, d1], [u1, y1, d0], [u0, y1, d0]], [0, 1, 0], 1.04);                                // top
    q([[u0, y0, d0], [u1, y0, d0], [u1, y0, d1], [u0, y0, d1]], [0, -1, 0], 0.75);                               // underside
    if (keepBack) q([[u1, y0, d0], [u0, y0, d0], [u0, y1, d0], [u1, y1, d0]], [0, 0, -1], 1);
  }
}
const _f = new Frame();
// a ledge along a wall (a cornice): from u0 to u1, from y0 to y1, standing out dep
export function boxAlong(A, w, u0, u1, y0, y1, dep, col) { const f = _f.set(w); f.hole(null); f.box(A, u0, u1, y0, y1, 0, dep, col); f.box(A, u0, u1, y1, y1 + 0.03, dep - 0.04, dep + 0.03, col.map((v) => v * 1.02)); }
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export function buildOpening(S, G, w, st, o, groundAt) {
  const f = _f.set(w), { h, kind } = st, wall = st.wall, lvh = st.lvh;
  const W = o.u1 - o.u0, H = o.y1 - o.y0, e = 0.05;        // e: the reveal reaches this far behind the edge of the hole (the rounding of the data)
  const isDoor = o.t === 'door' || o.t === 'entr', shop = o.t === 'shop', core = o.t === 'core';
  const dep = o.dep ?? (isDoor ? 0.24 : shop ? 0.1 : core ? 0.07 : o.panel ? 0.12 : kind === 2 ? 0.07 : st.oldSt ? 0.19 : kind === 1 ? 0.13 : 0.12);
  const frameC = o.frameC || (o.panel ? [0.88, 0.88, 0.86] : shop || core ? [0.22, 0.23, 0.25] : FRAME(h[7]));
  f.hole(o);
  const revC = wall.map((v) => v * 0.93);
  // the reveal: two jambs and the head (the bottom is the sill, below)
  f.quad(S, [[o.u0 - e, o.y0 - e, 0.002], [o.u0 - e, o.y0 - e, -dep - 0.04], [o.u0 - e, o.y1 + e, -dep - 0.04], [o.u0 - e, o.y1 + e, 0.002]], [1, 0, 0], revC);
  f.quad(S, [[o.u1 + e, o.y0 - e, -dep - 0.04], [o.u1 + e, o.y0 - e, 0.002], [o.u1 + e, o.y1 + e, 0.002], [o.u1 + e, o.y1 + e, -dep - 0.04]], [-1, 0, 0], revC);
  f.quad(S, [[o.u0 - e, o.y1 + e, 0.002], [o.u0 - e, o.y1 + e, -dep - 0.04], [o.u1 + e, o.y1 + e, -dep - 0.04], [o.u1 + e, o.y1 + e, 0.002]], [0, -1, 0], revC.map((v) => v * 0.8));
  const back = -dep;
  if (isDoor) {
    const raise = o.flat ? 0 : o.t === 'entr' || kind === 1 ? 0.3 : 0.16, yT = o.y0 + raise;
    // the threshold step inside the opening, the door, its frame
    f.box(S, o.u0 - e, o.u1 + e, o.y0 - e, yT, back - 0.04, 0.0, [0.6, 0.6, 0.58]);
    const dc = o.doorC ? o.doorC : o.t === 'entr' ? (fr(F(st.rs * F(29.3))) < 0.5 ? [0.2, 0.22, 0.24] : [0.3, 0.2, 0.14]) : (h[7] < 0.55 ? [0.32, 0.22, 0.15] : [0.2, 0.22, 0.24]);
    const ft = 0.07;
    f.box(S, o.u0, o.u0 + ft, yT, o.y1, back - 0.03, back + 0.04, dc); f.box(S, o.u1 - ft, o.u1, yT, o.y1, back - 0.03, back + 0.04, dc);
    f.box(S, o.u0, o.u1, o.y1 - ft, o.y1, back - 0.03, back + 0.04, dc);
    const leafs = W > 1.3 ? 2 : 1, lw = (W - 2 * ft) / leafs;
    for (let k = 0; k < leafs; k++) {
      const a = o.u0 + ft + k * lw, b = a + lw, top = o.y1 - ft;
      if (o.glazed || o.t === 'entr') {
        // a glazed door: a frame round a big pane, a kick plate below, a rail at handle height
        f.box(S, a, a + 0.06, yT, top, back - 0.02, back + 0.02, dc); f.box(S, b - 0.06, b, yT, top, back - 0.02, back + 0.02, dc);
        f.box(S, a, b, yT, yT + 0.32, back - 0.02, back + 0.02, dc); f.box(S, a, b, top - 0.06, top, back - 0.02, back + 0.02, dc);
        f.box(S, a, b, yT + 0.95, yT + 1.03, back - 0.02, back + 0.025, dc);
        G && glassQuad(G, f, a + 0.06, b - 0.06, yT + 0.32, top - 0.06, back - 0.005, [0.2, 0.0, 0.5, 0], st, o);
        f.box(S, k === 0 && leafs === 2 ? b - 0.1 : a + 0.08, (k === 0 && leafs === 2 ? b - 0.1 : a + 0.08) + 0.03, yT + 0.9, yT + 1.08, back + 0.02, back + 0.07, [0.7, 0.7, 0.7]);
      } else {
        // a panelled door
        f.box(S, a, b, yT, top, back - 0.03, back, dc, true);
        for (const [y0, y1] of [[yT + 0.15, yT + 0.85], [yT + 1.0, top - 0.15]]) if (y1 > y0 + 0.1) f.box(S, a + 0.1, b - 0.1, y0, y1, back, back + 0.018, dc.map((v) => v * 0.9));
        f.box(S, b - 0.12, b - 0.09, yT + 0.95, yT + 1.1, back, back + 0.06, [0.7, 0.68, 0.6]);
      }
    }
    if (o.flat) return;
    // in front: a landing and steps down to the ground, a canopy above
    const gx = w.ox + w.ex * (o.u0 + o.u1) / 2 + w.nx * 1.2, gz = w.oz + w.ez * (o.u0 + o.u1) / 2 + w.nz * 1.2, gd = (groundAt ? groundAt(gx, gz) : w.base) - w.base;
    const big = o.t === 'entr' || kind === 1, sw = big ? 0.45 : 0.25, depth = big ? 1.3 : 0.9, stepC = big ? [0.56, 0.56, 0.54] : [0.62, 0.58, 0.54];
    if (gd < yT - 0.05) {
      f.box(S, o.u0 - sw, o.u1 + sw, gd - 0.3, yT, 0, depth, stepC);
      const ns = Math.min(5, Math.ceil((yT - gd) / 0.17)), sh = (yT - gd) / (ns + 1);
      for (let k = 1; k <= ns; k++) f.box(S, o.u0 - sw + 0.1, o.u1 + sw - 0.1, gd - 0.3, yT - k * sh, depth, depth + k * 0.3, stepC.map((v) => v * (1 - 0.02 * k)));
      if (big && yT - gd > 0.25) {
        // railings along both sides: posts, a rail along the landing, a rail stepping down with the stairs
        const mc = [0.3, 0.31, 0.32], run = ns * 0.3, H1 = 0.95;
        for (const s of [o.u0 - sw + 0.03, o.u1 + sw - 0.07]) {
          f.box(S, s, s + 0.04, yT, yT + H1, 0.08, 0.12, mc); f.box(S, s, s + 0.04, yT, yT + H1, depth - 0.06, depth - 0.02, mc);
          f.box(S, s, s + 0.04, gd + sh, gd + sh + H1, depth + run - 0.12, depth + run - 0.08, mc);
          f.box(S, s - 0.005, s + 0.045, yT + H1, yT + H1 + 0.04, 0.08, depth, mc);
          f.box(S, s + 0.01, s + 0.03, yT + 0.45, yT + 0.47, 0.1, depth - 0.04, mc);
          for (let k = 0; k < ns; k++) { const y = yT - (k + 1) * sh + H1; f.box(S, s - 0.005, s + 0.045, y, y + 0.04, depth + k * 0.3, depth + (k + 1) * 0.3, mc); }
        }
      }
    }
    if (big || hash13(F(st.sz * F(19.7)), o.ci, 1) < 0.45) {
      const cu = big ? 0.55 : 0.3, ch = big ? 0.18 : 0.09, cd = big ? 1.4 : 0.85, y = o.y1 + (o.t === 'entr' ? 0.06 : 0.14);
      const cc = big ? (fr(F(st.sz * F(23.1))) < 0.5 ? [0.66, 0.66, 0.63] : wall.map((v) => v * 0.9)) : [0.3, 0.3, 0.32];
      f.box(S, o.u0 - cu, o.u1 + cu, y, y + ch, 0, cd, cc);
      if (big) f.box(S, o.u0 - cu, o.u1 + cu, y + ch, y + ch + 0.05, cd - 0.05, cd, [0.55, 0.56, 0.57]);
    }
    return;
  }
  // the sill: outside (sheet metal, or stone on old houses) and the bottom of the reveal in one
  const stone = st.oldSt || o.arch;
  const sc = stone ? mixc(wall, [0.8, 0.79, 0.75], 0.6) : o.panel || kind === 1 ? [0.74, 0.75, 0.75] : [0.62, 0.63, 0.63];
  const so = shop ? 0.02 : stone ? 0.09 : 0.06, sth = stone ? 0.07 : 0.035;
  f.box(S, o.u0 - (stone ? 0.07 : 0.04), o.u1 + (stone ? 0.07 : 0.04), o.y0 - e - sth, o.y0 - e, back - 0.05, so, sc);
  // frame and glazing bars, the glass behind
  const ft = shop ? 0.07 : 0.065, fd0 = back - 0.035, fd1 = back + 0.035;
  f.box(S, o.u0 - e, o.u1 + e, o.y0 - e, o.y0 + ft, fd0, fd1, frameC); f.box(S, o.u0 - e, o.u1 + e, o.y1 - ft, o.y1 + e, fd0, fd1, frameC);
  f.box(S, o.u0 - e, o.u0 + ft, o.y0, o.y1, fd0, fd1, frameC); f.box(S, o.u1 - ft, o.u1 + e, o.y0, o.y1, fd0, fd1, frameC);
  const bar = (u, y0 = o.y0, y1 = o.y1) => f.box(S, u - 0.04, u + 0.04, y0, y1, fd0 + 0.005, fd1 - 0.005, frameC);
  const hbar = (y) => f.box(S, o.u0, o.u1, y - 0.035, y + 0.035, fd0 + 0.005, fd1 - 0.005, frameC);
  const uc = (o.u0 + o.u1) / 2, ycc = (o.y0 + o.y1) / 2, pl = o.pl | 0;
  if (core) { if (H > 1.4) hbar(o.y0 + H * 0.5); }
  else if (pl === 1 || pl === 2 || pl === 4) { bar(uc); if (pl === 2) hbar(ycc + 0.2 * H); if (pl === 4) hbar(ycc); }
  else if (pl === 3) { bar(uc - 0.167 * W); bar(uc + 0.167 * W); }
  if (o.panel && W > 1.6 && pl !== 3) { bar(o.u0 + W / 3); }
  if (G) glassQuad(G, f, o.u0, o.u1, o.y0, o.y1, back - 0.01, null, st, o);
  // surrounds and a small cornice over the windows of old houses
  if ((st.oldSt || (kind < 1.5 && h[5] < 0.22)) && !shop && !core && !o.panel && !o.noSur) {
    const bx = 0.12, sp = 0.035, c = h[4] < 0.55 ? wall.map((v) => v * 1.22 + 0.04) : [0.84, 0.83, 0.8];
    f.box(S, o.u0 - bx, o.u0 - e, o.y0 - e, o.y1 + e, 0, sp, c); f.box(S, o.u1 + e, o.u1 + bx, o.y0 - e, o.y1 + e, 0, sp, c);
    f.box(S, o.u0 - bx, o.u1 + bx, o.y1 + e, o.y1 + bx, 0, sp, c);
    if (st.oldSt && !o.arch) f.box(S, o.u0 - bx - 0.06, o.u1 + bx + 0.06, o.y1 + bx, o.y1 + bx + 0.07, 0, 0.11, c.map((v) => v * 1.03));
  }
}
// the pane: what it shows is worked out in its shader from these numbers (the same ones the wall shader uses)
function glassQuad(G, f, u0, u1, y0, y1, d, fixed, st, o) {
  let gl = fixed || o.gl;
  if (!gl) {
    const r = o.r ?? hash13(F(st.sz * F(97.1)), o.fi, o.ci);
    const bl = st.resid && o.t !== 'core' ? hash13(st.sd, F(F(o.fi * 3.1) + 0.7), F(o.ci * 1.3)) : 0;
    const tint = hash13(F(st.sz * F(13.7)), F(o.fi * 1.7), F(o.ci * 3.1));
    gl = [r, bl, tint, st.h[2] + (o.t === 'core' ? 2 : 0)];
  }
  f.quad(G, [[u0, y0, d], [u1, y0, d], [u1, y1, d], [u0, y1, d]], [0, 0, 1], [1, 1, 1], gl, [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]);
}

// ---------------------------------------------------------------- materials
const RECESS_V = 'attribute vec3 aLoc; attribute vec2 aRect; attribute vec4 aWF; varying vec3 vLoc; varying vec2 vRect; varying vec4 vWF;';
const RECESS_F = /* glsl */`varying vec3 vLoc; varying vec2 vRect; varying vec4 vWF; float gRec = 1.;
  // direct sun reaches a point inside a window opening only through the opening
  float recessLit() {
    if (vLoc.z < 0.004) return 1.;
    vec3 N3 = vec3(vWF.z, 0., vWF.w), E3 = vec3(vWF.x, 0., vWF.y); float ln = dot(uSunDir, N3);
    if (ln < 0.02) return 0.;
    float t = vLoc.z / ln, ex = abs(vLoc.x + dot(uSunDir, E3) * t) - vRect.x, ey = abs(vLoc.y + uSunDir.y * t) - vRect.y;
    return 1. - smoothstep(-0.012, 0.012, max(ex, ey));
  }`;
function recessMaterial(mat, U, opts) {
  patch(mat, { uSunDir: U.uSunDir, uSunCol: U.uSunCol, uSkyZen: U.uSkyZen, uSkyHor: U.uSkyHor, uAmb: U.uAmb, uNight: U.uNight, uLit: U.uLit, uSnow: U.uSnow },
    { ...opts, vertHead: RECESS_V + (opts.vertHead || ''), beginVertex: 'vLoc = aLoc; vRect = aRect; vWF = aWF;' + (opts.beginVertex || ''), fragHead: RECESS_F + (opts.fragHead || '') });
  const inner = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    inner(sh, r);
    // the shadow map is looked up at the face of the wall: the wall itself must not shade what lies in its openings
    sh.vertexShader = sh.vertexShader.replace('#include <shadowmap_vertex>', 'vec4 wpKeep = worldPosition; if (aLoc.z > 0.004) worldPosition.xyz += vec3(aWF.z, 0., aWF.w) * (aLoc.z + 0.06);\n#include <shadowmap_vertex>\nworldPosition = wpKeep;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\ngRec = recessLit(); reflectedLight.directDiffuse *= gRec; reflectedLight.directSpecular *= gRec;');
  };
  return mat;
}
export function solidMaterial(U) {
  const m = noTerrain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 })); m.name = 'facade3d';
  return recessMaterial(m, U, {});
}
export function glassMaterial(U) {
  const m = noTerrain(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0 })); m.name = 'facade3d-glass';
  return recessMaterial(m, U, {
    vertHead: 'attribute vec4 aG; attribute vec2 aUV; varying vec4 vG; varying vec2 vUV; varying vec3 vWPg;',
    beginVertex: 'vG = aG; vUV = aUV; vWPg = (modelMatrix * vec4(transformed, 1.)).xyz;',
    fragHead: 'varying vec4 vG; varying vec2 vUV; varying vec3 vWPg; vec3 gLC = vec3(0.); float gL = 0.; vec3 gR = vec3(0.);',
    color: /* glsl */`
      // the same pane the wall shader would have painted: dark glass, net curtains, a roller blind, a light inside
      float r = vG.x, bl = vG.y, h2 = fract(vG.w); bool coreW = vG.w > 1.5;
      vec3 gc = mix(vec3(0.055, 0.07, 0.085), vec3(0.18, 0.22, 0.26), r * 0.6);
      gc = mix(gc, vec3(0.55, 0.52, 0.46), step(0.55, fract(r * 13.7)) * 0.35 * smoothstep(0.08, 0.16, vUV.y));
      float litK = 0.65 + 0.35 * fract(r * 9.7);
      if (!coreW) {
        float blAmt = bl < 0.62 ? 0. : (bl - 0.62) * 1.7;
        vec3 blC = h2 < 0.5 ? vec3(0.64, 0.63, 0.6) : (h2 < 0.8 ? vec3(0.5, 0.46, 0.4) : vec3(0.3, 0.31, 0.33));
        float under = step(0.5 - blAmt, vUV.y);
        gc = mix(gc, blC * (0.94 + 0.06 * (step(0.5, fract(vUV.y * 16.)) * 2. - 1.)), under * 0.92);
        gc = mix(gc, vec3(0.62, 0.62, 0.6), step(0.8, fract(bl * 7.3)) * 0.4 * (1. - under));
        litK *= mix(1., 0.4, under);
      }
      // the room behind: a little lighter towards the middle of the pane
      gc *= 0.85 + 0.3 * (1. - smoothstep(0.1, 0.5, length(vUV)));
      diffuseColor.rgb = gc;
      float on = step(r, uLit);
      // a lit room: brighter towards the ceiling lamp, the net curtain's pattern across it
      float cur = step(0.55, fract(r * 13.7)) * (0.82 + 0.18 * step(0.5, fract(vUV.x * 22. + vUV.y * 3.)));
      gL = on * litK * mix(0.5, 1.0, smoothstep(-0.55, 0.35, vUV.y)) * mix(1., cur, step(0.55, fract(r * 13.7)) * 0.6) * (0.85 + 0.3 * (1. - smoothstep(0.2, 0.7, abs(vUV.x) * 2.))); float tint = vG.z;
      gLC = tint < 0.55 ? vec3(1.0, 0.66, 0.36) : (tint < 0.85 ? vec3(1.0, 0.82, 0.6) : vec3(0.55, 0.68, 1.0));
      {
        vec3 Vg = normalize(cameraPosition - vWPg), Ng = normalize(vec3(vWF.z, 0., vWF.w)), Tg = vec3(vWF.x, 0., vWF.y);
        vec2 tilt = (vec2(fract(r * 71.3), fract(r * 37.9)) - 0.5) * 0.085;
        vec3 Np = normalize(Ng + Tg * tilt.x + vec3(0., tilt.y, 0.)), Rg = reflect(-Vg, Np);
        float fres = pow(1. - clamp(dot(Vg, Np), 0., 1.), 4.), az = atan(Rg.z, Rg.x + 1e-5);
        float sl = 0.03 + 0.3 * fbm(vec2(az * 2.6 + r * 9., floor(vWPg.y / 3.) * 0.13)) - vWPg.y * 0.004;
        float skyK = smoothstep(-0.015, 0.03, Rg.y - sl);
        vec3 skyC = mix(uSkyHor * 1.05, uSkyZen, smoothstep(0.0, 0.75, Rg.y)) + uSunCol * 1.6 * pow(max(dot(Rg, uSunDir), 0.), 180.) * gRec;
        vec3 oppC = mix(vec3(0.2, 0.2, 0.19), vec3(0.11, 0.15, 0.08), step(0.5, fract(az * 3.7 + r * 5.))) * (0.3 + 0.7 * uAmb) * (0.7 + 0.5 * vnoise(vec2(az * 40., Rg.y * 30.)));
        vec3 refl = Rg.y < -0.02 ? vec3(0.17, 0.17, 0.16) * (0.3 + 0.7 * uAmb) : mix(oppC, skyC, skyK);
        gR = refl * (0.2 + 0.8 * fres);
      }`,
    rough: 'roughnessFactor = 0.12;',
    emissive: 'totalEmissiveRadiance += gLC * gL * uNight * 0.8 + gR;',
  });
}

// ---------------------------------------------------------------- the manager
export const hashes = { hash12, hash13 };
export class Facade3D {
  constructor(scene, buildings, U, { radius = 90, groundAt = null } = {}) {
    this.U = U; this.R = radius; this.groundAt = groundAt;
    if (!U.uW3R) U.uW3R = { value: 0 }; if (!U.uW3P) U.uW3P = { value: 0 };
    const t0 = performance.now();
    this.walls = collectWalls(buildings);
    // walls by cell (a wall goes into every cell it passes)
    this.grid = new Map();
    for (const w of this.walls) {
      for (let s = 0; ; s += 10) {
        const t = Math.min(s, w.len), k = Math.floor((w.ox + w.ex * t) / CELL) + ',' + Math.floor((w.oz + w.ez * t) / CELL);
        let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); if (l[l.length - 1] !== w) l.push(w);
        if (t >= w.len) break;
      }
    }
    for (const l of this.grid.values()) for (let i = l.length - 1; i > 0; i--) if (l.indexOf(l[i]) < i) l.splice(i, 1);
    this.group = new THREE.Group(); this.group.name = 'windows 3d'; scene.add(this.group);
    this.matS = solidMaterial(U); this.matG = glassMaterial(U);
    this.cells = new Map(); this.stats = { walls: this.walls.length, ms: Math.round(performance.now() - t0), built: 0, openings: 0 };
    this.panelsSeen = -1;
  }
  setRadius(r) { this.R = r; }
  // (for testing) walls that wear a drawn panel façade, with the side they are on
  panelWalls(n = 20) { const out = []; for (const w of this.walls) { if (w.kind !== 1) continue; const st = styleOf(w); if (st.photo) out.push([Math.round(w.ox + w.ex * w.len / 2), Math.round(w.oz + w.ez * w.len / 2), w.role, st.pI, +w.nx.toFixed(2), +w.nz.toFixed(2), Math.round(w.len), Math.round(w.eave)]); if (out.length >= n) break; } return out; }
  buildCell(key) {
    const [ix, iz] = key.split(',').map(Number), x0 = ix * CELL, z0 = iz * CELL, S = new Acc(false), G = new Acc(true), list = [];
    let n = 0;
    for (const w of this.grid.get(key) || []) {
      if (!w.st) w.st = styleOf(w);
      list.length = 0; openingsOf(w, w.st, list);
      for (const o of list) {
        const uc = (o.u0 + o.u1) / 2, cx = w.ox + w.ex * uc, cz = w.oz + w.ez * uc;
        if (cx < x0 || cx >= x0 + CELL || cz < z0 || cz >= z0 + CELL) continue;
        // (ground higher than the wall's foot here: the openings it would bury are not built - city.js leaves them out too)
        if (this.groundAt && !w.st.photo) { const gd = this.groundAt(cx + w.nx * 0.6, cz + w.nz * 0.6) - w.base; if (gd > 0.1 && (o.t === 'door' || o.t === 'entr' ? gd > 0.35 : o.y0 < gd + 0.25)) continue; }
        if (!fitToWall(w, o)) { this.stats.uncovered = (this.stats.uncovered || 0) + 1; if (this.miss) this.miss.push([w, o]); continue; }
        buildOpening(S, G, w, w.st, o, this.groundAt); n++;
      }
    }
    const meshes = [];
    for (const [A, m] of [[S, this.matS], [G, this.matG]]) {
      const g = A.geometry(); if (!g) continue;
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = false; mesh.renderOrder = ORDER.world; mesh.matrixAutoUpdate = false;
      this.group.add(mesh); meshes.push(mesh);
    }
    this.stats.openings += n;
    return { meshes, n };
  }
  dropCell(key) { const c = this.cells.get(key); if (!c) return; for (const m of c.meshes) { this.group.remove(m); m.geometry.dispose(); } this.cells.delete(key); }
  // the window (or glazed door) of a wall at the point (x, y absolute, z) - for a shot: {w, o} or null
  openingAt(x, y, z) {
    const l = this.grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)); if (!l) return null; const list = [];
    for (const w of l) {
      const L = Math.hypot(w.ex, w.ez) || 1, u = ((x - w.ox) * w.ex + (z - w.oz) * w.ez) / (L * L) * L, off = (x - w.ox) * w.nx + (z - w.oz) * w.nz;
      if (u < -0.2 || u > w.len + 0.2 || Math.abs(off) > 0.6) continue;
      if (!w.st) w.st = styleOf(w);
      list.length = 0; openingsOf(w, w.st, list); const yy = y - w.base;
      for (const o of list) if (u > o.u0 - 0.05 && u < o.u1 + 0.05 && yy > o.y0 - 0.05 && yy < o.y1 + 0.05 && o.t !== 'entr') return { w, o, u, y: yy };
    }
    return null;
  }
  update(cam, budgetMs = 4) {
    const U = this.U;
    // the panel façades arrived (or changed): the blocks of flats need their windows again
    if (PANELS.ready && PANELS.n !== this.panelsSeen) { this.panelsSeen = PANELS.n; U.uW3P.value = PANELS.n > 0 && PANELS.tiles.every((t) => t.windows) ? 1 : 0; for (const w of this.walls) w.st = null; for (const k of [...this.cells.keys()]) this.dropCell(k); }
    const R = this.R; if (R <= 0) { U.uW3R.value = 0; this.group.visible = false; return; }
    this.group.visible = true;
    const cx = cam.x, cz = cam.z, hy = Math.max(0, cam.y - 40);
    const dist = (ix, iz) => Math.hypot(Math.max(ix * CELL - cx, 0, cx - (ix + 1) * CELL), Math.max(iz * CELL - cz, 0, cz - (iz + 1) * CELL), hy);
    // drop what is far behind
    for (const k of this.cells.keys()) { const [ix, iz] = k.split(',').map(Number); if (dist(ix, iz) > R + 40) this.dropCell(k); }
    // build the nearest missing cells, as many as the time allows
    const r = Math.ceil(R / CELL) + 1, ix0 = Math.floor(cx / CELL), iz0 = Math.floor(cz / CELL), todo = [];
    for (let i = ix0 - r; i <= ix0 + r; i++) for (let j = iz0 - r; j <= iz0 + r; j++) { const d = dist(i, j); if (d < R && !this.cells.has(i + ',' + j)) todo.push([d, i + ',' + j]); }
    todo.sort((a, b) => a[0] - b[0]);
    const t0 = performance.now(); let k = 0;
    for (; k < todo.length; k++) { if (k > 0 && performance.now() - t0 > budgetMs) break; this.cells.set(todo[k][1], this.buildCell(todo[k][1])); this.stats.built++; }
    // the shader cuts holes only as far as every cell is built (and a window half-width more)
    const miss = k < todo.length ? todo[k][0] : R;
    U.uW3R.value = Math.max(0, Math.min(R, miss) - 6);
  }
}
