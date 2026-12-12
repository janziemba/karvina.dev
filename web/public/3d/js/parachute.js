// Jumping out of the plane: a short free fall, then a ram-air canopy opens over the jumper and glides down at about
// 8 m/s forward and 4.5 m/s down. A D steer, W runs faster and steeper, S brakes (a flare just above the ground lands
// softly), the space bar opens the canopy early. Heights are above the ground (as the plane's). On the ground - or on a
// roof - the jump is over (update returns 'landed').
import * as THREE from 'three';

const CELLS = 9, SPAN = 8.6, CHORD = 3.0, LIFT = 6.6;
// the canopy: a row of cells along an arc (its ends hang lower), in stripes
function canopyGeo() {
  const parts = [], cols = [new THREE.Color('#d6342c'), new THREE.Color('#f2efe6'), new THREE.Color('#2a5fb3')];
  for (let i = 0; i < CELLS; i++) {
    const u = (i + 0.5) / CELLS * 2 - 1, x = u * SPAN / 2, y = -0.95 * u * u, a = Math.atan(-1.9 * u * SPAN / 2 / (SPAN / 2) * 0.5);
    const g = new THREE.BoxGeometry(SPAN / CELLS * 1.04, 0.34, CHORD, 1, 1, 1);
    // a rounded nose: the front of the cell a little lower and thinner
    const P = g.attributes.position; for (let k = 0; k < P.count; k++) { const z = P.getZ(k), yy = P.getY(k); if (z > 0) P.setY(k, yy * 0.7 - 0.05); }
    g.rotateZ(a); g.translate(x, y, 0);
    const c = cols[i % 3], C = new Float32Array(P.count * 3); for (let k = 0; k < P.count; k++) { C[3 * k] = c.r; C[3 * k + 1] = c.g; C[3 * k + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3)); parts.push(g.toNonIndexed());
  }
  const n = parts.reduce((s, g) => s + g.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0; for (const g of parts) { g.computeVertexNormals(); pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return G;
}

export class Chute {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'parachute'; this.group.visible = false;
    this.canopy = new THREE.Mesh(canopyGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
    this.canopy.castShadow = true;
    // the lines: from the underside of every cell edge, front and back, down to the two risers at the shoulders
    this.anchors = [];
    for (let i = 0; i <= CELLS; i += 1) { const u = i / CELLS * 2 - 1; for (const z of [CHORD * 0.42, -CHORD * 0.1, -CHORD * 0.45]) this.anchors.push(new THREE.Vector3(u * SPAN / 2, -0.95 * u * u - 0.17, z)); }
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x2b2b2b, transparent: true, opacity: 0.75 }));
    this.lines.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.anchors.length * 6), 3));
    this.lines.frustumCulled = false; this.canopy.frustumCulled = false;
    this.group.add(this.canopy, this.lines);
    this.active = false;
  }
  // from the plane: where, how fast and which way
  start(x, y, z, vx, vy, vz, yaw) { Object.assign(this, { x, y, z, vx, vy, vz, yaw, t: 0, phase: 'free', deploy: 0, active: true }); this.group.visible = true; this.place(); }
  stop() { this.active = false; this.group.visible = false; }
  // I: { turn -1 left .. +1 right, fwd -1 brake .. +1 faster, open }
  update(dt, I, heightAt) {
    if (!this.active) return null;
    this.t += dt;
    if (this.phase === 'free') {
      // falling: gravity against the air (about 190 km/h at most), the plane's speed lost to the air; A D turn a little
      this.vy -= (9.81 - 0.0039 * this.vy * this.vy) * dt; this.vy = Math.max(this.vy, -55);
      const k = Math.exp(-dt * 0.35); this.vx *= k; this.vz *= k; this.yaw -= (I.turn || 0) * 1.2 * dt;
      if (this.t > 1.6 || (I.open && this.t > 0.25) || this.y < 120) { this.phase = 'open'; this.deploy = 0; }
    } else {
      this.deploy = Math.min(1, this.deploy + dt / 0.9);
      this.yaw -= (I.turn || 0) * 0.85 * dt;
      const f = I.fwd || 0, near = this.y < 6, vh = 8 + 3 * f, vyT = f < 0 ? (near ? -1.2 : -3.4) : -(4.5 + 2 * f);
      const k = 1 - Math.exp(-dt * (0.6 + 2.6 * this.deploy));             // the opening shock: the speed comes to the canopy's
      this.vx += (Math.sin(this.yaw) * vh - this.vx) * k; this.vz += (Math.cos(this.yaw) * vh - this.vz) * k; this.vy += (vyT - this.vy) * k;
    }
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    const roof = heightAt ? heightAt(this.x, this.z) : 0, floor = roof > 0 ? roof : 0;
    if (this.y <= floor) { this.y = floor; this.landedOn = roof > 0 ? 'střecha' : 'zem'; this.place(); return 'landed'; }
    this.place();
    return null;
  }
  place() {
    const G = this.group; G.position.set(this.x, this.y, this.z); G.rotation.set(0, this.yaw, 0);
    const d = this.deploy, s = 0.15 + 0.85 * d, open = this.phase !== 'free';
    this.canopy.visible = this.lines.visible = open;
    if (!open) return;
    // the canopy rises out of the pack and spreads; it leans into a turn
    this.canopy.position.set(0, 1.6 + LIFT * (0.35 + 0.65 * d), 0.4 * d); this.canopy.scale.set(s, 0.6 + 0.4 * d, 0.5 + 0.5 * d);
    this.canopy.rotation.set(-0.12 * d, 0, 0);
    const A = this.lines.geometry.attributes.position.array, v = new THREE.Vector3(); let o = 0;
    for (const a of this.anchors) {
      v.copy(a).multiply(this.canopy.scale).applyEuler(this.canopy.rotation).add(this.canopy.position);
      A[o++] = v.x; A[o++] = v.y; A[o++] = v.z; A[o++] = a.x > 0 ? 0.22 : -0.22; A[o++] = 1.55; A[o++] = 0.02;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}
