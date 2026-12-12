// Drawn façades on a few well-known buildings: the zámek, the fara, the houses round Masarykovo náměstí and the town hall
// (each found by its address point: strict = only the house the point lies in), the Lottyhaus and the station. Each elevation is drawn (make_facades_drawn.py, tex/facade/) after a photograph of the
// building on Wikimedia Commons (data/photos.json lists them; the photographs themselves are not used). It is hung just in
// front of the wall it shows: the wall is found from where the photographer stood, its height is measured on the model
// itself. Near the camera its windows and doors are cut out and built (facade3d.js), its cornices stand out as real ledges.
import * as THREE from 'three';
import { patch } from './city.js';
import { Acc, buildOpening, boxAlong, solidMaterial, glassMaterial } from './facade3d.js';

function pip(r, x, z) { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; }
// a footprint as runs of walls that continue in one direction
function runs(r) {
  const pts = []; for (let i = 0; i < r.length; i += 2) { const p = pts[pts.length - 1]; if (!p || Math.hypot(r[i] - p[0], r[i + 1] - p[1]) > 0.05) pts.push([r[i], r[i + 1]]); }
  if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05) pts.pop();
  const m = pts.length; if (m < 3) return [];
  const dir = (i) => { const a = pts[i], b = pts[(i + 1) % m], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L, L]; };
  let s = 0; for (let i = 0; i < m; i++) { const d0 = dir((i + m - 1) % m), d1 = dir(i); if (d0[0] * d1[0] + d0[1] * d1[1] < 0.97) { s = i; break; } }
  const out = []; let cur = null;
  for (let k = 0; k < m; k++) { const i = (s + k) % m, d = dir(i); if (cur && cur.d[0] * d[0] + cur.d[1] * d[1] > 0.97) { cur.b = pts[(i + 1) % m]; cur.len += d[2]; } else { cur = { a: pts[i], b: pts[(i + 1) % m], d, len: d[2] }; out.push(cur); } }
  return out;
}
const tri = (q) => 1 - Math.abs(((q % 2) + 2) % 2 - 1);

// the openings as a picture: red = an opening, green = its own number (whether its light is on)
function maskTexture(F) {
  const W = 512, H = Math.max(64, Math.round(512 * F.size[1] / F.size[0])), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  F.openings.forEach((o, i) => { const g = Math.floor(((Math.sin(i * 91.7 + F.size[0]) * 43758.5453) % 1 + 1) % 1 * 255); c.fillStyle = `rgb(255,${g},0)`; c.fillRect(o[0] * W, o[1] * H, (o[2] - o[0]) * W, (o[3] - o[1]) * H); o.r = g / 255; });
  const t = new THREE.CanvasTexture(cv); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t;
}
const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

export async function buildPhotoFacades(bIndex, buildings, U, groundAt = null) {
  let list, drawn;
  try {
    const [a, b] = await Promise.all([fetch('data/photos.json'), fetch('data/facades.json')]); if (!a.ok || !b.ok) return null;
    list = await a.json(); if (!Array.isArray(list)) list = list.photos || []; drawn = new Map(((await b.json()).facades || []).map((f) => [f.id, f]));
  } catch { return null; }
  const S3 = new Acc(false), G3 = new Acc(true), matS = solidMaterial(U), matG = glassMaterial(U);
  const group = new THREE.Group(); group.name = 'photo façades'; group.userData.placed = [];
  buildings.updateMatrixWorld(true); const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3(), loader = new THREE.TextureLoader();
  for (const P of list) {
    const FD = drawn.get(P.id); if (!FD) continue;
    const cx = P.cam[0], cz = P.cam[1]; let best = null;
    for (const b of bIndex) {
      if (b.mxx < cx - 95 || b.mnx > cx + 95 || b.mxz < cz - 95 || b.mnz > cz + 95) continue;
      if (P.at && !(pip(b.r, P.at[0], P.at[1]) || (!P.strict && Math.hypot((b.mnx + b.mxx) / 2 - P.at[0], (b.mnz + b.mxz) / 2 - P.at[1]) < 30))) continue;     // strict: only the house the point is in
      for (const w of runs(b.r)) {
        if (w.len < 5) continue;
        const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz); if (L < 4) continue;
        const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2; let nx = dz / L, nz = -dx / L; if (pip(b.r, mx + nx * 0.6, mz + nz * 0.6)) { nx = -nx; nz = -nz; }
        const vx = cx - mx, vz = cz - mz, dist = Math.hypot(vx, vz) || 1, facing = (vx * nx + vz * nz) / dist; if (facing < 0.55 || dist > 95) continue;
        let score;
        if (P.at && P.c) { if (L < 12) continue; score = -Math.hypot(mx - P.c[0], mz - P.c[1]) + facing * 5; }
        else if (P.at) score = L * facing - dist * 0.2;
        else { const ratio = L / (P.asp * b.top * 0.72); if (ratio < 0.5 || ratio > 1.9) continue; score = -Math.abs(Math.log(ratio)) * 1.5 - dist / 60 + facing * 0.5; }
        if (!best || score > best.score) best = { score, b, mx, mz, nx, nz, L, ax: w.a, bx: w.b };
      }
    }
    if (!best) continue;
    // the height of the wall, read off the roof just behind its edge
    let { mx, mz, L } = best; const { nx, nz } = best, rx = nz, rz = -nx; let eave = 1e9, proud = 0;         // (rx, rz): to the right, seen from outside
    // the same front often carries on past a small step in the wall: take the whole of it
    for (let pass = 0, grew = true; grew && pass < 6; pass++) {
      grew = false; const r = best.b.r;
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length, ex = r[j] - r[i], ez = r[j + 1] - r[i + 1], el = Math.hypot(ex, ez); if (el < 0.5 || Math.abs((ex * rx + ez * rz) / el) < 0.97) continue;
        const pa = (r[i] - mx) * nx + (r[i + 1] - mz) * nz, pb = (r[j] - mx) * nx + (r[j + 1] - mz) * nz; if (Math.abs(pa) > 2.5 || Math.abs(pb) > 2.5) continue;
        const sa = (r[i] - mx) * rx + (r[i + 1] - mz) * rz, sb = (r[j] - mx) * rx + (r[j + 1] - mz) * rz, lo = Math.min(sa, sb), hi = Math.max(sa, sb);
        if (lo > L / 2 + 3 || hi < -L / 2 - 3 || (lo >= -L / 2 - 0.01 && hi <= L / 2 + 0.01)) continue;
        const s0 = Math.min(-L / 2, lo), s1 = Math.max(L / 2, hi); mx += rx * (s0 + s1) / 2; mz += rz * (s0 + s1) / 2; L = s1 - s0; proud = Math.max(proud, pa, pb); grew = true;
      }
    }
    let gy = best.b.gy || 0;
    for (const f of [-0.3, 0, 0.3]) { from.set(mx + rx * L * f - nx * 0.8, 400, mz + rz * L * f - nz * 0.8); ray.set(from, down); ray.far = 500; const h = ray.intersectObjects(buildings.children, false)[0]; if (h && h.point.y - gy > 2) eave = Math.min(eave, h.point.y - gy); }
    if (eave > 1e8) eave = best.b.top * 0.75;
    let top = eave / (1 - (P.eaveV || 0));
    // a house on a slope: the front stands on the ground in front of it, not on the lowest corner of the house
    if (groundAt) { const gf = groundAt(mx + nx * 2, mz + nz * 2); if (gf > gy + 0.3 && gf < gy + top * 0.5) { top -= gf - gy; gy = gf; } }
    const pw = P.full ? L : Math.min(L, P.asp * top), s = P.strip || 0.2;
    if (P.full && !P.strict) { const fit = L / top / P.asp; if (fit < 0.6 || fit > 1.7) continue; }          // not the wall in the picture: better none than a stretched one
    // the photographed stretch sits where the photographer stood in front of the wall (or where the file says)
    const ref = P.c || P.cam; let off = P.full ? 0 : (ref[0] - mx) * rx + (ref[1] - mz) * rz; off = Math.max(-(L - pw) / 2, Math.min((L - pw) / 2, off)); if (P.align) off = (P.align === 'left' ? -1 : 1) * (L - pw) / 2;
    const t0 = P.only ? 0 : 0.5 - (L / 2 + off) / pw, t1 = P.only ? 1 : 0.5 + (L / 2 - off) / pw;
    const cuts = [t0, t1]; for (let t = 0; t > t0; t -= s) cuts.push(t); for (let t = 1; t < t1; t += s) cuts.push(t); cuts.sort((a, b) => a - b);
    const pos = [], uv = [], idx = [];
    cuts.forEach((t, k) => {
      const u = t < 0 ? s * tri(-t / s) : t > 1 ? 1 - s * tri((t - 1) / s) : t, d = (t - 0.5) * pw + off, x = mx + rx * d + nx * (0.14 + proud), z = mz + rz * d + nz * (0.14 + proud);
      pos.push(x, gy, z, x, gy + top, z); uv.push(u, 0, u, 1); if (k) { const i = 2 * k; idx.push(i - 2, i, i - 1, i - 1, i, i + 1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const tex = loader.load('tex/facade/' + P.id + '.webp'); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const nrm = loader.load('tex/facade/' + P.id + '_n.webp'); nrm.anisotropy = 4;
    const mask = maskTexture(FD);
    const mat = new THREE.MeshStandardMaterial({ map: tex, normalMap: nrm, roughness: 0.9, metalness: 0, alphaTest: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    mat.defines = Object.assign(mat.defines || {}, { NO_TERRAIN: 1 }); mat.name = 'drawn façade';
    patch(mat, { uW3R: U.uW3R || (U.uW3R = { value: 0 }), uNight: U.uNight, uLit: U.uLit, uMask: { value: mask } }, {
      vertHead: 'varying vec3 vWPf;', beginVertex: 'vWPf = (modelMatrix * vec4(transformed, 1.)).xyz;',
      fragHead: 'varying vec3 vWPf; vec4 gMk = vec4(0.);',
      color: 'gMk = texture2D(uMask, vMapUv); if (uW3R > 0. && length(vWPf - cameraPosition) < uW3R && gMk.r > 0.5) discard;',
      rough: 'roughnessFactor = mix(0.9, 0.18, gMk.r);',
      emissive: 'totalEmissiveRadiance += vec3(1.0, 0.74, 0.45) * step(gMk.g, uLit) * gMk.r * uNight * 0.55;',
    });
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.name = P.id; group.add(mesh);
    // the openings and the cornices as geometry: each stretch of the strip maps the picture's u linearly onto the wall
    const uOf = (t) => (t < 0 ? s * tri(-t / s) : t > 1 ? 1 - s * tri((t - 1) / s) : t);
    const segs = []; for (let k = 1; k < cuts.length; k++) segs.push([cuts[k - 1], cuts[k], uOf(cuts[k - 1]), uOf(cuts[k])]);
    const fw = { ox: mx + nx * (0.14 + proud), oz: mz + nz * (0.14 + proud), ex: rx, ez: rz, nx, nz, base: gy, len: L, eave: top, kind: 5 };
    fw.lh = fw.nx * -fw.ez + fw.nz * fw.ex < 0;
    const along = (t) => (t - 0.5) * pw + off;
    const st = { h: [0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.2, 0.9], kind: 5, wall: [0.8, 0.78, 0.7], lvh: 3.5, oldSt: true, resid: false, sz: 0.5, sd: 127, rs: 0.5 };
    const spans = (u0, u1) => { const out = []; for (const [ta, tb, ua, ub] of segs) { const lo = Math.min(ua, ub), hi = Math.max(ua, ub); if (u0 < lo - 1e-4 || u1 > hi + 1e-4 || hi - lo < 1e-5) continue; const A = ta + (u0 - ua) / (ub - ua) * (tb - ta), B = ta + (u1 - ua) / (ub - ua) * (tb - ta); out.push([along(Math.min(A, B)), along(Math.max(A, B))]); } return out; };
    FD.openings.forEach((o, i) => {
      const y0 = top * (1 - o[3]), y1 = top * (1 - o[1]), fc = rgb(o[6] || '#3a2a20');
      for (const [a, b] of spans(o[0], o[2])) {
        buildOpening(S3, G3, fw, st, { u0: a, u1: b, y0, y1, fi: Math.floor(y0 / 3.5), ci: i, pl: o[5], noSur: true, frameC: fc, gl: [o.r ?? 0.5, 0, (i * 0.37) % 1, 0.5],
          t: o[4] === 'd' ? 'door' : o[4] === 's' ? 'shop' : o[4] === 'c' ? 'core' : 'win', flat: true, doorC: [0.3, 0.2, 0.13], dep: o[4] === 'd' ? 0.12 : o[4] === 'c' ? 0.08 : 0.11 }, null);
      }
    });
    // cornices: ledges along the whole stretch they run
    for (const c of FD.cornices) {
      const y0 = top * (1 - c[1]), y1 = top * (1 - c[0]), dep = Math.min(0.5, c[2]), col = rgb(c[5] || '#eeeeee');
      const sp = c[3] <= 0.001 && c[4] >= 0.999 ? [[along(cuts[0]), along(cuts[cuts.length - 1])]] : spans(c[3], c[4]);
      for (const [a, b] of sp) boxAlong(S3, fw, a, b, y0, y1, dep, col);
    }
    group.userData.placed.push({ id: P.id, x: Math.round(mx), z: Math.round(mz), len: +L.toFixed(1), eave: +eave.toFixed(1), n: [+nx.toFixed(2), +nz.toFixed(2)] });
  }
  for (const [A, m] of [[S3, matS], [G3, matG]]) { const g = A.geometry(); if (!g) continue; const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = A === S3; mesh.name = 'drawn façades 3d'; group.add(mesh); }
  return group;
}
