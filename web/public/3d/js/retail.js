// Shops and shopping centres built by hand. The measured model makes the big retail boxes lumpy grey blocks with rows of
// small windows; these are built clean instead, from the map's outline and the measured roof height: cladding, a
// plinth, a fascia, the coping of the parapet, a flat membrane roof with roof lights and plant, the glazed entrance on the
// side that faces the car park, canopies, loading docks at the back, emergency doors, sign pylons and trolley shelters.
// Looks from photographs on Wikimedia Commons (looked at, not copied): Kaufland Karviná (public domain, Hellooo, 2010) —
// warm grey block walls, a red fascia, a glazed round corner and a red lattice frame for the sign; Obchodní centrum
// Karviná (CC BY-SA 3.0, ŠJů, 2011) — light grey panels, a tall glazed entrance hall, units with canopies and a sign
// pylon; Billa a Prior v Karviné (public domain, Hellooo, 2010) — the department store's upper storeys clad in
// red-brown tiles over a recessed glazed ground floor. Signs carry no logo or lettering: plain lit panels only.
// Surface kinds (aWin.w) -4 .. -16 are drawn by the building material (city.js, RETAIL_GLSL).
import * as THREE from 'three';
import earcut from './vendor/earcut.js';

export const RETAIL_SITES = [
  { x: -813, z: -358, style: 'mall' },    // Obchodní centrum Karviná (Korso, hypermarket)
  { x: 881, z: -1010, style: 'kauf' },    // Kaufland, Nové Město
  { x: 865, z: 921, style: 'hyper' },     // hypermarket, Ráj
  { x: -812, z: -199, style: 'park' }, { x: -794, z: -77, style: 'park' }, { x: -808, z: -236, style: 'park' }, { x: -894, z: -172, style: 'park' },   // S1 Center
  { x: 940, z: 1058, style: 'disc' }, { x: 1001, z: 1083, style: 'disc' }, { x: 86, z: -1331, style: 'disc' },
  { x: -2161, z: -1500, style: 'box' },
  { x: -1, z: -233, style: 'dept' },      // obchodní dům Prior
];

const K = { HPANEL: -4, VRIB: -5, CASSETTE: -6, CURTAIN: -7, SHOP: -8, MASONRY: -9, SOFFIT: -10, MEMBRANE: -11, DOCK: -12, CONCRETE: -13, LIGHTBOX: -14, LOUVRE: -15, METAL: -16 };
const STYLE = {
  mall: { clad: 0xc6c9cb, cladK: K.HPANEL, cladP: 1.0, fasc: 0xbcc1c6, fh: 1.1, cope: 0x9fa4a9, accent: 0xd8c47e, plinth: 0x8b8a86 },
  kauf: { clad: 0x968c7e, cladK: K.MASONRY, cladP: 0.2, fasc: 0xb01e28, fh: 0.55, cope: 0xb01e28, accent: 0xb01e28, plinth: 0x6c6862 },
  hyper: { clad: 0xd5d8d9, cladK: K.HPANEL, cladP: 1.2, fasc: 0x56616c, fh: 1.4, cope: 0x8d9399, accent: 0x2f5f8f, plinth: 0x7f7e7a },
  park: { clad: 0xb8bcbf, cladK: K.VRIB, cladP: 0.26, fasc: 0xd9dbdc, fh: 1.3, cope: 0x8f959a, accent: 0x7d858c, plinth: 0x84837f },
  disc: { clad: 0x7d8288, cladK: K.HPANEL, cladP: 1.0, fasc: 0x50565d, fh: 0.9, cope: 0x50565d, accent: 0xc9ccce, plinth: 0x77756f },
  box: { clad: 0x676d74, cladK: K.VRIB, cladP: 0.3, fasc: 0, fh: 0, cope: 0x50555b, accent: 0x9aa0a5, plinth: 0x77756f },
  dept: { clad: 0xa0533f, cladK: K.MASONRY, cladP: 0.3, fasc: 0xc9cbcb, fh: 0.7, cope: 0xa9adb0, accent: 0xe8e8e4, plinth: 0x7a7772 },
};
const SIGN = [0xf2f1ec, 0xd23a2e, 0x2f62a8, 0xf0c43a, 0x2e8a57, 0xe9782f, 0x3a3c40, 0xf2f1ec, 0x8e3e8c, 0x1e9bb7];
const FRAME = 0x3c4045, DARK = 0x1f2225, GLASS = 0x0e161d;
const ROOF = [0x5c5f61, 0x67696a, 0x505355, 0x3a3c3e, 0x717374, 0x46484a];      // weathered membrane, light to dark

function inRingF(r, x, z) { let ins = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; } return ins; }
function bbox(r) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]); x1 = Math.max(x1, r[k]); z0 = Math.min(z0, r[k + 1]); z1 = Math.max(z1, r[k + 1]); } return { x0, z0, x1, z1 }; }
const fr = (x) => x - Math.floor(x);

// the buildings of the list that the sites point at (matched in city.js against the measured model)
export function retailList(B, decode) {
  const out = []; if (!B) return out;
  for (const s of RETAIL_SITES) {
    for (let i = 0; i < B.kind.length; i++) {
      const k = B.kind[i]; if (k !== 2 && k !== 5) continue;
      const r = B.rings[i][0]; let x = 0, z = 0, near = false;               // cheap test first: any vertex within 200 m
      for (let q = 0; q < r.length; q += 2) { x += r[q]; z += r[q + 1]; if (Math.abs(x / 10 - s.x) < 200 && Math.abs(z / 10 - s.z) < 200) { near = true; break; } }
      if (!near) continue;
      const ring = decode(r); if (!inRingF(ring, s.x, s.z)) continue;
      out.push({ i, r: ring, ...bbox(ring), style: s.style, hs: [], used: 0, seed: (B.seed[i] % 997) / 997 }); break;
    }
  }
  return out;
}

// ---------------------------------------------------------------- geometry kit
class RK {
  constructor() { this.pos = []; this.col = []; this.win = []; this.lev = []; this.gy = 0; this.H = 8; this.sd = 0.5; }
  // a flat polygon (world points [x, y, z]), turned to face `out`; u runs from (ox, oz) along (ux, uz)
  face(P, out, col, kind, prm = 1, ux = 1, uz = 0, ox = 0, oz = 0) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
    const Q = nx * out[0] + ny * out[1] + nz * out[2] < 0 ? P.slice().reverse() : P;
    const r = (col >> 16) & 255, g = (col >> 8) & 255, b = col & 255;
    for (let i = 1; i < Q.length - 1; i++) for (const p of [Q[0], Q[i], Q[i + 1]]) {
      this.pos.push(p[0], p[1], p[2]); this.col.push(r, g, b);
      this.win.push((p[0] - ox) * ux + (p[2] - oz) * uz, p[1] - this.gy, this.sd, kind); this.lev.push(prm, this.H);
    }
  }
  // a quad in a frame F (p: origin, d: along, n: out): s along, o out, y up (absolute)
  at(F, s, o, y) { return [F.p[0] + F.d[0] * s + F.n[0] * o, y, F.p[1] + F.d[1] * s + F.n[1] * o]; }
  wall(F, s0, s1, y0, y1, o, col, kind, prm = 1) { this.face([this.at(F, s0, o, y0), this.at(F, s1, o, y0), this.at(F, s1, o, y1), this.at(F, s0, o, y1)], [F.n[0], 0, F.n[1]], col, kind, prm, F.d[0], F.d[1], F.p[0], F.p[1]); }
  // a box in frame F: s0..s1 along, o0..o1 out, y0..y1; cols: one colour or { front, side, top, bottom }; kinds likewise
  box(F, s0, s1, o0, o1, y0, y1, col, kind = K.METAL, prm = 1, skip = '') {
    const C = typeof col === 'object' ? col : { front: col, side: col, top: col, bottom: col, back: col };
    const KD = typeof kind === 'object' ? kind : { front: kind, side: kind, top: kind, bottom: kind, back: kind };
    const a = (s, o, y) => this.at(F, s, o, y), nf = [F.n[0], 0, F.n[1]], nb = [-F.n[0], 0, -F.n[1]], ds = [F.d[0], 0, F.d[1]], dm = [-F.d[0], 0, -F.d[1]];
    if (!skip.includes('f')) this.face([a(s0, o1, y0), a(s1, o1, y0), a(s1, o1, y1), a(s0, o1, y1)], nf, C.front ?? C.side, KD.front ?? KD.side, prm, F.d[0], F.d[1], F.p[0], F.p[1]);
    if (!skip.includes('b')) this.face([a(s0, o0, y0), a(s1, o0, y0), a(s1, o0, y1), a(s0, o0, y1)], nb, C.back ?? C.side, KD.back ?? KD.side, prm, F.d[0], F.d[1], F.p[0], F.p[1]);
    if (!skip.includes('s')) {
      this.face([a(s1, o0, y0), a(s1, o1, y0), a(s1, o1, y1), a(s1, o0, y1)], ds, C.side, KD.side, prm, F.n[0], F.n[1], F.p[0], F.p[1]);
      this.face([a(s0, o0, y0), a(s0, o1, y0), a(s0, o1, y1), a(s0, o0, y1)], dm, C.side, KD.side, prm, F.n[0], F.n[1], F.p[0], F.p[1]);
    }
    if (!skip.includes('t')) this.face([a(s0, o0, y1), a(s1, o0, y1), a(s1, o1, y1), a(s0, o1, y1)], [0, 1, 0], C.top ?? C.side, KD.top ?? KD.side, prm);
    if (!skip.includes('u')) this.face([a(s0, o0, y0), a(s1, o0, y0), a(s1, o1, y0), a(s0, o1, y0)], [0, -1, 0], C.bottom ?? C.side, KD.bottom ?? KD.side, prm);
  }
  // an upright cylinder (facetted), seen from outside
  drum(cx, cz, r, y0, y1, n, col, kind, prm = 1, a0 = 0, a1 = Math.PI * 2) {
    for (let i = 0; i < n; i++) {
      const p = a0 + (a1 - a0) * i / n, q = a0 + (a1 - a0) * (i + 1) / n, m = (p + q) / 2;
      const A = [cx + Math.cos(p) * r, cz + Math.sin(p) * r], Bq = [cx + Math.cos(q) * r, cz + Math.sin(q) * r];
      this.face([[A[0], y0, A[1]], [Bq[0], y0, Bq[1]], [Bq[0], y1, Bq[1]], [A[0], y1, A[1]]], [Math.cos(m), 0, Math.sin(m)], col, kind, prm, -Math.sin(m), Math.cos(m), cx + Math.cos(m) * r, cz + Math.sin(m) * r);
    }
  }
  poly(ring, y, col, kind, up = true, prm = 1) {
    const T = earcut(Array.from(ring));
    for (let t = 0; t < T.length; t += 3) this.face([0, 1, 2].map((j) => [ring[2 * T[t + j]], y, ring[2 * T[t + j] + 1]]), [0, up ? 1 : -1, 0], col, kind, prm);
  }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.col), 3, true));
    g.setAttribute('aWin', new THREE.Float32BufferAttribute(this.win, 4)); g.setAttribute('aLev', new THREE.Float32BufferAttribute(this.lev, 2)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}

// ---------------------------------------------------------------- outline helpers
function simplify(r) {
  let P = []; for (let k = 0; k < r.length; k += 2) P.push([r[k], r[k + 1]]);
  for (let pass = 0; pass < 6; pass++) {
    const Q = []; let ch = false;
    for (let i = 0; i < P.length; i++) {
      const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, dev = Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / L;
      if ((dev < 0.45 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.7) && P.length - (ch ? 1 : 0) > 3 && !ch) { ch = true; continue; }
      Q.push(b);
    }
    P = Q; if (!ch) break;
  }
  return P;
}
function edgesOf(P) {
  const E = [], flat = P.flat();
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 0.05) continue;
    const d = [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; let n = [d[1], -d[0]];
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; if (inRingF(flat, mx + n[0] * 0.3, mz + n[1] * 0.3)) n = [-n[0], -n[1]];
    E.push({ i, p, q, d, n, L });
  }
  return E;
}
function offsetRing(P, w) {              // w > 0 outwards
  const E = edgesOf(P), out = [];
  for (let k = 0; k < E.length; k++) {
    const a = E[(k + E.length - 1) % E.length], b = E[k];
    const pa = [a.p[0] + a.n[0] * w, a.p[1] + a.n[1] * w], pb = [b.p[0] + b.n[0] * w, b.p[1] + b.n[1] * w];
    const den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    if (Math.abs(den) < 0.05) { out.push(pb[0], pb[1]); continue; }
    const t = ((pb[0] - pa[0]) * b.d[1] - (pb[1] - pa[1]) * b.d[0]) / den; out.push(pa[0] + a.d[0] * t, pa[1] + a.d[1] * t);
  }
  return out;
}

// ---------------------------------------------------------------- one building
function buildOne(k, e, TH, ctx) {
  const st = STYLE[e.style], sd = e.seed; k.sd = sd;
  const P = simplify(e.r); if (P.length < 3) return;
  const flat = P.flat(), E = edgesOf(P); let gy = 1e9; for (const p of P) gy = Math.min(gy, TH(p[0], p[1]));
  // height: the measured roof (area-weighted, 60 %), else the list's
  let H = 0; if (e.hs.length) { e.hs.sort((a, b) => a[0] - b[0]); let tot = 0; for (const h of e.hs) tot += h[1]; let acc = 0; for (const h of e.hs) { acc += h[1]; if (acc >= tot * 0.6) { H = h[0]; break; } } }
  if (!(H > 3.5)) H = e.hb; H = Math.max(e.style === 'dept' ? 8 : 4.6, Math.min(e.style === 'dept' ? 14 : 12, H));
  k.gy = gy; k.H = H; e.H = H; e.gy = gy;
  // which side faces the car park: parking ground and open ground in front of it, other buildings count against it
  for (const ed of E) {
    let sc = 0; const n = Math.max(2, Math.round(ed.L / 4));
    for (let j = 0; j < n; j++) { const s = (j + 0.5) / n * ed.L; for (const o of [6, 15, 28]) { const x = ed.p[0] + ed.d[0] * s + ed.n[0] * o, z = ed.p[1] + ed.d[1] * s + ed.n[1] * o; sc += ctx.park(x, z) ? 2 : (ctx.built(x, z) ? -1.5 : 0.35); } }
    ed.score = sc / n * Math.min(1, ed.L / 18) + ed.L * 0.01;
  }
  const byScore = E.slice().sort((a, b) => b.score - a.score), front = byScore[0];
  e.front = { p: front.p, d: front.d, n: front.n, L: front.L };
  let rear = null; { let best = 0.3; for (const ed of E) { const dot = -(ed.n[0] * front.n[0] + ed.n[1] * front.n[1]); if (ed.L > 12 && dot > 0.7 && ed.score < front.score) { const v = dot * ed.L - ed.score * 4; if (rear === null || v > best) { best = v; rear = ed; } } } }
  const Y0 = gy - 1.5, top = gy + H, fh = st.fh, roofY = top - 0.9;
  const openings = new Map(); for (const ed of E) openings.set(ed, []);
  const add = (ed, o) => openings.get(ed).push(o);
  const S = (ed, s) => Math.max(0.3, Math.min(ed.L - 0.3, s));
  // ---- style programs: what goes on the front
  const fl = front.L, mid = fl / 2;
  if (e.style === 'mall') {
    const pw = Math.min(24, fl * 0.32), p0 = mid - pw / 2, p1 = mid + pw / 2;
    add(front, { t: 'portal', s0: p0, s1: p1, h: H + 3.6, d: 1.6 });
    for (const [a, b] of [[2, p0 - 4], [p1 + 4, fl - 2]]) { if (b - a < 8) continue; const n = Math.max(1, Math.round((b - a) / 16)), w = (b - a) / n; for (let j = 0; j < n; j++) add(front, { t: 'unit', s0: a + j * w, s1: a + (j + 1) * w, col: j % 3 === 1 ? st.accent : st.fasc, sign: SIGN[(j * 3 + Math.floor(sd * 7)) % SIGN.length] }); }
    add(front, { t: 'canopy', s0: 2, s1: p0 - 0.5, d: 2.4, y: 3.9 }); add(front, { t: 'canopy', s0: p1 + 0.5, s1: fl - 2, d: 2.4, y: 3.9 });
    add(front, { t: 'canopy', s0: p0 + 3, s1: p1 - 3, d: 5.5, y: 4.4, o0: 1.6 });
    ctx.extras.push({ t: 'pylon', F: front, s: fl * 0.12, o: 22, h: 17, sd });
    ctx.extras.push({ t: 'trolley', F: front, s: mid - pw * 0.8, o: 19 }, { t: 'trolley', F: front, s: mid + pw * 0.8, o: 19 });
  } else if (e.style === 'kauf') {
    const end = front.score >= 0 ? 0 : 1;      // the glazed round corner at the start of the front
    add(front, { t: 'shop', s0: 9, s1: Math.min(fl - 4, 9 + fl * 0.35), top: 3.4, door: 6 });
    add(front, { t: 'unit', s0: Math.min(fl - 4, 9 + fl * 0.35) + 2, s1: Math.min(fl - 2, 9 + fl * 0.35 + 16), col: st.clad, sign: SIGN[1], low: true });
    ctx.extras.push({ t: 'drum', x: front.p[0] + front.d[0] * 2 - front.n[0] * 2, z: front.p[1] + front.d[1] * 2 - front.n[1] * 2, r: 8.5, y0: gy, y1: top + 1.6, sd });
    ctx.extras.push({ t: 'lattice', F: front, s: 14, o: -7, h: top + 9, y0: roofY });
    ctx.extras.push({ t: 'trolley', F: front, s: 22, o: 17 }, { t: 'trolley', F: front, s: 40, o: 17 });
    void end;
  } else if (e.style === 'hyper') {
    const pw = Math.min(28, fl * 0.3), p0 = Math.max(6, fl * 0.3 - pw / 2), p1 = p0 + pw;
    add(front, { t: 'portal', s0: p0, s1: p1, h: H + 2.4, d: 1.2 });
    add(front, { t: 'shop', s0: p1 + 3, s1: Math.min(fl - 3, p1 + 3 + fl * 0.22), top: 3.2, door: -1 });
    add(front, { t: 'canopy', s0: Math.max(1, p0 - 8), s1: Math.min(fl - 1, p1 + 3 + fl * 0.22), d: 4.5, y: 4.0, o0: 1.2 });
    ctx.extras.push({ t: 'trolley', F: front, s: p0 - 6, o: 18 }, { t: 'trolley', F: front, s: p1 + 6, o: 18 }, { t: 'pylon', F: front, s: fl * 0.9, o: 24, h: 12, sd: sd + 0.3, small: true });
  } else if (e.style === 'park') {
    const n = Math.max(1, Math.round(fl / (20 + 8 * sd))), w = fl / n;
    for (let j = 0; j < n; j++) add(front, { t: 'unit', s0: j * w + 0.4, s1: (j + 1) * w - 0.4, col: st.fasc, sign: SIGN[(j * 7 + Math.floor(sd * 13)) % SIGN.length], pil: j > 0 ? j * w : -1 });
    add(front, { t: 'canopy', s0: 0.4, s1: fl - 0.4, d: 2.8, y: 3.9 });
    for (let j = 0; j < n; j += 2) ctx.extras.push({ t: 'totem', F: front, s: (j + 0.5) * w, o: 16, col: SIGN[(j * 7 + Math.floor(sd * 13)) % SIGN.length] });
    if (fl > 50) ctx.extras.push({ t: 'trolley', F: front, s: fl * 0.3, o: 18 });
  } else if (e.style === 'disc') {
    const gw = Math.min(fl * 0.55, 34);
    add(front, { t: 'shop', s0: 1.2, s1: gw, top: Math.min(H - 1.4, 4.4), door: 5 });
    add(front, { t: 'canopy', s0: 0.3, s1: 12, d: 3.6, y: Math.min(H - 1.4, 4.4) + 0.1 });
    const prev = E[(E.indexOf(front) + E.length - 1) % E.length]; if (prev.L > 8) add(prev, { t: 'shop', s0: Math.max(1.2, prev.L - 12), s1: prev.L - 1.2, top: Math.min(H - 1.4, 4.4), door: -1 });
    ctx.extras.push({ t: 'trolley', F: front, s: gw * 0.5, o: 15 });
  } else if (e.style === 'box') {
    add(front, { t: 'band', s0: fl * 0.15, s1: fl * 0.6, y0: 2.4, y1: 3.3 });
    add(front, { t: 'door', s: fl * 0.65, w: 2.0 });
  }
  // the back: loading docks; the sides: emergency doors and louvres
  if (rear && e.style !== 'dept') {
    const nb = Math.max(1, Math.min(4, Math.floor(rear.L / 14))), s0 = rear.L * 0.18;
    for (let j = 0; j < nb; j++) add(rear, { t: 'dock', s: s0 + j * 4.2, w: 3.0 });
    add(rear, { t: 'door', s: s0 + nb * 4.2 + 3, w: 1.0 });
  }
  for (const ed of E) {
    if (ed === front || ed === rear || ed.L < 14 || e.style === 'dept') continue;
    if (!openings.get(ed).length) add(ed, { t: 'door', s: ed.L * (0.3 + 0.4 * fr(sd * 17 + ed.i)), w: 1.0 });
    if (ed.L > 24 && e.style !== 'park') add(ed, { t: 'louvre', s: ed.L * 0.7, w: 2.4 });
  }
  // ---- walls
  const clad = (ed, a, b, y0, y1) => { if (b - a > 0.01 && y1 - y0 > 0.01) k.wall(ed, a, b, y0, y1, 0, st.clad, st.cladK, st.cladP); };
  if (e.style === 'dept') { deptWalls(k, E, P, gy, top, st, ctx); }
  else for (const ed of E) {
    const O = openings.get(ed).filter((o) => o.t === 'shop' || o.t === 'unit' || o.t === 'portal').sort((a, b) => a.s0 - b.s0);
    let s = 0; const rest = (a, b) => { if (b - a < 0.01) return; k.wall(ed, a, b, Y0, gy + 0.45, 0, st.plinth, K.CONCRETE); clad(ed, a, b, gy + 0.45, top - fh); if (fh) k.wall(ed, a, b, top - fh, top, 0, st.fasc, ed === front || e.style === 'kauf' ? K.CASSETTE : st.cladK, ed === front || e.style === 'kauf' ? 1.25 : st.cladP); };
    for (const o of O) {
      const a = S(ed, o.s0), b = S(ed, o.s1); if (b - a < 1) continue; rest(s, a); s = b;
      if (o.t === 'portal') { portal(k, ed, a, b, o, gy, top, st); continue; }
      const gt = o.t === 'unit' ? (o.low ? 3.2 : Math.min(top - gy - fh - 1.4, 3.6)) : o.top, gw0 = o.t === 'unit' ? a + (b - a) * 0.14 : a, gw1 = o.t === 'unit' ? b - (b - a) * 0.14 : b;
      if (o.t === 'unit') { k.wall(ed, a, gw0, Y0, gy + 0.45, 0, st.plinth, K.CONCRETE); k.wall(ed, gw1, b, Y0, gy + 0.45, 0, st.plinth, K.CONCRETE); k.wall(ed, a, gw0, gy + 0.45, gy + gt, 0, o.col, K.CASSETTE, 1.2); k.wall(ed, gw1, b, gy + 0.45, gy + gt, 0, o.col, K.CASSETTE, 1.2); }
      shopfront(k, ed, gw0, gw1, gy, gt, o.t === 'unit' ? (gw0 + gw1) / 2 : (o.door >= 0 ? a + o.door : -1));
      k.wall(ed, a, b, gy + gt, top - fh, 0, o.t === 'unit' ? o.col : st.clad, o.t === 'unit' ? K.CASSETTE : st.cladK, o.t === 'unit' ? 1.2 : st.cladP);
      if (fh) k.wall(ed, a, b, top - fh, top, 0, st.fasc, K.CASSETTE, 1.25);
      if (o.t === 'unit') {
        const sw = Math.min(9, (b - a) * 0.5), sy = Math.min(top - fh - 0.3, gy + gt + 1.9);
        k.box(ed, (a + b) / 2 - sw / 2, (a + b) / 2 + sw / 2, 0, 0.18, sy - 1.0, sy, { front: o.sign, side: 0x9a9ea2, top: 0x9a9ea2, bottom: 0x9a9ea2 }, { front: K.LIGHTBOX, side: K.METAL }, 1, 'b');
        if (o.pil >= 0) k.box(ed, o.pil - 0.35, o.pil + 0.35, 0, 0.28, Y0, top + 0.35, st.accent, K.CASSETTE, 0.7, 'b');
      }
    }
    rest(s, ed.L);
    // overlays: docks, doors, louvres, glazing bands
    for (const o of openings.get(ed)) {
      if (o.t === 'dock') {
        const a = S(ed, o.s - o.w / 2), b = S(ed, o.s + o.w / 2);
        k.wall(ed, a, b, gy + 1.2, gy + 4.2, 0.04, 0xd7d9da, K.DOCK, 1);
        k.box(ed, a - 0.4, a, 0, 0.6, gy + 1.05, gy + 4.6, DARK, -2); k.box(ed, b, b + 0.4, 0, 0.6, gy + 1.05, gy + 4.6, DARK, -2); k.box(ed, a - 0.4, b + 0.4, 0, 0.6, gy + 4.2, gy + 4.6, DARK, -2);
        for (const s of [a + 0.4, b - 0.65]) k.box(ed, s, s + 0.25, 0, 0.12, gy + 0.85, gy + 1.15, DARK, -2, 1, 'b');
        k.box(ed, a - 0.6, b + 0.6, 0, 1.6, gy + 4.85, gy + 5.0, 0x9da2a6, K.METAL, 1, 'b');
      } else if (o.t === 'door') {
        const a = S(ed, o.s - o.w / 2), b = S(ed, o.s + o.w / 2);
        k.wall(ed, a - 0.06, b + 0.06, gy, gy + 2.22, 0.03, 0x2c3034, K.METAL); k.wall(ed, a, b, gy + 0.02, gy + 2.15, 0.05, o.w > 1.5 ? 0x5a6067 : 0x6d7379, K.METAL);
        k.box(ed, a - 0.3, b + 0.3, 0, 1.0, gy + 2.55, gy + 2.65, 0x9da2a6, K.METAL, 1, 'b');
        k.box(ed, (a + b) / 2 - 0.15, (a + b) / 2 + 0.15, 0, 0.08, gy + 2.32, gy + 2.45, 0x2e9a55, K.LIGHTBOX, 1, 'b');
      } else if (o.t === 'louvre') {
        const a = S(ed, o.s - o.w / 2), b = S(ed, o.s + o.w / 2), y1 = top - fh - 0.6;
        k.wall(ed, a, b, y1 - 1.4, y1, 0.04, 0x8d9297, K.LOUVRE);
      } else if (o.t === 'band') {
        k.wall(ed, S(ed, o.s0), S(ed, o.s1), gy + o.y0, gy + o.y1, 0.03, GLASS, K.CURTAIN, 1.5);
      } else if (o.t === 'canopy') {
        const a = S(ed, o.s0), b = S(ed, o.s1), o0 = o.o0 || 0, y = gy + o.y;
        if (b - a < 1) continue;
        k.box(ed, a, b, o0, o0 + o.d, y, y + 0.42, { front: st.fasc || 0xd5d8da, side: st.fasc || 0xd5d8da, top: 0x8f9499, bottom: 0xe6e6e2 }, { front: K.CASSETTE, side: K.CASSETTE, top: K.MEMBRANE, bottom: K.SOFFIT }, 1.25, 'b');
        const nc = Math.max(1, Math.round((b - a) / 7.5));
        for (let j = 0; j <= nc; j++) { const s = a + 0.3 + (b - a - 0.6) * j / nc; k.box(ed, s - 0.11, s + 0.11, o0 + o.d - 0.45, o0 + o.d - 0.23, gy - 0.5, y, 0xb9bec2, K.METAL); }
      }
    }
  }
  // ---- roof: membrane inside the parapet, the parapet's inner face and its coping
  const inner = offsetRing(P, -0.3), outer = offsetRing(P, 0.06);
  k.poly(inner, roofY, ROOF[Math.floor(sd * 5.99)], K.MEMBRANE);
  { const IE = edgesOf(P); for (let j = 0; j < IE.length; j++) { const a = [inner[2 * j], inner[2 * j + 1]], b = [inner[(2 * j + 2) % inner.length], inner[(2 * j + 3) % inner.length]], ed = IE[j];
    k.face([[a[0], roofY, a[1]], [b[0], roofY, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]], [-ed.n[0], 0, -ed.n[1]], ROOF[Math.floor(sd * 5.99)], K.MEMBRANE);
    const oa = [outer[2 * j], outer[2 * j + 1]], ob = [outer[(2 * j + 2) % outer.length], outer[(2 * j + 3) % outer.length]];
    k.face([[a[0], top + 0.04, a[1]], [b[0], top + 0.04, b[1]], [ob[0], top + 0.06, ob[1]], [oa[0], top + 0.06, oa[1]]], [0, 1, 0], st.cope, K.METAL);
    k.face([[oa[0], top - 0.16, oa[1]], [ob[0], top - 0.16, ob[1]], [ob[0], top + 0.06, ob[1]], [oa[0], top + 0.06, oa[1]]], [ed.n[0], 0, ed.n[1]], st.cope, K.METAL); } }
  roofKit(k, inner, roofY, H, e, sd);
}

// shop glazing between s0 and s1 (recessed 0.15 m into the wall), door centre at `door` (along the edge) or none
function shopfront(k, ed, s0, s1, gy, gt, door) {
  k.wall(ed, s0, s1, gy - 1.5, gy + 0.06, 0, 0x8e8d89, K.CONCRETE);
  k.wall(ed, s0, s1, gy + 0.06, gy + gt, -0.15, GLASS, K.SHOP, door >= 0 ? door : -1);
  for (const s of [s0, s1]) k.face([k.at(ed, s, 0, gy + 0.06), k.at(ed, s, -0.15, gy + 0.06), k.at(ed, s, -0.15, gy + gt), k.at(ed, s, 0, gy + gt)], s === s0 ? [ed.d[0], 0, ed.d[1]] : [-ed.d[0], 0, -ed.d[1]], FRAME, K.METAL);
  k.face([k.at(ed, s0, 0, gy + gt), k.at(ed, s1, 0, gy + gt), k.at(ed, s1, -0.15, gy + gt), k.at(ed, s0, -0.15, gy + gt)], [0, -1, 0], FRAME, K.METAL);
}

// the entrance hall: stands proud of the wall and above the roof; glazed front with the doors, panels on the sides
function portal(k, ed, a, b, o, gy, top, st) {
  const d = o.d, ht = gy + o.h, gt = Math.min(ht - 1.6, gy + o.h * 0.78);
  k.box(ed, a, b, -0.5, d, gy - 1.5, ht, { front: st.fasc, side: st.fasc, top: 0xc5c8c9, back: st.fasc }, { front: K.CASSETTE, side: K.CASSETTE, top: K.MEMBRANE, back: K.CASSETTE }, 1.5, 'f');
  // front: plinth, the doors (shop glazing), curtain glazing above, a panel band at the top
  k.wall(ed, a, b, gy - 1.5, gy + 0.06, d, 0x8e8d89, K.CONCRETE);
  k.wall(ed, a, b, gy + 0.06, gy + 3.3, d - 0.2, GLASS, K.SHOP, (a + b) / 2);
  k.wall(ed, a, b, gy + 3.3, gt, d, GLASS, K.CURTAIN, 1.6);
  k.wall(ed, a, b, gt, ht, d, st.fasc, K.CASSETTE, 1.5);
  for (const s of [a, b]) k.face([k.at(ed, s, d, gy + 0.06), k.at(ed, s, d - 0.2, gy + 0.06), k.at(ed, s, d - 0.2, gy + 3.3), k.at(ed, s, d, gy + 3.3)], s === a ? [ed.d[0], 0, ed.d[1]] : [-ed.d[0], 0, -ed.d[1]], FRAME, K.METAL);
  k.face([k.at(ed, a, d, gy + 3.3), k.at(ed, b, d, gy + 3.3), k.at(ed, b, d - 0.2, gy + 3.3), k.at(ed, a, d - 0.2, gy + 3.3)], [0, -1, 0], FRAME, K.METAL);
  k.box(ed, a - 0.08, b + 0.08, -0.5, d + 0.08, ht, ht + 0.12, st.cope, K.METAL);
}

// the department store: tiled upper storeys over a glazed ground floor set back under them, a plant room on the roof
function deptWalls(k, E, P, gy, top, st, ctx) {
  const R = 1.6, gf = gy + 4.2;
  for (const ed of E) {
    const open = ed.score > 0.2 && ed.L > 6;
    k.wall(ed, 0, ed.L, open ? gf : gy + 0.5, top - st.fh, 0, st.clad, K.MASONRY, 0.3);
    k.wall(ed, 0, ed.L, top - st.fh, top, 0, st.fasc, K.CASSETTE, 1.4);
    if (!open) { k.wall(ed, 0, ed.L, gy - 1.5, gy + 0.5, 0, st.plinth, K.CONCRETE); continue; }
    k.face([k.at(ed, 0, 0, gf), k.at(ed, ed.L, 0, gf), k.at(ed, ed.L, -R, gf), k.at(ed, 0, -R, gf)], [0, -1, 0], 0xe4e3de, K.SOFFIT);
    k.wall(ed, 0, ed.L, gf - 0.5, gf, 0.0, 0xd9d9d4, K.CASSETTE, 1.4);
    shopfrontR(k, ed, 0.2, ed.L - 0.2, gy, gf - gy, R);
    const nc = Math.max(1, Math.round(ed.L / 6.5)); for (let j = 1; j < nc; j++) { const s = ed.L * j / nc; k.box(ed, s - 0.2, s + 0.2, -0.75, -0.35, gy - 0.5, gf, 0xd4d3cd, K.CONCRETE); }
  }
  void P; void ctx;
}
function shopfrontR(k, ed, s0, s1, gy, gt, R) {
  k.wall(ed, s0, s1, gy - 1.5, gy + 0.06, -R, 0x8e8d89, K.CONCRETE);
  k.wall(ed, s0, s1, gy + 0.06, gy + gt, -R, GLASS, K.SHOP, (s0 + s1) / 2);
}

// roof lights in rows, plant on the roof, the department store's plant room
function roofKit(k, ring, y, H, e, sd) {
  const b = bbox(ring), area = Math.abs(ringAreaF(ring)), inside = (x, z, m) => inRingF(ring, x, z) && inRingF(ring, x + m, z) && inRingF(ring, x - m, z) && inRingF(ring, x, z + m) && inRingF(ring, x, z - m);
  const F = { p: [0, 0], d: [1, 0], n: [0, 1] };
  if (e.style === 'dept') {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, hx = (b.x1 - b.x0) * 0.22, hz = (b.z1 - b.z0) * 0.22;
    if (inside(cx, cz, Math.max(hx, hz))) k.box(F, cx - hx, cx + hx, cz - hz, cz + hz, y, y + 3.2, { side: 0xcfd0cd, top: 0xa8abad }, { side: K.HPANEL, top: K.MEMBRANE }, 1.0);
    return;
  }
  // roof lights: domes in rows across the roof
  const step = 9 + 3 * sd, rows = 6 + 2 * fr(sd * 7);
  for (let x = b.x0 + 6; x < b.x1 - 5; x += step) for (let z = b.z0 + 6; z < b.z1 - 5; z += rows) {
    if (!inside(x, z, 3.5) || fr(Math.sin(x * 12.9 + z * 78.2) * 43758.5) < 0.15) continue;
    k.box(F, x - 0.8, x + 0.8, z - 0.8, z + 0.8, y, y + 0.35, { side: 0xb9bdc0, top: 0xdfe6ea }, { side: K.METAL, top: K.CURTAIN }, 3);
  }
  // plant: air handling units, a few fans
  const nu = Math.max(2, Math.round(area / 900)); let placed = 0;
  for (let t = 0; t < nu * 8 && placed < nu; t++) {
    const x = b.x0 + (b.x1 - b.x0) * fr(sd * 31.7 + t * 0.618), z = b.z0 + (b.z1 - b.z0) * fr(sd * 17.3 + t * 0.382), L = 3 + 3 * fr(t * 0.77 + sd), W = 1.6 + 0.8 * fr(t * 1.3);
    if (!inside(x, z, Math.max(L, W) / 2 + 2)) continue; placed++;
    k.box(F, x - L / 2, x + L / 2, z - W / 2, z + W / 2, y, y + 1.5 + 0.5 * fr(t * 2.1), { side: 0xa9adb0, top: 0x8e9295 }, { side: K.LOUVRE, top: K.METAL });
    for (let j = 0; j < Math.floor(L / 1.4); j++) { const fx = x - L / 2 + 0.7 + j * 1.4; k.drum(fx, z, 0.5, y + 1.5, y + 1.75 + 0.5 * fr(t * 2.1), 8, 0x3b3f43, K.METAL); }
  }
  void H;
}
function ringAreaF(r) { let a = 0; const n = r.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += r[2 * i] * r[2 * j + 1] - r[2 * j] * r[2 * i + 1]; } return a / 2; }

// ---------------------------------------------------------------- what stands outside
function extra(k, x, TH) {
  if (x.t === 'pylon') {
    const F = x.F, gy = TH(F.p[0] + F.d[0] * x.s + F.n[0] * x.o, F.p[1] + F.d[1] * x.s + F.n[1] * x.o), w = x.small ? 1.8 : 2.6, h = x.h;
    k.gy = gy; k.H = h;
    k.box(F, x.s - w / 2 - 0.2, x.s + w / 2 + 0.2, x.o - 0.6, x.o + 0.6, gy - 1, gy + 1.2, 0x8f8e8a, K.CONCRETE);
    k.box(F, x.s - w / 2, x.s + w / 2, x.o - 0.45, x.o + 0.45, gy + 1.2, gy + h, 0xb7bbbf, K.CASSETTE, 1.0);
    const n = x.small ? 3 : 9, ph = (h - 4.4) / n;
    for (let j = 0; j < n; j++) { const y0 = gy + 2.4 + j * ph, c = SIGN[(j * 3 + Math.floor(x.sd * 11)) % SIGN.length];
      for (const sgn of [1, -1]) k.box(F, x.s - w / 2 + 0.12, x.s + w / 2 - 0.12, sgn > 0 ? x.o + 0.45 : x.o - 0.5, sgn > 0 ? x.o + 0.5 : x.o - 0.45, y0 + 0.06, y0 + ph - 0.06, c, K.LIGHTBOX, 1, sgn > 0 ? 'b' : 'f'); }
    k.box(F, x.s - w / 2 - 0.1, x.s + w / 2 + 0.1, x.o - 0.55, x.o + 0.55, gy + h, gy + h + 1.8, 0xf2f1ec, K.LIGHTBOX);
  } else if (x.t === 'totem') {
    const F = x.F, gy = TH(F.p[0] + F.d[0] * x.s + F.n[0] * x.o, F.p[1] + F.d[1] * x.s + F.n[1] * x.o); k.gy = gy; k.H = 7;
    for (const s of [x.s - 1.0, x.s + 1.0]) k.box(F, s - 0.09, s + 0.09, x.o - 0.09, x.o + 0.09, gy - 0.5, gy + 4.4, 0x9a9fa3, K.METAL);
    k.box(F, x.s - 1.25, x.s + 1.25, x.o - 0.16, x.o + 0.16, gy + 4.4, gy + 6.1, { front: x.col, back: x.col, side: 0x9a9fa3, top: 0x9a9fa3, bottom: 0x9a9fa3 }, { front: K.LIGHTBOX, back: K.LIGHTBOX, side: K.METAL });
  } else if (x.t === 'trolley') {
    const F = x.F, gy = TH(F.p[0] + F.d[0] * x.s + F.n[0] * x.o, F.p[1] + F.d[1] * x.s + F.n[1] * x.o); k.gy = gy; k.H = 3;
    for (const [s, o] of [[-2.9, -1.1], [2.9, -1.1], [-2.9, 1.1], [2.9, 1.1]]) k.box(F, x.s + s - 0.05, x.s + s + 0.05, x.o + o - 0.05, x.o + o + 0.05, gy - 0.3, gy + 2.3, 0xa8adb1, K.METAL);
    k.box(F, x.s - 3.1, x.s + 3.1, x.o - 1.3, x.o + 1.3, gy + 2.3, gy + 2.4, { side: 0xa8adb1, top: 0x7d8186, bottom: 0xb9bdc0 }, K.METAL);
    for (const o of [-0.5, 0.5]) k.box(F, x.s - 2.6, x.s + 2.6, x.o + o - 0.26, x.o + o + 0.26, gy + 0.12, gy + 0.98, { side: 0x6c7175, top: 0x55595d, bottom: 0x2a2c2e }, { side: K.LOUVRE, top: K.LOUVRE, bottom: -2 }, 1, '');
  } else if (x.t === 'drum') {
    k.gy = x.y0; k.H = x.y1 - x.y0;
    k.drum(x.x, x.z, x.r, x.y0 - 1.5, x.y0 + 0.08, 16, 0x6c6862, K.CONCRETE);
    k.drum(x.x, x.z, x.r, x.y0 + 0.08, x.y1 - 1.2, 16, GLASS, K.CURTAIN, 1.5);
    k.drum(x.x, x.z, x.r + 0.06, x.y1 - 1.2, x.y1, 16, 0xb01e28, K.CASSETTE, 1.4);
    for (const f of [0.33, 0.66]) { const y = x.y0 + (x.y1 - x.y0 - 1.2) * f; k.drum(x.x, x.z, x.r + 0.08, y - 0.18, y + 0.18, 16, 0xb01e28, K.METAL); }
    const ring = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; ring.push(x.x + Math.cos(a) * (x.r + 0.06), x.z + Math.sin(a) * (x.r + 0.06)); } k.poly(ring, x.y1, 0x9fa3a6, K.MEMBRANE);
  } else if (x.t === 'lattice') {
    const F = x.F; k.gy = x.y0; k.H = x.h - x.y0;
    for (const s of [x.s - 3.6, x.s + 3.6]) k.box(F, s - 0.28, s + 0.28, x.o - 0.28, x.o + 0.28, x.y0, x.h, 0xb01e28, K.METAL);
    for (const y of [x.y0 + 3.2, x.y0 + 5.6, x.h - 0.5]) k.box(F, x.s - 3.4, x.s + 3.4, x.o - 0.14, x.o + 0.14, y - 0.14, y + 0.14, 0xb9bcbf, K.METAL);
    for (let j = 0; j < 5; j++) { const s = x.s - 3.0 + j * 1.5; k.box(F, s - 0.05, s + 0.05, x.o - 0.05, x.o + 0.05, x.y0 + 3.2, x.h - 0.5, 0xb9bcbf, K.METAL); }
  }
}

// ---------------------------------------------------------------- all of them
// entries: retailList() after city.js has matched them (hs: measured roof heights, hb: the list's height)
export function buildRetail(entries, TH, A, B, decode) {
  const k = new RK(), park = [], built = [];
  if (A) for (let i = 0; i < A.t.length; i++) { if (A.t[i] !== 21 && A.t[i] !== 22) continue; const r = decode(A.rings[i][0]), bb = bbox(r); if (entries.some((e) => bb.x1 > e.x0 - 80 && bb.x0 < e.x1 + 80 && bb.z1 > e.z0 - 80 && bb.z0 < e.z1 + 80)) park.push({ r, ...bb }); }
  if (B) for (let i = 0; i < B.kind.length; i++) { if (entries.some((e) => e.i === i)) continue; const r0 = B.rings[i][0]; const x = r0[0] / 10, z = r0[1] / 10; if (!entries.some((e) => x > e.x0 - 120 && x < e.x1 + 120 && z > e.z0 - 120 && z < e.z1 + 120)) continue; const r = decode(r0); built.push({ r, ...bbox(r) }); }
  const hit = (L, x, z) => L.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && inRingF(q.r, x, z));
  const ctx = { park: (x, z) => hit(park, x, z), built: (x, z) => hit(built, x, z), extras: [] };
  let n = 0;
  for (const e of entries) { try { buildOne(k, e, TH, ctx); n++; } catch (err) { console.error('retail failed', e.style, err); } }
  for (const x of ctx.extras) { try { extra(k, x, TH); } catch (err) { console.error('retail extra failed', x.t, err); } }
  return { geometry: k.pos.length ? k.geometry() : null, count: n };
}
