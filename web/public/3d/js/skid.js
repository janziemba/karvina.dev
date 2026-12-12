// Tyre marks: dark rubber left on the road by a car that skids - braking hard, sliding through a bend, on the handbrake,
// spinning its wheels off the mark. sim.js driveStep calls track() for the cars that are driven (or knocked loose); the
// marks are strips of quads in one ring buffer (the oldest go first), drawn as a flat ground layer.
import * as THREE from 'three';
import { ORDER } from './city.js';

export class SkidMarks {
  constructor(max = 8000) {
    this.max = max; this.head = 0; this.n = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(max * 16), 4).setUsage(THREE.DynamicDrawUsage);
    const idx = new Uint32Array(max * 6); for (let i = 0; i < max; i++) { const v = i * 4; idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6); }
    g.setAttribute('position', this.pos); g.setAttribute('color', this.col); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.defines = { GROUND_LAYER: 1 }; m.name = 'skid marks';
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = ORDER.roads + 0.5; this.mesh.name = 'skidMarks';
    this.dirty = false;
  }
  // a car this step: k 0..1 how hard it skids (0: no marks, the trail broken off), which: 'all' four wheels or the 'rear'
  // (kind 'tyre': black rubber; 'rut': wheels pressed into soft ground, dark earth)
  track(c, M, k, which = 'all', kind = 'tyre') {
    const S = c.sk || (c.sk = [null, null, null, null]);
    const hw = (M.wid || 1.8) / 2 - 0.2, hb = (c.wb || 2.6) / 2, hx = Math.sin(c.yaw), hz = Math.cos(c.yaw), y = (c.y || 0) + 0.03;
    for (let w = 0; w < 4; w++) {
      const front = w < 2, side = w % 2 ? 1 : -1;
      if (k < 0.05 || (which === 'rear' && front)) { S[w] = null; continue; }
      const lx = side * hw, lz = front ? hb : -hb, x = c.x + lx * hz + lz * hx, z = c.z - lx * hx + lz * hz, p = S[w];
      if (!p || p.kind !== kind) { S[w] = { x, y, z, k, kind }; continue; }
      const d = Math.hypot(x - p.x, z - p.z); if (d < 0.4) continue;
      if (d > 5 || Math.abs(y - p.y) > 1) { S[w] = { x, y, z, k, kind }; continue; }      // (a jump: a new trail)
      this.seg(p, x, y, z, k, kind === 'rut' ? 0.26 : 0.21, kind); p.x = x; p.y = y; p.z = z; p.k = k;
    }
  }
  seg(a, x, y, z, k, w, kind = 'tyre') {
    const dx = x - a.x, dz = z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2, i = this.head;
    this.pos.array.set([a.x - nx, a.y, a.z - nz, a.x + nx, a.y, a.z + nz, x - nx, y, z - nz, x + nx, y, z + nz], i * 12);
    const aa = Math.min(0.62, a.k * 0.62), ab = Math.min(0.62, k * 0.62), [r, g, b] = kind === 'rut' ? [0.16, 0.11, 0.06] : [0.05, 0.05, 0.05];
    this.col.array.set([r, g, b, aa, r, g, b, aa, r, g, b, ab, r, g, b, ab], i * 16);
    this.pos.addUpdateRange(i * 12, 12); this.col.addUpdateRange(i * 16, 16); this.dirty = true;
    this.head = (i + 1) % this.max; this.n = Math.min(this.max, this.n + 1);
  }
  // once a frame: what was added goes to the GPU
  update() {
    if (!this.dirty) return; this.dirty = false;
    this.pos.needsUpdate = true; this.col.needsUpdate = true; this.mesh.geometry.setDrawRange(0, this.n * 6);
  }
}
