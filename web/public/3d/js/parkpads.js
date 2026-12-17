// Asphalt under the parking places that the land-use data does not call hard ground: the places come from the register of parking and from the model, the
// ground under them from the land use, and in a housing estate that was often a lawn, so cars stood on grass between white lines. Every car park has a hard
// surface: a pad of asphalt the size of the place (5 m by 2.7 m) is laid under each place that is not on paving or on a car park of the land use already.
// The pads are flat ground layers like the bay lines (city.js buildBayLines), in 300-m squares drawn to 380 m, and they are in the grass's mask (main.js).
import * as THREE from 'three';
import { patch, dec, ORDER } from './city.js';

const HARD = new Set([5, 6, 21, 22, 24]);                       // land-use codes: paved, car park, paving, rail bed... (city.js palette)
const CELL = 100;

export function buildParkPads(list, A, U) {
  // the hard land-use polygons in a grid
  const polys = [], grid = new Map(), key = (i, j) => i * 100003 + j;
  for (let i = 0; i < A.t.length; i++) {
    if (!HARD.has(A.t[i])) continue;
    const rings = A.rings[i].map(dec), o = rings[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let k = 0; k < o.length; k += 2) { x0 = Math.min(x0, o[k]); x1 = Math.max(x1, o[k]); z0 = Math.min(z0, o[k + 1]); z1 = Math.max(z1, o[k + 1]); }
    const pi = polys.length; polys.push({ rings, x0, x1, z0, z1 });
    for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let b = Math.floor(z0 / CELL); b <= Math.floor(z1 / CELL); b++) { const k = key(a, b); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(pi); }
  }
  const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  const hard = (x, z) => { const l = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return false; for (const pi of l) { const p = polys[pi]; if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue; if (inRing(p.rings[0], x, z) && !p.rings.slice(1).some((h) => inRing(h, x, z))) return true; } return false; };
  const N = list.length / 4, cells = new Map(); let pads = 0;
  for (let i = 0; i < N; i++) {
    const x = list[4 * i] / 10, z = list[4 * i + 1] / 10; if (hard(x, z)) continue;
    const yw = list[4 * i + 2] / 1000, tx = Math.sin(yw), tz = Math.cos(yw), nx = tz, nz = -tx;
    const k = Math.floor(x / 300) + ',' + Math.floor(z / 300); let C = cells.get(k); if (!C) cells.set(k, C = { P: [], I: [], x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 });
    const b = C.P.length / 3;
    for (const [u, v] of [[-2.55, -1.38], [2.55, -1.38], [2.55, 1.38], [-2.55, 1.38]]) C.P.push(x + tx * u + nx * v, 0.02, z + tz * u + nz * v);
    C.I.push(b, b + 1, b + 2, b, b + 2, b + 3); pads++;
    C.x0 = Math.min(C.x0, x - 4); C.x1 = Math.max(C.x1, x + 4); C.z0 = Math.min(C.z0, z - 4); C.z1 = Math.max(C.z1, z + 4);
  }
  const m = new THREE.MeshStandardMaterial({ color: 0x4a4a4c, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }); m.name = 'parkpads';
  m.depthWrite = false; m.defines = Object.assign(m.defines || {}, { GROUND_LAYER: 1 });
  patch(m, { uSnow: U.uSnow }, { vertHead: 'varying vec3 vWPb;', beginVertex: 'vWPb = (modelMatrix * vec4(position, 1.)).xyz;', fragHead: 'varying vec3 vWPb;',
    color: 'float pn = fract(sin(dot(floor(vWPb.xz * 2.5), vec2(12.9898, 78.233))) * 43758.5453); diffuseColor.rgb *= 0.88 + 0.24 * pn; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), 0.85 * smoothstep(0.1, 0.4, uSnow));' });
  const group = new THREE.Group(); group.name = 'parkpads'; const parts = [];
  for (const C of cells.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(C.P, 3));
    const nrm = new Float32Array(C.P.length); for (let q = 1; q < nrm.length; q += 3) nrm[q] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(C.I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3((C.x0 + C.x1) / 2, 0, (C.z0 + C.z1) / 2), Math.hypot(C.x1 - C.x0, C.z1 - C.z0) / 2 + 130);
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = ORDER.areas + 0.4; mesh.receiveShadow = true; group.add(mesh); parts.push({ mesh, x0: C.x0, z0: C.z0, x1: C.x1, z1: C.z1, d: 380 });
  }
  group.userData.parts = parts; group.userData.pads = pads;
  return group;
}
