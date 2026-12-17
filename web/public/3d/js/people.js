// People (and dogs): lofted bodies with jointed limbs, animated in the vertex shader.
// One geometry per type; clothing colours, season (sleeves, coats, hats) and umbrellas are per-instance.
import * as THREE from 'three';
import { patch, ORDER } from './city.js';

export const SK = { HIP: 0.94, KNEE: 0.51, ANKLE: 0.085, SH: 1.46, EL: 1.165, WR: 0.89, NECK: 1.53 };
const { HIP, KNEE, ANKLE, SH, EL, WR, NECK } = SK;

// ---------------------------------------------------------------- mesh builder
// parts: 0 skin 1 top 2 bottom 3 hair 4 shoes 5 accessory 6 hat/scarf 7 dark 8 light metal
//        10 sleeve-or-skin 11 trouser-or-skin 12 coat tail (winter) 13 winter hat/scarf 14 umbrella 15 umbrella handle
//        16 eye white 17 mouth 18 eyebrow 19 shorts cuff (hidden in long trousers) 20 phone (shown on the phone only)
// bone:  [type * phaseSign, pivotY1, pivotY2]  type 0 body, 1 upper leg, 2 lower leg, 3 upper arm, 4 lower arm, 7 prop
export class MB {
  constructor(q = 1) { this.pos = []; this.idx = []; this.part = []; this.bone = []; this.q = q; }
  _v(x, y, z, part, bone) { this.pos.push(x, y, z); this.part.push(part); this.bone.push(bone[0], bone[1], bone[2]); return this.part.length - 1; }
  // rings: [{c:[x,y,z], u:[..], v:[..]}] ; point = c + u cos a + v sin a
  tube(rings, part, bone = [0, 0, 0], { seg = 12, cap0 = true, cap1 = true, sub = true } = {}) {
    if (this.q > 1) {
      seg = Math.max(5, Math.round(seg * this.q / 2) * 2);
      if (sub && rings.length >= 3) {       // Catmull-Rom between the given rings: rounded limbs instead of cones
        const out = [], n = rings.length, cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
        for (let i = 0; i < n - 1; i++) {
          const r0 = rings[Math.max(0, i - 1)], r1 = rings[i], r2 = rings[i + 1], r3 = rings[Math.min(n - 1, i + 2)];
          for (let k = 0; k < 3; k++) { const t = k / 3, o = {}; for (const key of ['c', 'u', 'v']) o[key] = [0, 1, 2].map(j => cr(r0[key][j], r1[key][j], r2[key][j], r3[key][j], t)); out.push(o); }
        }
        out.push(rings[n - 1]); rings = out;
      }
    }
    const base = this.part.length;
    for (const r of rings) for (let k = 0; k < seg; k++) {
      const a = k / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      this._v(r.c[0] + r.u[0] * ca + r.v[0] * sa, r.c[1] + r.u[1] * ca + r.v[1] * sa, r.c[2] + r.u[2] * ca + r.v[2] * sa, part, bone);
    }
    for (let j = 0; j < rings.length - 1; j++) for (let k = 0; k < seg; k++) {
      const a = base + j * seg + k, b = base + j * seg + (k + 1) % seg, c = base + (j + 1) * seg + (k + 1) % seg, d = base + (j + 1) * seg + k;
      this.idx.push(a, b, c, a, c, d);
    }
    const cap = (j, flip) => {
      const r = rings[j]; const ci = this._v(r.c[0], r.c[1], r.c[2], part, bone);
      // duplicate ring so the cap shades flat-ish
      const rb = this.part.length;
      for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; this._v(r.c[0] + r.u[0] * Math.cos(a) + r.v[0] * Math.sin(a), r.c[1] + r.u[1] * Math.cos(a) + r.v[1] * Math.sin(a), r.c[2] + r.u[2] * Math.cos(a) + r.v[2] * Math.sin(a), part, bone); }
      for (let k = 0; k < seg; k++) { const a = rb + k, b = rb + (k + 1) % seg; if (flip) this.idx.push(ci, b, a); else this.idx.push(ci, a, b); }
    };
    if (cap0) cap(0, true); if (cap1) cap(rings.length - 1, false);
    return this;
  }
  // vertical loft: rings [{y, cx, cz, rx, rz}] listed top to bottom
  tubeY(rings, part, bone, opt) {
    return this.tube(rings.map(r => ({ c: [r.cx || 0, r.y, r.cz || 0], u: [r.rx, 0, 0], v: [0, 0, (r.rz ?? r.rx)] })), part, bone, opt);
  }
  // loft along z: rings [{z, cx, cy, rx, ry}] listed back to front
  tubeZ(rings, part, bone, opt) {
    return this.tube(rings.map(r => ({ c: [r.cx || 0, r.cy, r.z], u: [r.rx, 0, 0], v: [0, r.ry ?? r.rx, 0] })), part, bone, opt);
  }
  cyl(p0, p1, r0, r1, part, bone, seg = 6) {
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]; const L = Math.hypot(...d) || 1; const n = d.map(v => v / L);
    const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]]; const ul = Math.hypot(...u); u = u.map(v => v / ul);
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    return this.tube([{ c: p0, u: u.map(x => x * r0), v: v.map(x => x * r0) }, { c: p1, u: u.map(x => x * r1), v: v.map(x => x * r1) }], part, bone, { seg });
  }
  ellipsoid(c, r, part, bone, { seg = 12, rings = 7, y0 = -1, y1 = 1, fn = null } = {}) {
    if (this.q > 1) rings = Math.round(rings * 1.5);
    const rs = [];
    for (let j = 0; j <= rings; j++) {
      const t = y1 + (y0 - y1) * j / rings; const s = Math.sqrt(Math.max(0, 1 - t * t));
      let rx = r[0] * s, rz = r[2] * s, cz = c[2], cy = c[1] + r[1] * t;
      if (fn) { const o = fn(t); rx *= o.sx ?? 1; rz *= o.sz ?? 1; cz += o.dz ?? 0; }
      rs.push({ c: [c[0], cy, cz], u: [Math.max(rx, 1e-4), 0, 0], v: [0, 0, Math.max(rz, 1e-4)] });
    }
    return this.tube(rs, part, bone, { seg, cap0: y1 < 0.999, cap1: y0 > -0.999, sub: false });
  }
  box(c, s, part, bone, yaw = 0) {
    const [hx, hy, hz] = [s[0] / 2, s[1] / 2, s[2] / 2]; const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, 1], [-1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
    for (const [n, a, b] of F) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
        const x = (n[0] + a[0] * i + b[0] * j) * hx, y = (n[1] + a[1] * i + b[1] * j) * hy, z = (n[2] + a[2] * i + b[2] * j) * hz;
        return this._v(c[0] + x * cs + z * sn, c[1] + y, c[2] - x * sn + z * cs, part, bone);
      });
      // orient outward
      const P = (i) => [this.pos[3 * q[i]], this.pos[3 * q[i] + 1], this.pos[3 * q[i] + 2]];
      const p0 = P(0), p1 = P(1), p2 = P(2); const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const out = cr[0] * (p0[0] - c[0]) + cr[1] * (p0[1] - c[1]) + cr[2] * (p0[2] - c[2]);
      if (out >= 0) this.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else this.idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
    return this;
  }
  // rotate vertices added since `from` about the y axis / translate
  xform(from, { yaw = 0, t = [0, 0, 0] }) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    for (let i = from; i < this.part.length; i++) { const x = this.pos[3 * i], z = this.pos[3 * i + 2]; this.pos[3 * i] = x * cs + z * sn + t[0]; this.pos[3 * i + 1] += t[1]; this.pos[3 * i + 2] = -x * sn + z * cs + t[2]; }
  }
  get count() { return this.part.length; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('aBone', new THREE.Float32BufferAttribute(this.bone, 3));
    // how much of the knee / elbow bend a vertex takes: half at the joint, fading over 6.5 cm each way, so that the limb bends
    // instead of breaking into two rigid tubes
    const W = new Float32Array(this.part.length), ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let i = 0; i < W.length; i++) {
      const bt = Math.abs(this.bone[3 * i]), y = this.pos[3 * i + 1], pz = this.bone[3 * i + 2];
      W[i] = (bt > 0.5 && bt < 1.5) || (bt > 2.5 && bt < 3.5) ? 0.5 * ss(pz + 0.065, pz, y) : (bt > 1.5 && bt < 2.5) || (bt > 3.5 && bt < 4.5) ? 1 - 0.5 * ss(pz - 0.065, pz, y) : 1;
    }
    g.setAttribute('aW', new THREE.BufferAttribute(W, 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    // make faces point outward where a primitive came out inside-out (normal vs. offset from primitive not known): fix by signed volume
    return g;
  }
}
// tubes are wound so that normals point outward for rings listed top->bottom (tubeY) / back->front (tubeZ)

// ---------------------------------------------------------------- humans
export function buildHuman(o = {}, lod = 1) {
  const hi = lod === 0, m = new MB(hi ? 1.5 : 1);
  const f = o.sex === 'f', kid = !!o.kid, B = o.build ?? 1, hs = o.head ?? (kid ? 1.2 : 1.05);
  const lw = (kid ? 1.12 : 1) * (0.94 + 0.06 * B);              // limb thickness
  const skirt = o.bottom === 'skirt' || o.bottom === 'dress';
  const hipW = (f ? 0.172 : 0.165) * B, waistW = (f ? 0.128 : 0.15) * B, chestW = (f ? 0.158 : 0.178) * B, shW = (f ? 0.168 : 0.192) * (0.6 + 0.4 * B);
  // legs
  for (const sd of [1, -1]) {
    const x = sd * (f ? 0.083 : 0.09) * (0.8 + 0.2 * B);
    const upPart = skirt ? 11 : 2;
    m.tubeY([{ y: HIP + 0.03, cx: x, rx: 0.092 * lw * B, rz: 0.1 * lw * B }, { y: HIP - 0.1, cx: x, rx: 0.09 * lw * B, rz: 0.098 * lw }, { y: 0.74, cx: x, rx: 0.08 * lw, rz: 0.086 * lw }], upPart, [sd, HIP, KNEE], { cap1: false, seg: hi ? 14 : 12 });
    // shorts: the hem stands off the thigh as a loose cuff with a turned-in lining; hidden on instances in long trousers
    if (!skirt) { m.tubeY([{ y: 0.83, cx: x, rx: 0.087 * lw * B, rz: 0.093 * lw }, { y: 0.78, cx: x + sd * 0.002, rx: 0.094 * lw * B, rz: 0.099 * lw, cz: -0.002 }, { y: 0.735, cx: x + sd * 0.004, rx: 0.1 * lw * B, rz: 0.105 * lw, cz: -0.004 }], 19, [sd, HIP, KNEE], { cap0: false, cap1: false, seg: hi ? 14 : 12 });
      m.tubeY([{ y: 0.735, cx: x + sd * 0.004, rx: 0.097 * lw * B, rz: 0.102 * lw, cz: -0.004 }, { y: 0.77, cx: x + sd * 0.002, rx: 0.086 * lw * B, rz: 0.091 * lw }], 19, [sd, HIP, KNEE], { cap0: false, cap1: false, seg: hi ? 14 : 12 }); }   // rings bottom->top: faces inward
    m.tubeY([{ y: 0.743, cx: x, rx: 0.075 * lw, rz: 0.082 * lw }, { y: KNEE + 0.1, cx: x, rx: 0.063 * lw, rz: 0.069 * lw }, { y: KNEE, cx: x, rx: 0.055 * lw, rz: 0.059 * lw, cz: 0.004 }], 11, [sd, HIP, KNEE], { cap0: false, seg: hi ? 14 : 12 });
    m.tubeY([{ y: KNEE + 0.012, cx: x, rx: 0.054 * lw, rz: 0.058 * lw, cz: 0.004 }, { y: KNEE - 0.09, cx: x, rx: 0.056 * lw, rz: 0.064 * lw, cz: -0.012 }, { y: KNEE - 0.2, cx: x, rx: 0.05 * lw, rz: 0.055 * lw, cz: -0.009 }, { y: ANKLE + 0.11, cx: x, rx: 0.043 * lw, rz: 0.047 * lw, cz: -0.004 }, { y: ANKLE - 0.01, cx: x, rx: 0.044 * lw, rz: 0.049 * lw }], 11, [2 * sd, HIP, KNEE], { seg: hi ? 14 : 12 });
    m.tubeZ([{ z: -0.075, cx: x, cy: 0.05, rx: 0.038, ry: 0.05 }, { z: -0.01, cx: x, cy: 0.055, rx: 0.046, ry: 0.055 }, { z: 0.09, cx: x, cy: 0.042, rx: 0.049, ry: 0.042 }, { z: 0.17, cx: x, cy: 0.03, rx: 0.042, ry: 0.03 }, { z: 0.19, cx: x, cy: 0.022, rx: 0.028, ry: 0.02 }], 4, [2 * sd, HIP, KNEE], { seg: 8 });
    if (hi) m.tubeZ([{ z: -0.08, cx: x, cy: 0.009, rx: 0.04, ry: 0.011 }, { z: -0.01, cx: x, cy: 0.009, rx: 0.049, ry: 0.011 }, { z: 0.09, cx: x, cy: 0.009, rx: 0.052, ry: 0.011 }, { z: 0.175, cx: x, cy: 0.009, rx: 0.045, ry: 0.011 }, { z: 0.196, cx: x, cy: 0.009, rx: 0.03, ry: 0.011 }], 7, [2 * sd, HIP, KNEE], { seg: 8, sub: false });
  }
  // hips and torso
  m.tubeY([{ y: 1.03, rx: waistW * 1.02, rz: 0.1 * B }, { y: 0.95, rx: hipW, rz: 0.112 * B, cz: -0.005 }, { y: 0.86, rx: hipW * 0.93, rz: 0.105 * B }, { y: 0.8, rx: hipW * 0.5, rz: 0.07 }], skirt && o.bottom === 'dress' ? 1 : 2, [0, 0, 0], { seg: 12, cap0: false });
  // the shirt: the trapezius slopes from the neck into a shoulder cap that covers the top of the arm (no ball joints),
  // the chest forward of a flat back, a little ease at the waist, the hem standing off the hips
  m.tubeY([{ y: 1.515, rx: 0.074, rz: 0.066, cz: -0.012 }, { y: 1.502, rx: 0.105 * (0.8 + 0.2 * B), rz: 0.074, cz: -0.014 }, { y: 1.476, rx: shW * 0.8, rz: 0.084 * B, cz: -0.012 }, { y: 1.446, rx: shW + 0.006, rz: 0.096 * B, cz: -0.008 }, { y: 1.41, rx: shW + 0.02, rz: 0.106 * B, cz: -0.005 }, { y: 1.36, rx: shW + 0.016, rz: 0.116 * B, cz: f ? 0.008 : 0.004 },
    { y: 1.29, rx: chestW + 0.012, rz: (f ? 0.128 : 0.121) * B, cz: f ? 0.016 : 0.008 }, { y: 1.15, rx: (waistW + chestW) / 2 + 0.012, rz: 0.11 * B + (o.belly || 0), cz: 0.004 + (o.belly || 0) * 0.8 }, { y: 1.02, rx: waistW * 1.06 + 0.012, rz: 0.108 * B + (o.belly || 0) * 0.6, cz: (o.belly || 0) * 0.5 },
    { y: 0.935, rx: hipW * 1.1 + 0.02, rz: 0.13 * B + 0.01 + (o.belly || 0) * 0.3, cz: (o.belly || 0) * 0.2 }], 1, [0, 0, 0], { seg: hi ? 18 : 12, cap1: false });
  if (o.vest) m.tubeY([{ y: 1.455, rx: shW * 0.84 + 0.012, rz: 0.098 * B + 0.012, cz: -0.008 }, { y: 1.41, rx: shW + 0.014, rz: 0.108 * B + 0.013, cz: -0.005 }, { y: 1.36, rx: shW + 0.026, rz: 0.118 * B + 0.013, cz: f ? 0.008 : 0.004 },
    { y: 1.29, rx: chestW + 0.026, rz: (f ? 0.128 : 0.121) * B + 0.014, cz: f ? 0.016 : 0.008 }, { y: 1.15, rx: (waistW + chestW) / 2 + 0.027, rz: 0.11 * B + (o.belly || 0) + 0.014, cz: 0.004 + (o.belly || 0) * 0.8 },
    { y: 1.0, rx: waistW * 1.06 + 0.032, rz: 0.108 * B + (o.belly || 0) * 0.6 + 0.017, cz: (o.belly || 0) * 0.5 }], 22, [0, 0, 0], { seg: hi ? 18 : 12, cap0: false, cap1: false });   // the high-visibility vest
  if (o.gun) { m.box([hipW + 0.02, 0.93, 0.0], [0.04, 0.13, 0.07], 7, [0, 0, 0]); m.box([0, 1.0, 0.0], [waistW * 2.1 + 0.04, 0.04, 0.24 * B], 7, [0, 0, 0]); }   // holster on the belt
  if (hi && o.bottom !== 'dress') m.tubeY([{ y: 1.522, rx: 0.068, rz: 0.06, cz: -0.012 }, { y: 1.508, rx: 0.08, rz: 0.07, cz: -0.012 }], 1, [0, 0, 0], { seg: 14, cap0: false, cap1: false });     // the rolled edge of the neckline
  // neck, head
  m.tubeY([{ y: 1.6, rx: (f ? 0.046 : 0.052), rz: 0.054, cz: 0.004 }, { y: 1.535, rx: (f ? 0.052 : 0.059), rz: 0.058, cz: -0.004 }, { y: 1.48, rx: 0.066, rz: 0.06, cz: -0.012 }], 0, [0, 0, 0], { seg: hi ? 12 : 8, cap0: false, cap1: false });
  const hy = 1.665 + (hs - 1) * 0.1, hc = [0, hy, 0.012];
  m.ellipsoid(hc, [0.077 * hs, 0.108 * hs, 0.093 * hs], 0, [0, 0, 0], { seg: 16, rings: 10, fn: (t) => (t < -0.2 ? { sx: 1 + 0.42 * (t + 0.2), sz: 1 + 0.2 * (t + 0.2), dz: -0.012 * (t + 0.2) } : {}) });
  if (!hi) {
    m.ellipsoid([0, hy - 0.012 * hs, 0.1 * hs], [0.014, 0.024, 0.02], 0, [0, 0, 0], { seg: 6, rings: 3 });           // nose
    for (const sd of [1, -1]) m.ellipsoid([sd * 0.03 * hs, hy + 0.012 * hs, 0.09 * hs], [0.009, 0.0045, 0.005], 7, [0, 0, 0], { seg: 6, rings: 2 }); // eyes
  } else {
    // depth of the face surface at (x, y)
    const face = (x, y) => { const t = (y - hy) / (0.108 * hs), k = t < -0.2 ? t + 0.2 : 0, sq = Math.sqrt(Math.max(0, 1 - t * t)), rx = 0.077 * hs * sq * (1 + 0.42 * k), rz = 0.093 * hs * sq * (1 + 0.2 * k); return 0.012 - 0.012 * k + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)); };
    const B0 = [0, 0, 0];
    // the nose: a ridge from between the eyes to a tip and the wings beside it; then the chin
    const nz = (y) => face(0, y);
    m.tubeY([{ y: hy + 0.01 * hs, rx: 0.0058 * hs, rz: 0.006, cz: nz(hy + 0.01 * hs) - 0.003 }, { y: hy - 0.01 * hs, rx: 0.0068 * hs, rz: 0.0075, cz: nz(hy - 0.01 * hs) + 0.0035 * hs },
      { y: hy - 0.029 * hs, rx: 0.0098 * hs, rz: 0.0085, cz: nz(hy - 0.029 * hs) + 0.0078 * hs }, { y: hy - 0.039 * hs, rx: 0.0115 * hs, rz: 0.007, cz: nz(hy - 0.039 * hs) + 0.0055 * hs }], 0, B0, { seg: 8 });
    for (const sd of [1, -1]) m.ellipsoid([sd * 0.0105 * hs, hy - 0.035 * hs, nz(hy - 0.035 * hs) + 0.001], [0.0068 * hs, 0.0062 * hs, 0.0072], 0, B0, { seg: 6, rings: 3 });   // wings
    m.ellipsoid([0, hy - 0.09 * hs, nz(hy - 0.09 * hs) - 0.0062], [(f ? 0.025 : 0.03) * hs, 0.02 * hs, 0.0085], 0, B0, { seg: 8, rings: 4 });                       // chin
    for (const sd of [1, -1]) {
      const ex = sd * 0.031 * hs, ey = hy + 0.013 * hs, ez = face(ex, ey);
      m.ellipsoid([ex, ey, ez - 0.004], [0.0122 * hs, 0.006 * hs, 0.0058], 16, B0, { seg: 8, rings: 3 });                                          // eye white
      m.ellipsoid([ex, ey - 0.0004, ez - 0.0001], [0.0052 * hs, 0.0054 * hs, 0.0027], 7, B0, { seg: 6, rings: 3 });                                // iris
      m.ellipsoid([ex, ey + 0.0042 * hs, ez - 0.0019], [0.0136 * hs, 0.0046 * hs, 0.0064], 0, B0, { seg: 8, rings: 3, y0: -0.1 });                  // upper lid
      m.ellipsoid([ex, ey - 0.0066 * hs, ez - 0.0034], [0.0126 * hs, 0.0026 * hs, 0.0052], 0, B0, { seg: 8, rings: 2, y1: 0.2 });                     // lower lid
      m.ellipsoid([ex, ey + 0.0185 * hs, face(ex, ey + 0.0185 * hs) - 0.002], [0.0165 * hs, 0.0036 * hs, 0.0055], 18, B0, { seg: 6, rings: 3 });  // eyebrow
      m.ellipsoid([sd * 0.0765 * hs, hy - 0.006 * hs, 0.002], [0.0095 * hs, 0.027 * hs, 0.017 * hs], 0, B0, { seg: 6, rings: 4 });                   // ear
    }
    const my = hy - 0.056 * hs, mw = (f ? 0.019 : 0.021) * hs, lip = (x, dy) => [x, my + dy, face(x, my + dy) - 0.0012];
    for (const sd of [1, -1]) { m.cyl(lip(0, 0.0012), lip(sd * mw * 0.55, 0.0012), 0.0032 * hs, 0.0028 * hs, 17, B0, 5); m.cyl(lip(sd * mw * 0.55, 0.0012), lip(sd * mw, 0.0016), 0.0028 * hs, 0.0014 * hs, 17, B0, 5); }   // upper lip
    m.ellipsoid([0, my - 0.0045 * hs, face(0, my - 0.0045 * hs) - 0.0028], [mw * 0.62, (f ? 0.0046 : 0.0038) * hs, 0.0052], 17, B0, { seg: 8, rings: 3 });             // lower lip
  }
  // hair and headwear
  const hair = o.hair || 'short', HR = [0.085 * hs, 0.112 * hs, 0.102 * hs], hairFrom = m.count;
  if (hair !== 'bald' && hair !== 'scarf') m.ellipsoid([0, hy + 0.014, -0.005], HR, 3, [0, 0, 0], { seg: 12, rings: 5, y0: 0.18, fn: (t) => { const e = Math.max(0, Math.min(1, (0.45 - t) / 0.27)); return { sx: 1 - 0.07 * e, sz: 1 - 0.16 * e, dz: -0.004 * (1 - t) + 0.008 * e }; } });
  const fullBack = hair === 'long' || hair === 'bob' || hair === 'bun' || hair === 'pony';   // short hair lies close at the nape
  if (hair !== 'scarf') m.ellipsoid([0, hy - (fullBack ? 0.012 : 0.004), (fullBack ? -0.03 : -0.019) * hs], fullBack ? [0.08 * hs, 0.085 * hs, 0.072 * hs] : [0.078 * hs, 0.09 * hs, 0.071 * hs], 3, [0, 0, 0], { seg: 10, rings: 5 });
  if (hair === 'long') m.tubeY([{ y: hy + 0.075, rx: 0.068 * hs, rz: 0.048, cz: -0.046 }, { y: hy + 0.02, rx: 0.088 * hs, rz: 0.06, cz: -0.055 }, { y: 1.52, rx: 0.095, rz: 0.05, cz: -0.07 }, { y: 1.38, rx: 0.085, rz: 0.03, cz: -0.095 }, { y: 1.3, rx: 0.05, rz: 0.015, cz: -0.1 }], 3, [0, 0, 0], { seg: 10 });
  if (hair === 'bob') m.tubeY([{ y: hy + 0.07, rx: 0.074 * hs, rz: 0.066, cz: -0.03 }, { y: hy + 0.02, rx: 0.09 * hs, rz: 0.077, cz: -0.03 }, { y: 1.57, rx: 0.098, rz: 0.08, cz: -0.035 }, { y: 1.53, rx: 0.09, rz: 0.07, cz: -0.04 }], 3, [0, 0, 0], { seg: 10 });
  if (hair === 'pony') m.cyl([0, hy + 0.04, -0.095 * hs], [0, hy - 0.16, -0.15], 0.034, 0.012, 3, [0, 0, 0]);
  if (hair === 'bun') m.ellipsoid([0, hy + 0.07, -0.085 * hs], [0.044, 0.04, 0.044], 3, [0, 0, 0], { seg: 8, rings: 4 });
  if (hair === 'scarf') { m.ellipsoid([0, hy + 0.004, -0.02], [0.09, 0.118, 0.1], 6, [0, 0, 0], { seg: 12, rings: 7 }); m.ellipsoid([0, hy - 0.115, 0.06], [0.03, 0.022, 0.025], 6, [0, 0, 0], { seg: 6, rings: 3 }); }
  if (o.hat === 'cap') { m.ellipsoid([0, hy + 0.022 * hs, -0.002], [0.091 * hs, 0.112 * hs, 0.107 * hs], 6, [0, 0, 0], { seg: 12, rings: 4, y0: 0.3 }); m.box([0, hy + 0.062 * hs, 0.128 * hs], [0.135, 0.01, 0.09], 6, [0, 0, 0]); }
  if (o.hat === 'flat') { m.ellipsoid([0, hy + 0.078 * hs, 0.01], [0.099 * hs, 0.062 * hs, 0.116 * hs], 6, [0, 0, 0], { seg: 12, rings: 4, y0: 0 }); m.box([0, hy + 0.08 * hs, 0.125 * hs], [0.125, 0.01, 0.05], 6, [0, 0, 0]); }
  if (o.hat === 'police') {        // a peaked cap: the crown flat on top, a band round the head, a black peak
    m.tubeY([{ y: hy + 0.138 * hs, rx: 0.098 * hs, rz: 0.112 * hs, cz: 0.006 }, { y: hy + 0.112 * hs, rx: 0.094 * hs, rz: 0.106 * hs, cz: 0.002 }, { y: hy + 0.058 * hs, rx: 0.089 * hs, rz: 0.1 * hs, cz: -0.004 }], 21, [0, 0, 0], { seg: hi ? 16 : 12 });
    m.box([0, hy + 0.06 * hs, 0.112 * hs], [0.145, 0.01, 0.06], 7, [0, 0, 0]);
  }
  if (o.hat === 'fire') {          // a firefighter's helmet (signal yellow), its rim, a neck flap
    m.ellipsoid([0, hy + 0.035 * hs, -0.008], [0.106 * hs, 0.122 * hs, 0.128 * hs], 24, [0, 0, 0], { seg: hi ? 16 : 12, rings: 6, y0: 0 });
    m.tubeY([{ y: hy + 0.04 * hs, rx: 0.11 * hs, rz: 0.134 * hs, cz: -0.01 }, { y: hy + 0.022 * hs, rx: 0.117 * hs, rz: 0.142 * hs, cz: -0.013 }], 24, [0, 0, 0], { seg: hi ? 16 : 12 });
    m.tubeY([{ y: hy + 0.03 * hs, rx: 0.1 * hs, rz: 0.07, cz: -0.06 }, { y: hy - 0.08 * hs, rx: 0.105 * hs, rz: 0.075, cz: -0.075 }], 7, [0, 0, 0], { seg: 10, cap0: false });
  }
  if (o.hat === 'helmet') m.ellipsoid([0, hy + 0.03 * hs, -0.005], [0.099 * hs, 0.106 * hs, 0.121 * hs], 6, [0, 0, 0], { seg: 12, rings: 5, y0: 0.05 });
  m.ellipsoid([0, hy + 0.02, -0.005], [0.091 * hs, 0.118 * hs, 0.107 * hs], 13, [0, 0, 0], { seg: 12, rings: 5, y0: 0.22 });   // winter beanie
  m.tubeY([{ y: 1.585, rx: 0.07, rz: 0.075 }, { y: 1.55, rx: 0.082, rz: 0.086 }, { y: 1.5, rx: 0.08, rz: 0.084 }], 13, [0, 0, 0], { seg: 10, cap0: false, cap1: false }); // winter scarf
  // hair is not a helmet: push its vertices in and out in locks, so that the outline is uneven and the strands catch the light
  if (hair !== 'bald' && hair !== 'scarf') {
    const ch = [0, hy + 0.01, -0.012], sdh = (o.seed ?? (f ? 2.3 : 5.1)) + hs * 3;
    for (let i = hairFrom; i < m.count; i++) {
      if (m.part[i] !== 3) continue; const px = m.pos[3 * i] - ch[0], py = m.pos[3 * i + 1] - ch[1], pz = m.pos[3 * i + 2] - ch[2], r = Math.hypot(px, py, pz) || 1;
      const th = Math.atan2(px, pz), ph = Math.acos(Math.max(-1, Math.min(1, py / r)));
      let n = 0.5 * Math.sin(th * 9 + ph * 3 + sdh) + 0.3 * Math.sin(th * 17 - ph * 7 + sdh * 2.3) + 0.2 * Math.sin(th * 31 + ph * 13);
      n *= (hair === 'short' ? 0.0035 : 0.007) * (0.4 + 0.6 * Math.min(1, ph / 1.2));
      if (o.hat && py > 0.03) n = Math.min(n, 0);   // under a hat the hair only lies flat
      m.pos[3 * i] += px / r * n; m.pos[3 * i + 1] += py / r * n * 0.5; m.pos[3 * i + 2] += pz / r * n;
    }
  }
  // arms
  for (const sd of [1, -1]) {
    const x = sd * (shW + 0.002);
    m.tubeY([{ y: SH + 0.0, cx: x - sd * 0.03, rx: 0.03 * lw, rz: 0.036 * lw }, { y: SH - 0.025, cx: x - sd * 0.008, rx: 0.05 * lw, rz: 0.056 * lw }, { y: SH - 0.075, cx: x, rx: 0.049 * lw * B, rz: 0.054 * lw * B, cz: 0.002 }, { y: SH - 0.13, cx: x, rx: 0.045 * lw * B, rz: 0.05 * lw * B, cz: 0.005 }, { y: 1.3, cx: x, rx: 0.039 * lw, rz: 0.043 * lw, cz: 0.002 }], 1, [3 * sd, SH, EL], { seg: hi ? 14 : 10, cap0: false, cap1: false });
    m.tubeY([{ y: 1.3, cx: x, rx: 0.039 * lw, rz: 0.043 * lw, cz: 0.002 }, { y: EL + 0.03, cx: x, rx: 0.035 * lw, rz: 0.038 * lw }, { y: EL, cx: x, rx: 0.034 * lw, rz: 0.037 * lw, cz: -0.003 }], 10, [3 * sd, SH, EL], { seg: hi ? 14 : 10, cap0: false, cap1: false });
    m.tubeY([{ y: EL + 0.012, cx: x, rx: 0.034 * lw, rz: 0.037 * lw, cz: -0.003 }, { y: EL - 0.06, cx: x, rx: 0.036 * lw, rz: 0.038 * lw, cz: 0.002 }, { y: EL - 0.15, cx: x, rx: 0.031 * lw, rz: 0.033 * lw }, { y: WR, cx: x, rx: 0.024 * lw, rz: 0.029 * lw }], 10, [4 * sd, SH, EL], { seg: hi ? 14 : 10 });
    if (sd > 0) m.box([x - 0.022, WR - 0.075, 0.02], [0.011, 0.14, 0.07], 20, [4, SH, EL]);     // a phone, shown only in the pose on the phone
    // a pistol (aiming, pose 12) or the branch pipe of a hose (pose 13) in the right hand: in the hanging arm the barrel points
    // down and the grip back, so that with the arm raised forward the barrel points ahead and the grip down
    if (sd > 0 && o.gun) { m.box([x - 0.004, WR - 0.13, 0.012], [0.026, 0.15, 0.032], 23, [4, SH, EL]); m.box([x - 0.004, WR - 0.075, -0.03], [0.024, 0.03, 0.075], 23, [4, SH, EL]); }
    if (sd > 0 && o.nozzle) { m.cyl([x - 0.004, WR - 0.06, 0.01], [x - 0.004, WR - 0.36, 0.01], 0.028, 0.02, 23, [4, SH, EL], 8); m.cyl([x - 0.004, WR - 0.06, 0.01], [x - 0.004, WR + 0.12, -0.06], 0.03, 0.03, 23, [4, SH, EL], 8); }
    if (!hi) m.ellipsoid([x - sd * 0.003, WR - 0.072, 0.008], [0.022, 0.08, 0.044], 0, [4 * sd, SH, EL], { seg: 6, rings: 4 });
    else {
      const HB = [4 * sd, SH, EL], k = (kid ? 1.08 : (f ? 0.92 : 1)) * 1.1, hx = x - sd * 0.002;
      // a relaxed hand: a flat palm facing the thigh, four fingers that curl a little towards it, the thumb in front
      m.ellipsoid([hx, WR - 0.044 * k, 0.006], [0.0135 * k, 0.05 * k, 0.04 * k], 0, HB, { seg: 10, rings: 5 });                     // palm
      m.ellipsoid([hx + sd * 0.004, WR - 0.06 * k, 0.004], [0.006 * k, 0.03 * k, 0.03 * k], 0, HB, { seg: 6, rings: 3 });             // back of the hand
      const FZ = [0.027, 0.009, -0.008, -0.024], FL = [0.072, 0.08, 0.076, 0.06], FR = [0.0085, 0.0088, 0.0083, 0.0072];
      for (let i = 0; i < 4; i++) {
        const z0 = 0.006 + FZ[i] * k, y0 = WR - 0.086 * k, L = FL[i] * k, r = FR[i] * k, cu = f ? 0.8 : 1;
        const p1 = [hx + sd * 0.001, y0 - L * 0.5, z0 + 0.001], p2 = [hx - sd * 0.011 * k * cu, y0 - L * 0.94, z0];
        m.cyl([hx + sd * 0.002, y0 + 0.012 * k, z0], p1, r * 1.05, r, 0, HB, 5);
        m.cyl(p1, p2, r, r * 0.78, 0, HB, 5);
      }
      m.cyl([hx - sd * 0.006, WR - 0.022 * k, 0.026 * k], [hx - sd * 0.014, WR - 0.064 * k, 0.046 * k], 0.0115 * k, 0.0095 * k, 0, HB, 6);  // thumb
      m.cyl([hx - sd * 0.014, WR - 0.064 * k, 0.046 * k], [hx - sd * 0.02, WR - 0.094 * k, 0.05 * k], 0.0095 * k, 0.0072 * k, 0, HB, 5);
    }
  }
  // clothing shapes
  if (skirt) { const hem = o.hem ?? 0.52; m.tubeY([{ y: 1.035, rx: waistW * 1.05, rz: 0.105 * B }, { y: 0.9, rx: hipW * 1.06, rz: 0.125 * B }, { y: hem, rx: hipW * 1.06 + (0.9 - hem) * 0.14, rz: 0.125 + (0.9 - hem) * 0.2 }], o.bottom === 'dress' ? 1 : 2, [0, 0, 0], { seg: 12, cap0: false, cap1: false }); }
  { const hem = o.coat ?? (f ? 0.6 : 0.72); m.tubeY([{ y: 1.04, rx: waistW * 1.07, rz: 0.108 * B + (o.belly || 0) * 0.6, cz: (o.belly || 0) * 0.5 }, { y: 0.92, rx: hipW * 1.08, rz: 0.128 * B }, { y: hem, rx: hipW * 1.1 + 0.015, rz: 0.14 * B }], 12, [0, 0, 0], { seg: 12, cap0: false, cap1: false }); }
  if (o.bag === 'backpack') { m.ellipsoid([0, 1.26, -0.165], [0.125, 0.17, 0.075], 5, [0, 0, 0], { seg: 10, rings: 5 }); for (const sd of [1, -1]) m.cyl([sd * 0.11, 1.44, -0.07], [sd * 0.12, 1.2, -0.11], 0.018, 0.018, 5, [0, 0, 0], 5); }
  if (o.bag === 'handbag') { m.box([-(shW + 0.1), 0.98, -0.02], [0.065, 0.2, 0.24], 5, [0, 0, 0]); m.cyl([-(shW - 0.03), 1.455, -0.01], [-(shW + 0.1), 1.08, -0.02], 0.009, 0.009, 5, [0, 0, 0], 4); }
  if (o.bag === 'shopping') m.box([shW + 0.03, 0.62, 0.02], [0.09, 0.3, 0.26], 5, [4, SH, EL]);
  if (o.cane) m.cyl([shW + 0.03, WR - 0.07, 0.06], [shW + 0.05, 0.0, 0.16], 0.011, 0.009, 7, [4, SH, EL], 5);
  // umbrella (shown only in the rain) held over the head by the "-" arm
  m.ellipsoid([-0.08, 1.86, 0.1], [0.56, 0.26, 0.56], 14, [0, 0, 0], { seg: 14, rings: 4, y0: 0.3 });
  m.cyl([-0.14, 1.22, 0.2], [-0.08, 2.1, 0.1], 0.008, 0.008, 15, [0, 0, 0], 4);
  // hunched back for the elderly
  if (o.hunch) {
    const a = o.hunch;
    for (let i = 0; i < m.count; i++) {
      const bt = Math.abs(m.bone[3 * i]); if (bt > 0.5 && bt < 2.5) continue;
      const y = m.pos[3 * i + 1], z = m.pos[3 * i + 2]; if (y < 1.05) continue;
      const k = a * Math.min(1, (y - 1.05) / 0.45), c = Math.cos(k), s = Math.sin(k), dy = y - 1.05;
      m.pos[3 * i + 1] = 1.05 + dy * c - z * s * 0.5; m.pos[3 * i + 2] = z * c + dy * s;
    }
  }
  return m;
}

// ---------------------------------------------------------------- props
function stroller(m) {
  const P = [7, 0, 0];
  m.box([0, 0.72, 0.9], [0.42, 0.26, 0.74], 5, P); m.ellipsoid([0, 0.84, 0.68], [0.21, 0.22, 0.3], 5, P, { seg: 10, rings: 4, y0: 0 });
  m.box([0, 0.86, 1.0], [0.38, 0.03, 0.5], 8, P);
  for (const sx of [-0.25, 0.25]) {
    for (const z of [0.6, 1.2]) m.cyl([sx - 0.02, 0.13, z], [sx + 0.02, 0.13, z], 0.13, 0.13, 7, P, 10);
    m.cyl([sx * 0.8, 1.06, 0.47], [sx * 0.8, 0.6, 0.72], 0.012, 0.012, 8, P, 4); m.cyl([sx * 0.8, 0.6, 0.72], [sx, 0.13, 1.2], 0.012, 0.012, 8, P, 4); m.cyl([sx * 0.8, 0.6, 0.72], [sx, 0.13, 0.6], 0.012, 0.012, 8, P, 4);
  }
  m.cyl([-0.2, 1.06, 0.47], [0.2, 1.06, 0.47], 0.014, 0.014, 7, P, 5);
}
function bicycle(m, part = 5) {
  const P = [7, 0, 0]; const wheel = (z) => { m.tube(Array.from({ length: 2 }, (_, k) => ({ c: [k ? 0.018 : -0.018, 0.34, z], u: [0, 0.34, 0], v: [0, 0, 0.34] })), 7, P, { seg: 16, cap0: false, cap1: false }); m.tube([{ c: [-0.018, 0.34, z], u: [0, 0.34, 0], v: [0, 0, 0.34] }, { c: [-0.018, 0.34, z], u: [0, 0.3, 0], v: [0, 0, 0.3] }], 7, P, { seg: 16, cap0: false, cap1: false }); m.tube([{ c: [0.018, 0.34, z], u: [0, 0.3, 0], v: [0, 0, 0.3] }, { c: [0.018, 0.34, z], u: [0, 0.34, 0], v: [0, 0, 0.34] }], 7, P, { seg: 16, cap0: false, cap1: false }); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; m.cyl([0, 0.34 + 0.31 * Math.cos(a), z + 0.31 * Math.sin(a)], [0, 0.34 - 0.31 * Math.cos(a), z - 0.31 * Math.sin(a)], 0.004, 0.004, 8, P, 3); } };
  wheel(-0.47); wheel(0.6);
  const bb = [0, 0.29, 0.1], seat = [0, 0.86, -0.1], head = [0, 0.88, 0.46], rear = [0, 0.34, -0.47], front = [0, 0.34, 0.6];
  const T = (a, b, r = 0.016) => m.cyl(a, b, r, r, part, P, 5);
  T(bb, seat); T(bb, head, 0.019); T(seat, head); T(bb, rear, 0.012); T(seat, rear, 0.011); T(head, front, 0.014);
  T(seat, [0, 0.93, -0.12], 0.012); m.box([0, 0.945, -0.13], [0.13, 0.035, 0.24], 7, P);
  T(head, [0, 1.0, 0.44], 0.012); m.cyl([-0.26, 1.0, 0.43], [0.26, 1.0, 0.43], 0.012, 0.012, 7, P, 5);
  m.cyl([-0.09, 0.29, 0.1], [0.09, 0.29, 0.1], 0.02, 0.02, 7, P, 6);
}
function skateboard(m) {
  const from = m.count, P = [7, 0, 0];
  m.box([0, -0.035, 0], [0.2, 0.016, 0.8], 5, P); m.box([0, -0.03, 0.42], [0.18, 0.016, 0.08], 5, P); m.box([0, -0.03, -0.42], [0.18, 0.016, 0.08], 5, P);
  for (const z of [-0.26, 0.26]) for (const x of [-0.08, 0.08]) m.cyl([x - 0.015, -0.082, z], [x + 0.015, -0.082, z], 0.028, 0.028, 8, P, 8);
  m.xform(from, { yaw: 1.25 });
}
export function buildDog(size = 1) {
  const m = new MB(), s = size, B0 = [0, 0, 0];
  m.tubeZ([{ z: -0.31 * s, cy: 0.37 * s, rx: 0.07 * s, ry: 0.08 * s }, { z: -0.22 * s, cy: 0.38 * s, rx: 0.1 * s, ry: 0.11 * s }, { z: 0.05 * s, cy: 0.37 * s, rx: 0.1 * s, ry: 0.115 * s }, { z: 0.24 * s, cy: 0.39 * s, rx: 0.105 * s, ry: 0.125 * s }, { z: 0.33 * s, cy: 0.42 * s, rx: 0.075 * s, ry: 0.09 * s }], 1, B0, { seg: 10 });
  m.cyl([0, 0.44 * s, 0.3 * s], [0, 0.58 * s, 0.42 * s], 0.07 * s, 0.055 * s, 1, B0, 8);
  m.ellipsoid([0, 0.61 * s, 0.45 * s], [0.068 * s, 0.07 * s, 0.085 * s], 1, B0, { seg: 8, rings: 5 });
  m.ellipsoid([0, 0.585 * s, 0.55 * s], [0.036 * s, 0.035 * s, 0.065 * s], 1, B0, { seg: 8, rings: 4 }); m.ellipsoid([0, 0.595 * s, 0.61 * s], [0.016 * s, 0.014 * s, 0.014 * s], 7, B0, { seg: 6, rings: 3 });
  for (const sd of [1, -1]) { m.ellipsoid([sd * 0.06 * s, 0.63 * s, 0.42 * s], [0.02 * s, 0.05 * s, 0.035 * s], 1, B0, { seg: 6, rings: 3 }); m.ellipsoid([sd * 0.03 * s, 0.63 * s, 0.52 * s], [0.009 * s, 0.009 * s, 0.006 * s], 7, B0, { seg: 5, rings: 2 }); }
  m.cyl([0, 0.44 * s, -0.31 * s], [0, 0.6 * s, -0.44 * s], 0.022 * s, 0.01 * s, 1, B0, 5);
  m.tubeY([{ y: 0.52 * s, rx: 0.062 * s, rz: 0.062 * s, cz: 0.36 * s }, { y: 0.5 * s, rx: 0.064 * s, rz: 0.064 * s, cz: 0.345 * s }], 5, B0, { seg: 8, cap0: false, cap1: false });
  const leg = (x, z, sg) => m.tubeY([{ y: 0.38 * s, cx: x, cz: z, rx: 0.04 * s, rz: 0.045 * s }, { y: 0.2 * s, cx: x, cz: z, rx: 0.026 * s, rz: 0.03 * s }, { y: 0.03 * s, cx: x, cz: z + 0.01 * s, rx: 0.022 * s, rz: 0.03 * s }, { y: 0, cx: x, cz: z + 0.015 * s, rx: 0.024 * s, rz: 0.034 * s }], 1, [sg, 0.36 * s, 0], { seg: 6 });
  leg(0.07 * s, 0.24 * s, 1); leg(-0.07 * s, 0.24 * s, -1); leg(0.07 * s, -0.24 * s, -1); leg(-0.07 * s, -0.24 * s, 1);
  return m;
}

// ---------------------------------------------------------------- catalogue
// mode: 0 walk 1 idle 2 run 3 cycle 4 sit 5 skate 6 push 7 leash 8 ride (motorbike) 9 quadruped
export const PEOPLE = [
  { id: 'man', w: 16, speed: 1.35, scale: 1.0, opt: { sex: 'm', hair: 'short' } },
  { id: 'man2', w: 9, speed: 1.3, scale: 1.03, opt: { sex: 'm', hair: 'short', build: 1.14, belly: 0.035, bag: 'backpack' } },
  { id: 'man3', w: 6, speed: 1.4, scale: 0.98, opt: { sex: 'm', hair: 'bald', hat: 'cap', bag: 'shopping' } },
  { id: 'woman', w: 14, speed: 1.3, scale: 0.94, opt: { sex: 'f', hair: 'bob', bag: 'handbag' } },
  { id: 'woman2', w: 8, speed: 1.25, scale: 0.93, opt: { sex: 'f', hair: 'long', bottom: 'skirt', hem: 0.5, bag: 'handbag' } },
  { id: 'woman3', w: 6, speed: 1.2, scale: 0.95, opt: { sex: 'f', hair: 'bun', build: 1.12, bag: 'shopping' } },
  { id: 'youngwoman', w: 9, speed: 1.4, scale: 0.93, opt: { sex: 'f', hair: 'pony', build: 0.93, bag: 'backpack' } },
  { id: 'youngwoman2', w: 5, speed: 1.4, scale: 0.92, opt: { sex: 'f', hair: 'long', build: 0.93, bottom: 'dress', hem: 0.58 } },
  { id: 'oldwoman', w: 8, speed: 0.8, scale: 0.88, old: 1, opt: { sex: 'f', hair: 'scarf', build: 1.1, bottom: 'skirt', hem: 0.38, hunch: 0.2, bag: 'shopping', coat: 0.5 } },
  { id: 'oldman', w: 6, speed: 0.85, scale: 0.95, old: 1, opt: { sex: 'm', hair: 'bald', hat: 'flat', build: 1.08, belly: 0.03, hunch: 0.14, cane: 1 } },
  { id: 'teen', w: 6, speed: 1.4, scale: 0.9, opt: { sex: 'm', hair: 'short', build: 0.9, hat: 'cap', bag: 'backpack' } },
  { id: 'child', w: 5, speed: 1.15, scale: 0.68, kid: 1, opt: { sex: 'm', hair: 'short', kid: 1, bag: 'backpack' } },
  { id: 'girl', w: 4, speed: 1.15, scale: 0.66, kid: 1, opt: { sex: 'f', hair: 'pony', kid: 1, bottom: 'skirt', hem: 0.56, bag: 'backpack' } },
  { id: 'boy2', w: 3, speed: 1.3, scale: 0.8, kid: 1, opt: { sex: 'm', hair: 'short', kid: 1, hat: 'cap', bag: 'backpack', head: 1.1 } },
  { id: 'girl2', w: 3, speed: 1.25, scale: 0.78, kid: 1, opt: { sex: 'f', hair: 'long', kid: 1, bag: 'backpack', head: 1.1 } },
  { id: 'toddler', w: 1, speed: 0.75, scale: 0.5, kid: 1, opt: { sex: 'm', hair: 'short', kid: 1, head: 1.32 } },
  { id: 'man4', w: 7, speed: 1.35, scale: 1.02, opt: { sex: 'm', hair: 'short', build: 1.06, coat: 0.6 } },
  { id: 'woman4', w: 6, speed: 1.3, scale: 0.95, opt: { sex: 'f', hair: 'long', bottom: 'dress', hem: 0.46, bag: 'handbag' } },
  { id: 'teen2', w: 5, speed: 1.45, scale: 0.88, opt: { sex: 'f', hair: 'pony', build: 0.9, bag: 'backpack' } },
  { id: 'oldman2', w: 4, speed: 0.9, scale: 0.96, old: 1, opt: { sex: 'm', hair: 'short', hat: 'flat', build: 1.15, belly: 0.05, hunch: 0.1, bag: 'shopping' } },
  { id: 'dogwalker', w: 6, speed: 1.05, scale: 1.0, mode: 7, dog: 1, opt: { sex: 'm', hair: 'short', hat: 'cap' } },
  { id: 'dogwalker2', w: 4, speed: 1.0, scale: 0.94, mode: 7, dog: 1, opt: { sex: 'f', hair: 'pony' } },
  { id: 'stroller', w: 4, speed: 1.1, scale: 0.94, mode: 6, opt: { sex: 'f', hair: 'long' }, prop: stroller },
  { id: 'stroller2', w: 2, speed: 1.1, scale: 1.0, mode: 6, opt: { sex: 'm', hair: 'short' }, prop: stroller },
  { id: 'jogger', w: 3, speed: 2.9, scale: 0.98, mode: 2, sport: 1, opt: { sex: 'm', hair: 'short', build: 0.94 } },
  { id: 'jogger2', w: 2, speed: 2.6, scale: 0.93, mode: 2, sport: 1, opt: { sex: 'f', hair: 'pony', build: 0.92 } },
  { id: 'cyclist', w: 5, speed: 5.2, scale: 1.0, mode: 3, bike: 1, opt: { sex: 'm', hair: 'short', hat: 'helmet', bag: 'backpack' }, prop: bicycle },
  { id: 'cyclist2', w: 3, speed: 4.4, scale: 0.94, mode: 3, bike: 1, opt: { sex: 'f', hair: 'pony' }, prop: bicycle },
  { id: 'skater', w: 1.5, speed: 3.0, scale: 0.74, mode: 5, kid: 1, yawOff: -1.25, yOff: 0.11, opt: { sex: 'm', hair: 'short', kid: 1, hat: 'cap', head: 1.14 }, prop: skateboard },
  // crews, never about by chance (crew.js): city police walking in pairs, police officers out of their car, firefighters
  { id: 'cop', w: 0, speed: 1.15, scale: 1.0, crew: 'cop', uni: 'cop', opt: { sex: 'm', hair: 'short', hat: 'police', vest: 1, gun: 1, build: 1.06 } },
  { id: 'cop2', w: 0, speed: 1.15, scale: 0.95, crew: 'cop', uni: 'cop', opt: { sex: 'f', hair: 'bun', hat: 'police', vest: 1, gun: 1 } },
  { id: 'fireman', w: 0, speed: 1.3, scale: 1.02, crew: 'fire', uni: 'fire', opt: { sex: 'm', hair: 'short', hat: 'fire', build: 1.14, nozzle: 1 } },
  { id: 'medic', w: 0, speed: 1.3, scale: 1.01, crew: 'medic', uni: 'medic', opt: { sex: 'm', hair: 'short', build: 1.08 } },
  { id: 'medic2', w: 0, speed: 1.25, scale: 0.95, crew: 'medic', uni: 'medic', opt: { sex: 'f', hair: 'pony', build: 0.97 } },
];
// the colours of a uniform: dark navy for the police (with the high-visibility vest), the dark suit of the fire brigade
// (its reflective bands: flag 256); long sleeves and trousers always
export function uniformColors(t) {
  if (t.uni === 'fire') return { flags: 3 | 256, col: { top: '#1c2130', bot: '#1c2130', acc: '#202020', dog: '#000000', shoe: 0.05, tights: 0, umbDark: 1 } };
  // the paramedics of the rescue service: a red jacket and trousers with reflective bands (the Czech crews wear red with fluorescent yellow-green panels)
  if (t.uni === 'medic') return { flags: 3 | 256, col: { top: '#c4232b', bot: '#a31f27', acc: '#2a2a2a', dog: '#000000', shoe: 0.05, tights: 0, umbDark: 1 } };
  return { flags: 3, col: { top: '#1f2a3e', bot: '#171c27', acc: '#151515', dog: '#000000', shoe: 0.08, tights: 0, umbDark: 1 } };
}
export function personGeometry(t, lod = 1) { const m = buildHuman(t.opt, lod); if (t.prop) t.prop(m); return m.geometry(); }

// ---------------------------------------------------------------- pose (kept in step with the shader below)
export function poseAngles(mode, ph, amp = 1, time = 0, sd = 1) {
  let hip = 0, knee = 0, sh = 0, el = 0.12, lean = 0, bob = 0;
  const walk = () => { hip = 0.5 * amp * Math.sin(ph); knee = -1.0 * amp * Math.pow(Math.max(0, Math.cos(ph + 0.35)), 1.4) - 0.05; sh = -0.4 * amp * Math.sin(ph); el = 0.2 + 0.25 * amp * Math.max(0, -Math.sin(ph)); lean = 0.03; bob = 0.02 * amp * Math.cos(2 * ph); };
  if (mode === 0) walk();
  else if (mode === 1) { sh = 0.03 * Math.sin(time * 0.7 + ph); }
  else if (mode === 2) { hip = 0.85 * Math.sin(ph) + 0.12; knee = -1.7 * Math.pow(Math.max(0, Math.cos(ph + 0.5)), 1.2) - 0.25; sh = -0.9 * Math.sin(ph); el = 1.45; lean = 0.16; bob = 0.05 * Math.cos(2 * ph); }
  else if (mode === 3) { hip = 1.02 + 0.4 * Math.sin(ph); knee = -1.22 - 0.52 * Math.sin(ph - 0.9); sh = 0.98; el = 0.22; lean = 0.42; }
  else if (mode === 4) { hip = 1.5; knee = -1.5; sh = 0.3; el = 0.85; lean = -0.06; }
  else if (mode === 5) { const push = Math.pow(Math.max(0, Math.sin(ph)), 3); if (sd > 0) { hip = 0.28; knee = -0.5; sh = 0.4; } else { hip = -0.1 - 0.55 * push; knee = -0.3 - 0.25 * push; sh = -0.35; } el = 0.5; lean = 0.12; }
  else if (mode === 6) { walk(); sh = 0.52; el = 0.78; lean = 0.06; }
  else if (mode === 7) { walk(); if (sd < 0) { sh = 0.32; el = 0.55; } }
  else if (mode === 8) { hip = 1.25; knee = -1.45; sh = 1.25; el = 0.35; lean = 0.5; }
  else if (mode === 10) { hip = 1.4; knee = -1.35; sh = 0.85; el = 0.6; lean = 0.12; }
  else if (mode === 9) { hip = 0.55 * amp * Math.sin(ph); bob = 0.008 * Math.cos(2 * ph); }
  else if (mode === 11) { if (sd > 0) { sh = 0.5; el = 2.3; } else sh = 0.03 * Math.sin(time * 0.7 + ph); }
  return { hip, knee, sh, el, lean, bob };
}
// CPU version of the animation, for static exports and riders merged into vehicles
export function bakePose(geo, mode, phase, { amp = 1, umbrellaArm = false } = {}) {
  const g = geo.clone(); const P = g.attributes.position, Bn = g.attributes.aBone, Wt = g.attributes.aW;
  const rot = (p, py, a) => { const dy = p[1] - py, dz = p[2], c = Math.cos(a), s = Math.sin(a); p[1] = py + dy * c + dz * s; p[2] = dz * c - dy * s; };
  for (let i = 0; i < P.count; i++) {
    const b = Bn.getX(i), bt = Math.abs(b), sd = b < 0 ? -1 : 1; const ph = phase + (sd < 0 ? Math.PI : 0);
    const A = poseAngles(mode, ph, amp, 0, sd); const p = [P.getX(i), P.getY(i), P.getZ(i)];
    if (umbrellaArm && sd < 0) { A.sh = 0.25; A.el = 1.9; }
    const w = Wt ? Wt.getX(i) : (bt > 1.5 && bt < 2.5) || bt > 3.5 ? 1 : 0;
    if (bt > 0.5 && bt < 2.5) { rot(p, Bn.getZ(i), A.knee * w); rot(p, Bn.getY(i), A.hip); if (mode === 5) p[0] += Math.sign(p[0]) * 0.14 * Math.max(0, 1 - p[1] / HIP); }
    else if (bt > 2.5 && bt < 4.5) { rot(p, Bn.getZ(i), A.el * w); rot(p, Bn.getY(i), A.sh); }
    if ((bt < 0.5 || bt > 2.5) && bt < 6.5 && mode !== 9) rot(p, HIP, -A.lean);
    if (bt < 6.5) p[1] += A.bob;
    P.setXYZ(i, p[0], p[1], p[2]);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- material
const ANIM_HEAD = /* glsl */`
attribute vec3 aBone; attribute float aPart; attribute vec4 iA; attribute float aW;
void pRot(inout vec3 p, inout vec3 n, float py, float a){ float c = cos(a), s = sin(a); float dy = p.y - py, dz = p.z; p.y = py + dy * c + dz * s; p.z = dz * c - dy * s; n = vec3(n.x, n.y * c + n.z * s, n.z * c - n.y * s); }
void pYaw(inout vec3 p, inout vec3 n, float a){ float c = cos(a), s = sin(a); p = vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); n = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s); }
// One leg through a walking stride, t = 0 at heel strike: 60 % of the stride on the ground, 40 % swinging. On the ground the foot
// moves back under the hip at the speed of the walk (so it does not slide): the hip angle is solved for that. Returns the hip and
// knee angles, the pitch of the foot against the ground (toes down positive) and how far below the hip the leg reaches.
vec4 gait(float ph) {
  float t = fract(ph / 6.2831853), hip, knee, pa; const float L1 = 0.43, L2 = 0.51, XF = 0.50, XB = -0.338;
  if (t < 0.6) {
    float s = t / 0.6, x = mix(XF, XB, s), off = smoothstep(0.72, 1.0, s);
    knee = -(0.05 + 0.2 * sin(3.14159 * clamp(s * 2.6, 0., 1.)) + 0.5 * off);           // gives as the weight comes on, unlocks at heel-off
    float A = L1 + L2 * cos(knee), B = L2 * sin(knee), R = sqrt(A * A + B * B); hip = asin(clamp(x / R, -1., 1.)) - atan(B, A);
    pa = -0.26 * (1. - smoothstep(0., 0.13, s)) + 0.62 * off;                             // lands on the heel, leaves over the toes
  } else {
    float u = (t - 0.6) / 0.4, e = u * u * (3. - 2. * u);
    float k1 = -0.55, A1 = L1 + L2 * cos(k1), B1 = L2 * sin(k1), h1 = asin(clamp(XB / sqrt(A1 * A1 + B1 * B1), -1., 1.)) - atan(B1, A1);
    float k0 = -0.05, A0 = L1 + L2 * cos(k0), B0 = L2 * sin(k0), h0 = asin(clamp(XF / sqrt(A0 * A0 + B0 * B0), -1., 1.)) - atan(B0, A0);
    hip = mix(h1, h0 + 0.05 * sin(3.14159 * u), e);
    knee = -(0.05 + 0.5 * (1. - u) * (1. - u) + 0.86 * pow(sin(3.14159 * pow(u, 0.8)), 1.15));
    pa = mix(0.62, -0.26, smoothstep(0., 0.85, u));
  }
  float reach = L1 * cos(hip) + L2 * cos(hip + knee) + 0.15 * max(0., sin(pa)) - 0.07 * max(0., sin(-pa));
  return vec4(hip, knee, pa, reach);
}
`;
const ANIM_BODY = /* glsl */`
  vec3 pp = transformed; vec3 pn = normal;
  {
    float bt = abs(aBone.x); float sd = aBone.x < 0. ? -1. : 1.;
    float ph = iA.x + (sd < 0. ? 3.14159265 : 0.); float mode = iA.y; float amp = iA.w;
    float fl = iA.z;
    float hip = 0., knee = 0., sh = 0., el = 0.2, lean = 0., bob = 0., abd = 0.;
    bool walking = mode < 0.5 || (mode > 5.5 && mode < 7.5);
    float foot = 0., rise = 0., sway = 0., yawP = 0., yawS = 0., headYaw = 0., breath = 0.; bool idle = false;
    if (walking) {
      vec4 gA = gait(iA.x), gB = gait(iA.x + 3.14159265), g = sd > 0. ? gA : gB;
      hip = g.x; knee = g.y; foot = -g.z - (g.x + g.y); rise = max(gA.w, gB.w) - 0.94;
      float c = cos(ph), w = 0.75 + 0.25 * amp;
      sh = -0.33 * w * c - 0.04; el = 0.2 + 0.34 * w * max(0., -c); lean = 0.035;
      sway = 0.022 * sin(iA.x - 0.35); yawP = 0.085 * cos(iA.x); yawS = -0.1 * w * cos(iA.x); abd = mode < 0.5 ? 0.06 : 0.;
    }
    if (mode > 0.5 && mode < 1.5 || mode > 10.5) {
      // standing: the weight shifts from leg to leg, the chest breathes, the head looks about, now and then a hand talks
      idle = true; float q = uTime * 0.31 + iA.x * 1.7, sft = sin(q); sway = 0.02 * sft; sh = 0.05 + 0.03 * sin(uTime * 0.7 + ph); abd = 0.075 + 0.02 * sd * sft;
      knee = -0.16 * max(0., -sd * sft); hip = 0.07 * max(0., -sd * sft);
      headYaw = 0.34 * sin(uTime * 0.21 + iA.x * 3.1) * smoothstep(0.2, 0.8, abs(sin(uTime * 0.07 + iA.x)));
      breath = 0.012 * sin(uTime * 1.5 + iA.x);
      float talk = smoothstep(0.72, 0.95, sin(uTime * 0.43 + iA.x * 5.3)) * step(0.5, fract(iA.x * 7.31));
      if (sd > 0. && mode < 1.5) { sh += 0.34 * talk; el = 0.2 + 1.17 * talk * (0.8 + 0.2 * sin(uTime * 5.)); }
    }
    else if (mode > 1.5 && mode < 2.5) { hip = 0.85 * sin(ph) + 0.12; knee = -1.7 * pow(max(0., cos(ph + 0.5)), 1.2) - 0.25; sh = -0.9 * sin(ph); el = 1.45; lean = 0.16; bob = 0.05 * cos(2. * ph); }
    else if (mode > 2.5 && mode < 3.5) { hip = 1.02 + 0.4 * sin(ph); knee = -1.22 - 0.52 * sin(ph - 0.9); sh = 0.98; el = 0.22; lean = 0.42; }
    else if (mode > 3.5 && mode < 4.5) { hip = 1.5; knee = -1.5; sh = 0.3; el = 0.85; lean = -0.06; }
    else if (mode > 4.5 && mode < 5.5) { float push = pow(max(0., sin(ph)), 3.); if (sd > 0.) { hip = 0.28; knee = -0.5; sh = 0.4; } else { hip = -0.1 - 0.55 * push; knee = -0.3 - 0.25 * push; sh = -0.35; } el = 0.5; lean = 0.12; }
    else if (mode > 5.5 && mode < 6.5) { sh = 0.52; el = 0.78; lean = 0.06; }
    else if (mode > 6.5 && mode < 7.5) { if (sd < 0.) { sh = 0.32; el = 0.55; } }
    else if (mode > 8.5) { hip = 0.55 * amp * sin(ph); knee = 0.; lean = 0.; bob = 0.008 * cos(2. * ph); }
    if (mode > 10.5 && mode < 11.5) { if (sd > 0.) { sh = 0.5; el = 2.3; abd = 0.12; } }     // on the phone (the standing sway above, the right hand at the ear)
    else if (mode > 11.5 && mode < 12.5) { if (sd > 0.) { sh = 1.5; el = 0.05; abd = 0.; } else { sh = 0.12; el = 0.3; abd = 0.05; } }     // aiming a pistol with the right arm
    else if (mode > 12.5) { if (sd > 0.) { sh = 1.0; el = 0.5; abd = 0.; } else { sh = 0.95; el = 0.95; abd = -0.06; } }                // holding the hose
    bool umb = mod(floor(fl / 16.), 2.) > 0.5 && uRain > 0.25;
    // clothes hang off the limbs: trouser legs fall straight past the calf to a hem over the shoe, long sleeves stand off the forearm
    if (aPart > 10.5 && aPart < 11.5 && mod(floor(fl / 2.), 2.) > 0.5) pp.xz += pn.xz * (0.004 + 0.012 * smoothstep(0.62, 0.14, pp.y));
    else if (aPart > 9.5 && aPart < 10.5 && mod(fl, 2.) > 0.5) pp.xz += pn.xz * (0.002 + 0.005 * smoothstep(1.22, 0.92, pp.y));
    if (umb && sd < 0. && mode < 1.5) { sh = 0.25; el = 1.9; }
    // knee and elbow bend shared across the joint (aW: 0.5 at the joint), so the limb bends smoothly
    if (bt > 0.5 && bt < 2.5) { if (bt > 1.5 && transformed.y < 0.115 && (walking || idle)) pRot(pp, pn, 0.085, foot); pRot(pp, pn, aBone.z, knee * aW); pRot(pp, pn, aBone.y, hip); if (mode > 4.5 && mode < 5.5) pp.x += sign(pp.x) * 0.14 * max(0., 1. - pp.y / 0.94); }
    else if (bt > 2.5 && bt < 4.5) { pRot(pp, pn, aBone.z, el * aW); pRot(pp, pn, aBone.y, sh); pp.x += sd * abd * max(0., aBone.y - pp.y); }
    if ((bt < 0.5 || bt > 2.5) && bt < 6.5 && mode < 8.5) pRot(pp, pn, 0.94, -lean);
    if (bt < 6.5) pp.y += bob + rise;
    if (walking || idle) {
      float hgt = transformed.y;
      // the pelvis turns with the leg that swings forward, the shoulders against it; the head keeps looking ahead
      float yw = mix(yawP * smoothstep(0.45, 0.94, hgt), yawS, smoothstep(0.98, 1.44, hgt)) * (1. - smoothstep(1.5, 1.6, hgt)); if (bt > 4.5) yw = 0.;
      if (yw != 0.) pYaw(pp, pn, yw);
      if (bt < 0.5 && hgt > 1.535) pYaw(pp, pn, headYaw);
      if (bt < 4.5) pp.x += sway * smoothstep(0.08, 0.9, hgt);
      if (bt < 0.5 && hgt > 1.05 && hgt < 1.5) pp.z += breath * (pp.z > 0. ? 1. : 0.3) * smoothstep(1.05, 1.3, hgt);
    }
    float pt = aPart;
    bool hidden = (pt > 18.5 && pt < 19.5 && mod(floor(fl / 2.), 2.) > 0.5) || (pt > 19.5 && pt < 20.5 && (mode < 10.5 || mode > 11.5)) || (pt > 22.5 && pt < 23.5 && mode < 11.5) || (pt > 11.5 && pt < 12.5 && mod(floor(fl / 4.), 2.) < 0.5) || (pt > 12.5 && pt < 13.5 && mod(floor(fl / 8.), 2.) < 0.5) || (pt > 13.5 && pt < 15.5 && !umb) || (mod(floor(fl / 4096.), 2.) > 0.5 && bt < 6.5 && !(pt > 13.5 && pt < 15.5));
    if (hidden) pp = vec3(0.);
  }
  transformed = pp;
`;
export function peopleMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
  m.name = 'people';
  patch(m, { uTime: U.uTime, uRain: U.uRain, uSnow: U.uSnow, uAmbP: U.uAmb }, {
    vertHead: ANIM_HEAD + 'attribute vec3 iC1; attribute vec3 iC2; attribute vec3 iC3; attribute vec3 iC4; attribute vec4 iM; varying vec3 vCol; varying vec3 vC2; varying vec3 vOP; varying vec4 vK;',
    beginVertex: ANIM_BODY + /* glsl */`
      {
        float pt = aPart; float fl = iA.z; vec3 c;
        bool longSl = mod(fl, 2.) > 0.5, longLeg = mod(floor(fl / 2.), 2.) > 0.5;
        vec3 skin = mix(vec3(0.6, 0.42, 0.33), vec3(0.25, 0.145, 0.1), iM.x) * (0.94 + 0.12 * fract(iA.x * 13.7));
        vec3 acc2 = clamp(iC4.gbr * 0.75 + 0.12, 0., 1.);
        float kind = 0.;      // 0 other, 1 top fabric, 2 bottom fabric, 3 skin, 4 hair, 5 knit
        if (pt < 0.5) { c = skin; kind = 3.; } else if (pt < 1.5) { c = iC1; kind = 1.; } else if (pt < 2.5) { c = iC2; kind = 2.; } else if (pt < 3.5) { c = iC3; kind = 4.; }
        else if (pt < 4.5) { float sy = iM.y; c = sy < 0.45 ? vec3(0.045, 0.04, 0.04) + sy * vec3(0.1, 0.08, 0.06) : sy < 0.7 ? vec3(0.2, 0.12, 0.07) * (0.5 + sy) : sy < 0.85 ? vec3(0.13, 0.15, 0.2) : vec3(0.82, 0.81, 0.79); } else if (pt < 5.5) c = iC4; else if (pt < 6.5) { c = acc2; kind = 5.; }
        else if (pt < 7.5) c = abs(aBone.x) > 1.5 && abs(aBone.x) < 2.5 && position.y < 0.03 && iM.y > 0.7 ? vec3(0.86, 0.85, 0.82) : vec3(0.03); else if (pt < 8.5) c = vec3(0.62);
        else if (pt < 10.5) { c = longSl ? iC1 : skin; kind = longSl ? 1. : 3.; }
        else if (pt < 11.5) { if (longLeg) { c = iC2; kind = 2.; } else if (iM.z > 0.5) c = vec3(0.09, 0.08, 0.09); else { c = skin; kind = 3.; } }
        else if (pt < 12.5) { c = iC1; kind = 1.; } else if (pt < 13.5) { c = acc2; kind = 5.; } else if (pt < 14.5) c = mix(iC4, vec3(0.06), step(0.5, iM.w));
        else if (pt < 15.5) c = vec3(0.05); else if (pt < 16.5) c = vec3(0.82, 0.8, 0.76); else if (pt < 17.5) c = skin * vec3(0.8, 0.6, 0.58); else if (pt < 18.5) c = iC3 * 0.7; else if (pt < 19.5) { c = iC2; kind = 2.; } else if (pt < 20.5) c = vec3(0.035, 0.035, 0.04); else if (pt < 21.5) c = vec3(0.03, 0.04, 0.075); else if (pt < 22.5) { c = vec3(0.62, 0.86, 0.06); kind = 6.; } else if (pt < 23.5) c = vec3(0.03, 0.03, 0.032); else c = vec3(0.86, 0.72, 0.05);
        vCol = c; vC2 = acc2; vOP = position; vK = vec4(kind + (longSl ? 0.25 : 0.), mod(floor(fl / 32.), 8.) + (mod(floor(fl / 256.), 2.) > 0.5 ? 8. : 0.), pt, iA.x);
        vec3 tn = pn; mat3 im = mat3(instanceMatrix); tn /= vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])); tn = im * tn;
        vNormal = normalize(normalMatrix * tn);
      }`,
    fragHead: 'varying vec3 vCol; varying vec3 vC2; varying vec3 vOP; varying vec4 vK; float gRgh = 0.85; float gSkin = 0.;',
    color: /* glsl */`
      {
        vec3 c = vCol; float kind = floor(vK.x + 0.5), pat = floor(vK.y + 0.5), uni = step(7.5, pat); pat = mod(pat, 8.);
        float lum = dot(c, vec3(0.3, 0.6, 0.1));
        if (kind > 0.5 && kind < 1.5) {
          // garment patterns: 1 hoops, 2 fine stripes, 3 check, 4 chest band, 5 two-tone sleeves
          float body = step(abs(vOP.x), 0.2);
          if (pat > 0.5 && pat < 1.5) c = mix(c, mix(vec3(0.92), vec3(0.08), step(0.5, lum)), 0.75 * step(0.55, fract(vOP.y * 11.)));
          else if (pat < 2.5 && pat > 1.5) c *= 0.82 + 0.18 * step(0.5, fract(vOP.x * 70.));
          else if (pat < 3.5 && pat > 2.5) { float a = step(0.5, fract(vOP.y * 16.)), b = step(0.5, fract(atan(vOP.x, vOP.z) * 5.1)); c = mix(c, vC2, 0.45 * abs(a - b)) * (0.86 + 0.14 * a * b); }
          else if (pat < 4.5 && pat > 3.5) c = mix(c, vC2, body * step(1.24, vOP.y) * step(vOP.y, 1.34));
          else if (pat < 5.5 && pat > 4.5) c = mix(c, vC2, 1. - body);
          c *= 0.93 + 0.14 * vnoise(vOP.xy * 420. + vOP.z * 300.); gRgh = 0.92;
          // cloth hangs: drape folds below the chest, creases at the waist and in the bend of the elbow
          { float arm0 = step(0.5, vK.z) * step(vK.z, 1.5) * step(0.17, abs(vOP.x)) + step(8.5, vK.z) * step(vK.z, 10.5);
            float drape = smoothstep(0.35, 1., sin(atan(vOP.x, vOP.z) * 13. + vnoise(vOP.xy * 11.) * 4.)) * step(vOP.y, 1.24) * step(0.94, vOP.y) * (1. - arm0);
            float waist = smoothstep(0.55, 1., sin(vOP.y * 140. + vnoise(vOP.xz * 30.) * 5.)) * (1. - smoothstep(0.03, 0.09, abs(vOP.y - 1.07))) * (1. - arm0);
            float elbow = smoothstep(0.5, 1., sin(vOP.y * 160. + vOP.z * 60.)) * (1. - smoothstep(0.02, 0.07, abs(vOP.y - 1.17))) * arm0;
            c *= 1. - 0.09 * drape - 0.11 * waist - 0.14 * elbow; }
          // the cut of the garment: a collar, a placket with buttons or a zip down the front, cuffs and a hem
          // long sleeves: half are shirts or jackets buttoned down the front, the rest jumpers; short: a polo now and then, mostly T-shirts
          float ptc = vK.z, arm = step(8.5, ptc) * step(ptc, 10.5), front = step(0.02, vOP.z) * (1. - arm), lsl = step(0.1, fract(vK.x)), rnd = fract(vK.w * 3.17);
          float open = (lsl > 0.5 ? step(0.5, rnd) : step(0.72, rnd)) * (1. - uni);
          float collar = smoothstep(1.455, 1.47, vOP.y) * (1. - arm) * (0.3 + 0.7 * open); c = mix(c, c * 0.72 + 0.1 * lum, collar * 0.8);
          float plk = front * (1. - smoothstep(0.004, 0.009, abs(vOP.x))) * step(lsl > 0.5 ? 1.0 : 1.36, vOP.y) * step(vOP.y, 1.46) * open;
          c = mix(c, c * 0.55, plk * 0.8); float btn = plk * step(0.82, fract(vOP.y * 11.5)); c = mix(c, vec3(0.86, 0.84, 0.8) * (lum > 0.5 ? 0.25 : 1.), btn);
          float hem = (1. - arm) * (1. - smoothstep(1.0, 1.035, vOP.y)); c *= 1. - (0.08 + 0.14 * lsl) * hem;
          float cuff = arm * (smoothstep(0.905, 0.9, vOP.y) * step(0.5, mod(vK.w * 0. + 1., 2.)) * step(vOP.y, 0.945) + (1. - smoothstep(0.0, 0.012, abs(vOP.y - 1.2))) * 0.6); c *= 1. - 0.25 * cuff;
          float pocket = front * step(0.045, abs(vOP.x)) * step(abs(vOP.x), 0.125) * (1. - smoothstep(0.0, 0.006, abs(vOP.y - 1.09))) * step(0.5, fract(vK.w * 5.9)) * lsl * open; c *= 1. - 0.3 * pocket;
          if (uni > 0.5) { float bd = (1. - smoothstep(0.012, 0.018, abs(vOP.y - 1.14))) * (1. - arm) + (1. - smoothstep(0.012, 0.018, abs(vOP.y - 0.99))) * arm;
            c = mix(c, mix(vec3(0.95, 0.82, 0.08), vec3(0.8, 0.82, 0.8), step(abs(abs(vOP.y - (arm > 0.5 ? 0.99 : 1.14)) - 0.0), 0.007)), bd); }
        } else if (kind > 5.5 && kind < 6.5) {
          // the vest: fluorescent yellow-green, two silver reflective bands round it, a dark name panel on the back
          float b1 = 1. - smoothstep(0.016, 0.02, abs(vOP.y - 1.08)), b2 = 1. - smoothstep(0.016, 0.02, abs(vOP.y - 1.2)), back = step(vOP.z, -0.03) * (1. - smoothstep(0.03, 0.036, abs(vOP.y - 1.33))) * step(abs(vOP.x), 0.12);
          c = mix(c, vec3(0.78, 0.8, 0.8), max(b1, b2)); c = mix(c, vec3(0.03, 0.04, 0.08), back); gRgh = 0.8;
          c *= 0.94 + 0.1 * vnoise(vOP.xy * 300.);
        } else if (kind < 2.5 && kind > 1.5) {
          // woven cloth and jeans: diagonal twill, lighter wear on the thighs and knees, seams
          float tw = vnoise(vec2((vOP.x + vOP.y) * 520., (vOP.y - vOP.z) * 260.));
          float blue = step(c.r + 0.04, c.b);
          c *= 0.9 + 0.2 * tw; c = mix(c, c * 1.35 + 0.03, blue * 0.5 * smoothstep(0.02, 0.09, vOP.z) * smoothstep(0.3, 0.6, vOP.y) * (1. - smoothstep(0.82, 0.93, vOP.y)));
          gRgh = 0.9;
          // wrinkles behind the knee and where the trouser leg sits on the shoe; the crotch
          { float kn = smoothstep(0.5, 1., sin(vOP.y * 150. + abs(vOP.x) * 40.)) * (1. - smoothstep(0.02, 0.08, abs(vOP.y - 0.52))) * (vOP.z < 0. ? 1. : 0.5);
            float st = smoothstep(0.45, 1., sin(vOP.y * 120. + atan(vOP.x, vOP.z) * 3.)) * (1. - smoothstep(0.1, 0.2, vOP.y));
            float cr = smoothstep(0.5, 1., sin(atan(abs(vOP.x) - 0.02, vOP.y - 0.84) * 9.)) * (1. - smoothstep(0.02, 0.1, abs(vOP.y - 0.85))) * (1. - smoothstep(0.03, 0.1, abs(vOP.x)));
            c *= 1. - 0.12 * kn - 0.12 * st - 0.1 * cr; }
          // a belt with its buckle, the fly, side seams, back pockets, turned-up hems
          float belt = step(0.975, vOP.y) * step(vOP.y, 1.022); c = mix(c, vec3(0.1, 0.075, 0.055), belt * 0.9);
          c = mix(c, vec3(0.7, 0.66, 0.55), belt * step(0.03, vOP.z) * step(abs(vOP.x), 0.022) * step(0.984, vOP.y) * step(vOP.y, 1.014)); if (belt > 0.5) gRgh = 0.5;
          float leg = step(vOP.y, 0.93), seam = leg * (1. - smoothstep(0.0025, 0.006, abs(vOP.z + 0.004))) * step(0.05, abs(vOP.x)); c *= 1. - 0.2 * seam;
          float fly = step(0.86, vOP.y) * step(vOP.y, 0.975) * step(0.03, vOP.z) * (1. - smoothstep(0.003, 0.007, abs(vOP.x - 0.012))); c *= 1. - 0.22 * fly;
          float bp = step(vOP.z, -0.05) * step(0.84, vOP.y) * step(vOP.y, 0.95) * step(0.03, abs(vOP.x)) * step(abs(vOP.x), 0.12);
          c *= 1. - 0.18 * bp * (1. - smoothstep(0.0, 0.006, min(min(abs(vOP.y - 0.84), abs(vOP.y - 0.95)), min(abs(abs(vOP.x) - 0.03), abs(abs(vOP.x) - 0.12)))));
          c *= 1. - 0.2 * step(vOP.y, 0.135) * step(0.095, vOP.y) * leg;
          if (uni > 0.5) { float bd = max(1. - smoothstep(0.014, 0.02, abs(vOP.y - 0.3)), 1. - smoothstep(0.014, 0.02, abs(vOP.y - 0.43))) * leg; c = mix(c, mix(vec3(0.95, 0.82, 0.08), vec3(0.8, 0.82, 0.8), step(abs(vOP.y - 0.3), 0.007) + step(abs(vOP.y - 0.43), 0.007)), bd); }
        } else if (kind < 3.5 && kind > 2.5) {
          c *= 0.96 + 0.08 * vnoise(vOP.xy * 90. + vOP.z * 70.); gRgh = 0.62;
          // the face: lips, a flush on the cheeks, a shadow in the eye sockets and under the chin; knuckles and nails on the hands
          vec3 hd = vOP - vec3(0., 1.665, 0.012);
          if (vOP.y > 1.56 && hd.z > 0.03) {
            float lips = (1. - smoothstep(0.004, 0.0075, abs(hd.y + 0.052 + 0.25 * hd.x * hd.x * 40.))) * step(abs(hd.x), 0.024); c = mix(c, c * vec3(0.78, 0.42, 0.42), lips * 0.85);
            float cheek = exp(-(pow((abs(hd.x) - 0.045) / 0.022, 2.) + pow((hd.y + 0.022) / 0.02, 2.))); c = mix(c, c * vec3(1.08, 0.86, 0.84), cheek * 0.5);
            float socket = exp(-(pow((abs(hd.x) - 0.031) / 0.02, 2.) + pow((hd.y - 0.016) / 0.011, 2.))); c *= 1. - 0.2 * socket;
          }
          c *= 1. - 0.3 * smoothstep(1.585, 1.55, vOP.y) * step(1.5, vOP.y) * step(0., vOP.z);
        } else if (kind < 4.5 && kind > 3.5) {
          float st = vnoise(vec2(atan(vOP.x, vOP.z) * 40., vOP.y * 9.)); c *= 0.75 + 0.5 * st; gRgh = 0.5;
        } else if (kind > 4.5) {
          c *= 0.82 + 0.3 * step(0.5, fract(vOP.y * 90.)) * vnoise(vOP.xz * 300.) + 0.1; gRgh = 0.95;
        } else {
          float pt = vK.z; gRgh = pt > 6.5 && pt < 7.5 ? 0.55 : pt > 7.5 && pt < 8.5 ? 0.35 : pt > 15.5 && pt < 16.5 ? 0.25 : 0.7;
        }
        if (kind > 0.5 && kind < 2.5 || kind > 4.5 && kind < 5.5) { float l2 = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(vec3(l2), c, 0.8); }
        if (kind > 2.5 && kind < 3.5) gSkin = 1.;
        float ptz = vK.z, limb = step(8.5, ptz) * step(ptz, 11.5);
        float ao = 1. - 0.3 * (1. - smoothstep(0.0, 0.06, abs(vOP.x))) * step(vOP.y, 0.9) * step(0.2, vOP.y)                        // between the legs
          - 0.22 * (1. - limb) * smoothstep(0.13, 0.19, abs(vOP.x)) * step(1.1, vOP.y) * step(vOP.y, 1.42)                           // the flanks behind the arms
          - 0.12 * step(ptz, 0.5) * 0.;
        ao *= 0.9 + 0.1 * smoothstep(-0.06, 0.06, vOP.z);                                                                             // the back a touch darker
        diffuseColor.rgb = c * ao;
      }`,
    rough: 'roughnessFactor = gRgh;',
    // skin lets a little light through: a warm glow in its shadows, so faces are not dead grey under a hat or on the shady side
    emissive: 'totalEmissiveRadiance += gSkin * diffuseColor.rgb * vec3(0.16, 0.07, 0.05) * (0.25 + 0.75 * uAmbP);',
  });
  return m;
}
export function peopleDepthMaterial(U) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.name = 'peopleDepth';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime, uRain: U.uRain });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uRain;\n' + ANIM_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + ANIM_BODY);
  };
  m.customProgramCacheKey = () => 'peopleDepth';
  return m;
}

// clothing palettes
export const PAL = {
  summerTop: ['#e4e1da', '#b44a3e', '#4b6d94', '#d4b65e', '#6c8a5a', '#f2f0ec', '#2b2b2f', '#c58e96', '#90aec4', '#a6683e', '#5c5270', '#e9e8e4', '#8ea394', '#cdc4b2', '#33465e', '#8a3c47', '#3d3f45', '#6e6a62'],
  winterTop: ['#1e1e22', '#2a3448', '#4a4a50', '#5a3a2a', '#6a1e24', '#24442e', '#7a7470', '#3a3a3e', '#a03a2a', '#c8c0b0', '#2a2a2a', '#4a5a78', '#6a6050', '#8a2a3a'],
  bottom: ['#34445e', '#25324a', '#2b2b2f', '#4b4b50', '#6b5d48', '#bfb193', '#40506a', '#1d1d1f', '#5c6a78', '#3b3229', '#4a5a7a', '#56514a'],
  hair: ['#2a1e14', '#4a3420', '#1a1410', '#8a6a40', '#c8b080', '#6a4a2a', '#3a2a1e', '#a04a2a'],
  grey: ['#9a9a98', '#c8c6c0', '#7a7876', '#e0deda'],
  acc: ['#1a1a1e', '#2a3a6a', '#8a1e24', '#2a5a3a', '#d8b030', '#5a3a6a', '#c8c0b0', '#3a7a8a', '#b05a2a', '#e04a6a'],
  sport: ['#e8f02a', '#f0582a', '#2ad0e8', '#f02a8a', '#ffffff', '#2a2a2e'],
  dog: ['#e8e0d0', '#6a4a2a', '#1e1a18', '#b08a58', '#8a8480', '#f4f0ea', '#4a3020', '#c8a070'],
  frame: ['#c82a2a', '#2a5ac8', '#1e1e22', '#e8e8e8', '#2aa05a', '#e8a02a'],
};
