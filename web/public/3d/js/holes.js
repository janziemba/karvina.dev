// Marks of shots: bullet holes in walls (a dark hole in a ring of chipped plaster) and cracked glass where a window was hit
// (a star of cracks round the hole). Flat quads facing out of the wall at the hit, the oldest replaced when there are too
// many. Heights are absolute (as the measured buildings): NO_TERRAIN.
import * as THREE from 'three';

function tex(draw) { const cv = document.createElement('canvas'); cv.width = cv.height = 128; draw(cv.getContext('2d')); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; }
const HOLE = () => tex((g) => {
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 60); gr.addColorStop(0, 'rgba(18,16,14,1)'); gr.addColorStop(0.16, 'rgba(30,27,24,0.95)'); gr.addColorStop(0.3, 'rgba(120,112,100,0.55)'); gr.addColorStop(0.62, 'rgba(200,192,180,0.28)'); gr.addColorStop(1, 'rgba(200,192,180,0)');
  g.fillStyle = gr; g.beginPath(); for (let a = 0; a <= 6.3; a += 0.3) { const r = 40 + Math.random() * 18; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.fill();
});
const CRACK = () => tex((g) => {
  g.strokeStyle = 'rgba(235,242,248,0.9)'; g.lineWidth = 1.4; g.lineCap = 'round';
  for (let i = 0; i < 11; i++) { let a = i / 11 * 6.283 + Math.random() * 0.4, x = 64, y = 64; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 6; s++) { a += (Math.random() - 0.5) * 0.5; const l = 6 + Math.random() * 6; x += Math.cos(a) * l; y += Math.sin(a) * l; g.lineTo(x, y); } g.stroke(); }
  for (const r of [12, 24, 38]) { g.beginPath(); for (let a = 0; a <= 6.3; a += 0.45) g.lineTo(64 + Math.cos(a) * r * (0.85 + Math.random() * 0.3), 64 + Math.sin(a) * r * (0.85 + Math.random() * 0.3)); g.globalAlpha = 0.6; g.stroke(); g.globalAlpha = 1; }
  g.fillStyle = 'rgba(10,12,14,0.95)'; g.beginPath(); g.arc(64, 64, 3.5, 0, 6.283); g.fill();
});

export class BulletMarks {
  constructor(max = 400) {
    this.max = max; this.i = [0, 0];
    const geo = new THREE.PlaneGeometry(1, 1);
    const mk = (map) => { const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); m.defines = { NO_TERRAIN: 1 }; return m; };
    this.meshes = [new THREE.InstancedMesh(geo, mk(HOLE()), max), new THREE.InstancedMesh(geo, mk(CRACK()), max / 2)];
    this.group = new THREE.Group(); this.group.name = 'bullet marks';
    for (const m of this.meshes) { m.count = 0; m.frustumCulled = false; m.renderOrder = 12; this.group.add(m); }
    this._o = new THREE.Object3D();
  }
  // kind 0: a hole in a wall, 1: cracked glass; x y z absolute, (nx, nz) the wall's outward normal
  add(kind, x, y, z, nx, nz, size) {
    const m = this.meshes[kind], cap = kind ? this.max / 2 : this.max, o = this._o;
    o.position.set(x + nx * 0.025, y, z + nz * 0.025); o.lookAt(x + nx, y, z + nz); o.rotateZ(Math.random() * 6.283);
    const s = size * (0.8 + Math.random() * 0.4); o.scale.set(s, s, 1); o.updateMatrix();
    const i = this.i[kind]; m.setMatrixAt(i, o.matrix); m.instanceMatrix.needsUpdate = true;
    this.i[kind] = (i + 1) % cap; m.count = Math.min(cap, Math.max(m.count, i + 1));
  }
}
