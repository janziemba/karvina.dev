// The nitro of a tuned car (vehicles.js 'tuned', sim.js driveStep: c.nos while the boost burns): flames out of both
// tailpipes - an orange cone with a short blue core, flickering, drawn additively so that they glow by night and day.
// The tailpipes' place on the model is its spec.exh (x to either side, y, z in the car's own frame).
import * as THREE from 'three';

function tex(stops, streaks) {
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 128; const g = cv.getContext('2d');
  // (the texture is flipped: the bottom of the canvas is v = 0, the tailpipe; the top is the tip of the flame)
  const gr = g.createLinearGradient(0, 128, 0, 0); for (const [t, c] of stops) gr.addColorStop(t, c);
  g.fillStyle = gr; g.fillRect(0, 0, 32, 128);
  if (streaks) { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 14; i++) { const x = Math.random() * 32, w = 1 + Math.random() * 2.5, y = Math.random() * 60; g.fillStyle = `rgba(0,0,0,${0.25 + Math.random() * 0.4})`; g.fillRect(x, 0, w, y); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// the nitro bottle for the speedometer line: burning, or how full it is
export const nitroTxt = (c) => c.nos ? 'NITRO!' : `nitro ${Math.round((c.nitro ?? 1) * 100)} %` + (c.nitro >= 1 ? ' · Shift' : '');

export class NitroFX {
  constructor(scene) {
    // a flame's shape: as wide as the pipe at its mouth, swelling out a little and then drawn out to a point
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(Math.max(0.001, (0.55 + 0.9 * Math.sin(t * Math.PI * 0.85)) * Math.pow(1 - t, 0.55)), t)); }
    const geo = new THREE.LatheGeometry(pts, 14); geo.rotateX(-Math.PI / 2);      // from the pipe (z 0) back to the tip (z -1)
    const mat = (map, k) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(k, k, k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
    this.mOut = mat(tex([[0, 'rgba(255,250,235,1)'], [0.12, 'rgba(255,205,120,1)'], [0.42, 'rgba(255,120,30,0.9)'], [0.78, 'rgba(190,40,10,0.35)'], [1, 'rgba(60,0,0,0)']], true), 1.6);
    this.mCore = mat(tex([[0, 'rgba(235,245,255,1)'], [0.3, 'rgba(110,150,255,0.85)'], [0.7, 'rgba(40,60,255,0.2)'], [1, 'rgba(0,0,80,0)']], false), 1.4);
    this.geo = geo; this.scene = scene; this.pool = []; this.q = new THREE.Quaternion(); this.q2 = new THREE.Quaternion();
  }
  flame(i) {
    if (!this.pool[i]) {
      const g = new THREE.Group(), o = new THREE.Mesh(this.geo, this.mOut), c = new THREE.Mesh(this.geo, this.mCore);
      o.renderOrder = 5; c.renderOrder = 6; o.frustumCulled = c.frustumCulled = false; g.add(o, c); g.userData = { o, c }; this.scene.add(g); this.pool[i] = g;
    }
    return this.pool[i];
  }
  update(sim, cam) {
    let n = 0; const Y = THREE.Object3D.DEFAULT_UP, X = new THREE.Vector3(1, 0, 0);
    for (const c of sim.cars) {
      if (!c.live || !c.nos || n > 6) continue;
      if (Math.abs(c.x - cam.x) + Math.abs(c.z - cam.z) > 450) continue;
      const M = sim.models[c.mi], e = (M.spec && M.spec.exh) || [0.4, 0.3, -(M.glen || c.len) / 2];
      this.q.setFromAxisAngle(Y, c.yaw); if (c.pit) this.q.multiply(this.q2.setFromAxisAngle(X, -c.pit));
      const hx = Math.sin(c.yaw), hz = Math.cos(c.yaw), sp = Math.hypot(c.vx || 0, c.vz || 0);
      for (const sd of [1, -1]) {
        const g = this.flame(n++), x = e[0] * sd, L = (1.05 + Math.random() * 0.6) * (1 + Math.min(0.5, sp / 80));
        g.position.set(c.x + x * hz + e[2] * hx, (c.y || 0) + 0.015 + e[1], c.z - x * hx + e[2] * hz); g.quaternion.copy(this.q); g.visible = true;
        const { o, c: core } = g.userData, r = 0.085 + Math.random() * 0.03;
        o.scale.set(r, r, L); core.scale.set(r * 0.55, r * 0.55, L * (0.35 + Math.random() * 0.15));
      }
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
