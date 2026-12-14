// A mark on every waste-container stand of the city (data/city/containers.json, see citydata.js), to find them from above, where
// the containers themselves are less than a pixel: a green dot of the same size on the screen at any distance, and for the few
// stands nearest to the camera a label with the address and how many containers of which kind stand there.
// Off until the "Kontejnery" chip is pressed.
import * as THREE from 'three';
import { ORDER } from './city.js';

const KIND = ['komunál', 'plast', 'papír', 'sklo', 'bio', 'textil', 'kov', 'elektro', 'olej'];     // as the fractions of containers.json
const NEAR = 280, MAX_LABELS = 5;

export class ContainerMarks {
  // data: F.cityBins; ground(x, z): the height of the ground in the scene; labelsEl: the container of the labels; renderer: for the pixel ratio
  constructor({ scene, data, ground, labelsEl, renderer }) {
    this.ground = ground; this.labelsEl = labelsEl; this.renderer = renderer; this.v = new THREE.Vector3();
    const P = data.pads, n = P.length / 4; this.n = n; this.names = data.names || []; this.counts = data.counts || null; this.x = new Float32Array(n); this.z = new Float32Array(n);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { this.x[i] = P[4 * i] / 10; this.z[i] = P[4 * i + 1] / 10; pos[3 * i] = this.x[i]; pos[3 * i + 1] = 5; pos[3 * i + 2] = this.z[i]; }    // (the terrain is added in the shader: terrain.js)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill(); c.fillStyle = '#22b36b'; c.beginPath(); c.arc(32, 32, 23, 0, 7); c.fill();
    c.fillStyle = '#ffffff'; c.fillRect(24, 24, 16, 16); c.fillStyle = '#22b36b'; c.fillRect(27, 27, 10, 10);                              // a little container
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.PointsMaterial({ map: tex, size: 14, sizeAttenuation: false, transparent: true, alphaTest: 0.3, depthWrite: false });
    this.points = new THREE.Points(g, this.mat); this.points.renderOrder = ORDER.world + 3; this.points.frustumCulled = false; this.points.visible = false; this.points.name = 'containerMarks';
    scene.add(this.points);
    this.labels = []; this.enabled = false;
  }
  setEnabled(on) {
    this.enabled = !!on; this.points.visible = this.enabled;
    if (!on) for (const l of this.labels) l.el.style.display = 'none';
  }
  text(i) {
    const c = this.counts, name = this.names[i] || 'kontejnerové stání'; if (!c) return name;
    const parts = []; for (let k = 0; k < KIND.length; k++) if (c[9 * i + k] > 0) parts.push(KIND[k] + ' ' + c[9 * i + k]);
    return name + ' · ' + parts.join(', ');
  }
  update(camera, width, height) {
    if (!this.enabled) return;
    this.mat.size = 14 * this.renderer.getPixelRatio();
    // the stands nearest to the camera (within NEAR m) get a label
    const cx = camera.position.x, cz = camera.position.z, near = [];
    for (let i = 0; i < this.n; i++) { const d = Math.hypot(this.x[i] - cx, this.z[i] - cz); if (d < NEAR) near.push([d, i]); }
    near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, MAX_LABELS);
    for (let k = 0; k < MAX_LABELS; k++) {
      let l = this.labels[k]; if (!l) { const el = document.createElement('div'); el.className = 'lbl bin'; el.style.display = 'none'; this.labelsEl.appendChild(el); this.labels[k] = l = { el, i: -1 }; }
      const e = near[k]; let show = false;
      if (e) {
        const i = e[1]; this.v.set(this.x[i], this.ground(this.x[i], this.z[i]) + 3.2, this.z[i]); this.v.project(camera);
        if (this.v.z < 1 && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05) {
          show = true; if (l.i !== i) { l.i = i; l.el.textContent = this.text(i); }
          l.el.style.transform = `translate(${((this.v.x * 0.5 + 0.5) * width).toFixed(1)}px,${((-this.v.y * 0.5 + 0.5) * height).toFixed(1)}px) translate(-50%,-100%)`;
        }
      }
      const disp = show ? '' : 'none'; if (l.el.style.display !== disp) l.el.style.display = disp;
    }
  }
}
