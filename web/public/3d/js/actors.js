// Drawing of the simulated traffic, parked cars and people (instanced, one mesh per model).
import { terrainU, T as TH } from './terrain.js';
import * as THREE from 'three';
import { ORDER } from './city.js';
import { vehicleCatalogue, vehicleMaterial, pickPaint, trailerGeo, planeGeo, propGeo } from './vehicles.js';
import { PEOPLE, personGeometry, peopleMaterial, peopleDepthMaterial, buildDog, PAL, uniformColors } from './people.js';
import { HUMAN_ME } from './humans.js';
import { punch, lieDown } from './moves.js';
// what the realistic figures (humans.js) can do: walk, stand, run, sit, walk a dog, phone, aim, hold a hose
const HMODE = { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 6: 1, 7: 1, 11: 1, 12: 1, 13: 1 };
const PROPS_ONLY = 4096;          // flag for the old figure: only its props (pram, bicycle, umbrella), the body hidden
import { TrafficSim, CrowdSim } from './sim.js';

const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), XA = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();
const srgb = (hex) => { col.set(hex); return [col.r, col.g, col.b]; };

function instMesh(geo, mat, n, attrs, color = true) {
  const g = geo.clone();
  for (const [name, size] of attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); }
  const mesh = new THREE.InstancedMesh(g, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (color) { mesh.setColorAt(0, col.set(0xffffff)); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); }
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = ORDER.world; mesh.count = 0; mesh.visible = false;
  return mesh;
}

// the dark patch a vehicle leaves on the ground under itself in any light
function contactShadows(n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2)); g.setIndex([0, 2, 1, 0, 3, 2]);
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...terrainU }, defines: { GROUND_LAYER: 1 },
    vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vUv; void main(){ vUv = uv; vec4 tw = modelMatrix * instanceMatrix * vec4(position, 1.); tw.y += terrainH((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xz) - terrainLift(); gl_Position = projectionMatrix * viewMatrix * tw;\n#include <logdepthbuf_vertex>\n}',
    fragmentShader: '#include <logdepthbuf_pars_fragment>\nvarying vec2 vUv; void main(){\n#include <logdepthbuf_fragment>\nvec2 a = abs(vUv); float e = (1. - smoothstep(0.6, 1., a.x)) * (1. - smoothstep(0.72, 1., a.y)); gl_FragColor = vec4(0., 0., 0., 0.6 * e * e); }' });
  const m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; m.renderOrder = ORDER.pools; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m;
}

// ---------------------------------------------------------------- moving traffic
export class Traffic {
  constructor(graph, U, max, F, shared, extraBus = 0, extraPark = 0) {
    this.U = U; this.models = vehicleCatalogue(); this.shared = shared;
    this.sim = new TrafficSim(graph, this.models, max, F, shared, extraBus, extraPark); this.cars = this.sim.cars; max = this.cars.length;
    const mat = vehicleMaterial(U, 'vehicle'), per = this.models.map(() => 0);
    for (const c of this.cars) per[c.mi]++;
    this.group = new THREE.Group(); this.group.name = 'traffic';
    this.meshes = this.models.map((m, i) => { if (!per[i]) return null; const mesh = instMesh(m.geo(0), mat, per[i], [['iV', 2], ['iD', 4]]); this.group.add(mesh); return mesh; });
    // the imported cars (vehicles.js loadCarPack) are detailed: past 60 m their simpler copy is drawn instead
    this.far = this.models.map((m, i) => { if (!per[i] || !(m.spec && m.spec.imported)) return null; const mesh = instMesh(m.geo(1), mat, per[i], [['iV', 2], ['iD', 4]]); this.group.add(mesh); return mesh; });
    // the semi-trailers of the articulated lorries
    { let nt = 0; this.models.forEach((m, i) => { if (m.trailer) nt += per[i]; }); this.trailers = nt ? instMesh(trailerGeo(), mat, nt, [['iV', 2]]) : null; if (this.trailers) this.group.add(this.trailers); }
    // headlight pools on the road
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute([-0.8, 0.1, 0, 0.8, 0.1, 0, 4.5, 0.1, 24, -4.5, 0.1, 24], 3));
    bg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); bg.setIndex([0, 2, 1, 0, 3, 2]);
    const bmat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uOn: U.uLampOn, uWet: U.uWet, ...terrainU }, defines: { GROUND_LAYER: 1 },
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vUv; void main(){ vUv = uv; vec4 tw = modelMatrix * instanceMatrix * vec4(position, 1.); tw.y += terrainH((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xz) - terrainLift(); gl_Position = projectionMatrix * viewMatrix * tw;\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: '#include <logdepthbuf_pars_fragment>\nuniform float uOn, uWet; varying vec2 vUv; void main(){\n#include <logdepthbuf_fragment>\nfloat a = (1. - vUv.y) * (1. - vUv.y) * smoothstep(0., 0.3, vUv.x) * smoothstep(1., 0.7, vUv.x) * smoothstep(0., 0.08, vUv.y); gl_FragColor = vec4(vec3(1., 0.92, 0.75) * a * uOn * (0.1 + 0.16 * uWet), 1.); }',
    });
    this.beams = new THREE.InstancedMesh(bg, bmat, max); this.beams.frustumCulled = false; this.beams.renderOrder = ORDER.pools; this.beams.count = 0;
    this.beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(this.beams);
    this.under = contactShadows(max + 4); this.group.add(this.under);
    this.active = 0;
  }
  randomCar() { return this.sim.randomCar(); }
  // a knocked person as a ragdoll (ragdoll.js): started from the frame it was last drawn in, pushed by the blow; the person's
  // place follows the pelvis; while getting up the doll is eased into a standing pose. false: no doll (no avatar, no room)
  ragdoll(H, p, cam, sim) {
    const A = H.avatarOf(p); if (!A) return false;
    let r = H.ragGet(p);
    if (!r) {
      if (p.ko.ph > 0) return false;                                     // (only from the moment of the blow)
      const k = p.ko, sp = Math.hypot(k.vx, k.vz), y0 = p.y || 0, ax = p.x, az = p.z, g0 = TH(ax, az), inside = sim.shared.inside;
      const row = p.hRow ?? (A.clips.idle ? A.clips.idle.row : 0);
      r = H.ragStart(p, A, row, ax, y0, az, p.yaw, 1.76 * p.scale, new THREE.Vector3(k.vx, 0, k.vz), { ground: (x, z) => TH(x + ax, z + az) - g0 + y0, inside: inside ? (x, z) => inside(x, z) : null, kind: k.kind || (sp > 4.5 && !k.fist ? 'car' : 'push'), spin: (p.i % 2 ? 1 : -1) * Math.min(3, sp * 0.25) });
      if (!r) return false; p.ragOn = true;
    }
    const c = r.rd.centre(); p.x = r.ax + c.x; p.z = r.az + c.z;
    if (p.ko.ph === 2) {
      if (!r.rd.target) { p.yaw = r.rd.facing(); const s = 1.76 * p.scale / A.height, st = A.clips.idle ? A.clips.idle.row : 0; r.rd.standUp(st, m4.compose(v3.set(c.x, r.y, c.z), q.setFromAxisAngle(Y, p.yaw), s3.set(s, s, s)), A.clips.sit ? A.clips.sit.row : -1); }
      r.rd.blend = 1 - p.ko.lie;
    }
    return H.ragDraw(p, cam);
  }
  update(dt, focus, cam, opts) {
    const sim = this.sim; sim.update(Math.min(dt, 0.1), focus, cam, opts); this.active = sim.active;
    const n = this.meshes.map(() => 0), nf = this.meshes.map(() => 0); let nb = 0, nu = 0, nt = 0; const lamps = this.U.uLampOn.value > 0.05;
    for (const c of sim.cars) {
      if (!c.live) continue;
      const far = this.far[c.mi] && Math.abs(c.x - cam.x) + Math.abs(c.z - cam.z) + Math.abs(cam.y) * 0.5 > 60 && !c.manual;
      const mesh = far ? this.far[c.mi] : this.meshes[c.mi], i = far ? nf[c.mi]++ : n[c.mi]++, model = this.models[c.mi], glen = model.glen || model.len;
      // heading, then nose up or down with the slope, then the lean (out of a bend, and with the ground across)
      q.setFromAxisAngle(Y, c.yaw); if (c.pit) q.multiply(q2.setFromAxisAngle(XA, -c.pit)); if (c.roll || c.bank) q.multiply(q2.setFromAxisAngle(Z, (c.roll || 0) - (c.bank || 0)));
      const sc = c.sc !== undefined && c.sc < 1 ? c.sc : 1;                  // (a bus turning round at a terminus shrinks away and comes back)
      m4.compose(v3.set(c.x, c.y + 0.015, c.z), q, sc < 1 ? s3.set(sc, sc, sc) : ONE); mesh.setMatrixAt(i, m4);
      if (sc === 1 && Math.abs(c.x - cam.x) + Math.abs(c.z - cam.z) < 380) { m4.compose(v3.set(c.x, c.y + 0.07, c.z), q, s3.set(model.wid * 0.5 + (c.cls === 'moto' ? 0.05 : 0.3), 1, glen * 0.5 + 0.32)); this.under.setMatrixAt(nu++, m4); }
      if (c.newColor || !c.paint) { c.paint = srgb(model.colors ? model.colors[Math.floor(Math.random() * model.colors.length)] : pickPaint(Math.random())); const k = 0.86 + Math.random() * 0.24, w = (Math.random() - 0.5) * 0.08; c.paint = [c.paint[0] * k * (1 + w), c.paint[1] * k, c.paint[2] * k * (1 - w)]; c.newColor = false; c.tarp = null; }      // no two cars quite the same shade
      mesh.instanceColor.array.set(c.paint, i * 3);
      const iv = mesh.geometry.attributes.iV.array; iv[i * 2] = c.dist; iv[i * 2 + 1] = c.brake + (c.em ? 2 : 0);
      { const id = mesh.geometry.attributes.iD.array, d = c.dmg; if (d) { id[i * 4] = d[0]; id[i * 4 + 1] = d[1]; id[i * 4 + 2] = Math.round(d[3] * 63) + Math.min(0.999, d[2]); id[i * 4 + 3] = c.burnt ? -glen * 0.5 : glen * 0.5; } else id[i * 4 + 3] = 0; }
      if (model.trailer && this.trailers && c.tyaw !== undefined && nt < this.trailers.instanceMatrix.count) {
        // the trailer: from the fifth wheel (tkx, tkz) back along its own heading; its body has a colour of its own
        const T = this.trailers, k = nt++, tx = c.tkx - Math.sin(c.tyaw) * 3.85, tz = c.tkz - Math.cos(c.tyaw) * 3.85;
        if (!c.tarp) c.tarp = srgb(['#dfe2e4', '#2a5a9a', '#b8302a', '#e3e0d6', '#3a3f45', '#e0a020', '#2f7a4a', '#c8ccd0'][Math.floor(Math.random() * 8)]);
        m4.compose(v3.set(tx, c.y + 0.015, tz), q2.setFromAxisAngle(Y, c.tyaw), ONE); T.setMatrixAt(k, m4); T.instanceColor.array.set(c.tarp, k * 3);
        const tv = T.geometry.attributes.iV.array; tv[k * 2] = c.dist; tv[k * 2 + 1] = c.brake;
        if (Math.abs(tx - cam.x) + Math.abs(tz - cam.z) < 380) { m4.compose(v3.set(tx - Math.sin(c.tyaw) * 1.6, c.y + 0.07, tz - Math.cos(c.tyaw) * 1.6), q2, s3.set(1.6, 1, 7.1)); this.under.setMatrixAt(nu++, m4); }
      }
      if (lamps && sc === 1) { m4.compose(v3.set(c.x + Math.sin(c.yaw) * glen * 0.48, c.y + 0.02, c.z + Math.cos(c.yaw) * glen * 0.48), q.setFromAxisAngle(Y, c.yaw), c.cls === 'moto' ? s3.set(0.5, 1, 0.9) : ONE); this.beams.setMatrixAt(nb++, m4); }
    }
    const fin = (mesh, cnt) => { if (!mesh) return; mesh.count = cnt; mesh.visible = cnt > 0; if (cnt) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.geometry.attributes.iV.needsUpdate = true; mesh.geometry.attributes.iD.needsUpdate = true; } };
    this.meshes.forEach((mesh, k) => fin(mesh, n[k])); this.far.forEach((mesh, k) => fin(mesh, nf[k]));
    if (this.trailers) { const T = this.trailers; T.count = nt; T.visible = nt > 0; if (nt) { T.instanceMatrix.needsUpdate = true; T.instanceColor.needsUpdate = true; T.geometry.attributes.iV.needsUpdate = true; } }
    this.beams.count = nb; this.beams.visible = nb > 0; if (nb) this.beams.instanceMatrix.needsUpdate = true;
    this.under.count = nu; this.under.visible = nu > 0; if (nu) this.under.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- the airplane of the 'Letadlo' view
// A simple flying machine: the throttle sets the pull, drag grows with the square of the speed, the nose says where it goes
// as long as it flies faster than it stalls (about 85 km/h; slower, it sinks and drops its nose). Banking turns it. It can
// roll on its wheels, take off and land on any open ground; a hard or crooked landing, a house or a too steep descent ends
// the flight. Heights are above the ground under the plane.
const E3 = new THREE.Euler(), qP = new THREE.Quaternion(), vP = new THREE.Vector3();
export class Plane {
  constructor(U) {
    const mat = vehicleMaterial(U, 'vehicle');
    this.body = instMesh(planeGeo(), mat, 1, [['iV', 2], ['iD', 4]]); this.prop = instMesh(propGeo(), mat, 1, [['iV', 2], ['iD', 4]]); this.under = contactShadows(1);
    this.group = new THREE.Group(); this.group.name = 'plane'; this.group.add(this.body, this.prop, this.under); this.group.visible = false;
    for (const mesh of [this.body, this.prop]) { mesh.instanceColor.array.set(srgb('#f1f0ea'), 0); mesh.count = 1; mesh.visible = true; }
    this.VS = 24; this.reset(0, 260, Math.PI);
  }
  reset(x, z, yaw) { Object.assign(this, { x, z, y: 170, yaw, pitch: 0, roll: 0, v: 44, thr: 0.62, vy: 0, crashed: false, ground: false, spin: 0, dist: 0, why: '', engine: 1, engStart: 0, parked: false, mine: true }); }
  // standing on the ground with the engine off (where it was left, or on its meadow: home)
  park(x, z, yaw) { Object.assign(this, { x, z, y: 0, yaw, pitch: 0, roll: 0, v: 0, thr: 0, vy: 0, crashed: false, ground: true, spin: 0, dist: 0, why: '', engine: 0, engStart: 0, parked: true, mine: false }); this.update(0, { thr: 0, pitch: 0, roll: 0, brake: true }, () => 0); }
  goHome() { const h = this.home; if (h) this.park(h.x, h.z, h.yaw); }
  // the engine: a couple of seconds of the starter turning the propeller over, then it runs
  startEngine() { if (!this.engine && !(this.engStart > 0)) { this.engStart = 2.2; this.thr = 0; } }
  crash(why, floor = 0) { this.crashed = true; this.why = why; this.bang = Math.max(6, this.v * 0.5); this.v = 0; this.vy = 0; this.y = Math.max(this.y, floor); this.thr = 0; }
  // I: { pitch: +1 nose up .. -1 down, roll: +1 right .. -1 left, thr: +1 more .. -1 less, brake }
  update(dt, I, heightAt) {
    const g = 9.81, vs = this.VS, cl = (x, a, b) => Math.max(a, Math.min(b, x));
    if (!this.crashed) {
      const eff = cl(this.v / 26, 0.12, 1.25);
      if (this.engStart > 0) { this.engStart -= dt; if (this.engStart <= 0) { this.engStart = 0; this.engine = 1; } }
      this.thr = cl(this.thr + I.thr * 0.6 * dt, 0, 1);
      const thrust = this.engine ? this.thr * 5.2 : 0;
      if (this.ground) {
        this.roll += -this.roll * (1 - Math.exp(-dt * 6)); this.yaw -= I.roll * 0.7 * Math.min(1, this.v / 6) * dt;
        const fly = this.v > vs * 1.03;
        this.pitch = cl(this.pitch + (fly ? Math.max(0, I.pitch) * 0.45 * dt : -this.pitch * 3 * dt), 0, 0.3);
        this.v += (thrust - 0.0014 * this.v * this.v - (this.v > 0.05 ? (I.brake ? 6.5 : this.thr < 0.25 ? 1.1 : 0.35) : 0)) * dt; if (this.v < 0) this.v = 0;      // (rolling out on idle: grass and wheels slow it)
        if (fly && this.pitch > 0.05) { this.ground = false; this.y = 0.06; }
      } else {
        this.roll = cl(this.roll + I.roll * 1.4 * eff * dt - (I.roll ? 0 : this.roll * 0.8 * dt), -1.05, 1.05);
        this.pitch = cl(this.pitch + I.pitch * 0.8 * eff * dt - (1 - Math.cos(this.roll)) * 0.2 * dt - (this.v < vs ? (1 - this.v / vs) * 0.9 * dt : 0) - (I.pitch ? 0 : this.pitch * 0.12 * dt), -1.2, 1.0);
        this.yaw -= g * Math.tan(this.roll) / Math.max(this.v, 16) * dt;
        this.v = Math.max(3, this.v + (thrust - 0.0014 * this.v * this.v - g * Math.sin(this.pitch)) * dt);
        this.vy = this.v * Math.sin(this.pitch) - Math.max(0, 1 - (this.v / vs) ** 2) * 14;
        if (this.vy < 0 && this.y < 8) this.vy *= 0.55 + 0.45 * this.y / 8;          // the cushion of air under the wings just above the ground
        this.y += this.vy * dt;
      }
      const vh = this.v * (this.ground ? 1 : Math.cos(this.pitch)); this.x += Math.sin(this.yaw) * vh * dt; this.z += Math.cos(this.yaw) * vh * dt;
      if (this.ground) this.dist = (this.dist + this.v * dt) % 4096;
      const hb = heightAt(this.x, this.z);
      if (hb > 0 && this.y < hb + 0.5) this.crash('budova', hb);
      else if (!this.ground && this.y <= 0) {
        this.y = 0;
        if (this.vy < -7.5 || this.pitch < -0.32 || Math.abs(this.roll) > 0.6) this.crash('země');
        else {
          // down: a hard landing only bumps; the pilot takes the power off (E gives it back for a touch-and-go)
          if (this.vy < -3.5) this.bang = Math.min(5.5, -this.vy * 0.6);
          this.ground = true; this.pitch = Math.max(0, this.pitch); this.roll *= 0.5; this.vy = 0; this.thr = Math.min(this.thr, 0.08);
        }
      }
      this.spin += (this.engine ? 8 + this.thr * 60 : this.engStart > 0 ? (2.2 - this.engStart) * 9 : 0) * dt;
    } else { this.pitch += (-0.22 - this.pitch) * (1 - Math.exp(-dt * 6)); this.roll += (0.2 - this.roll) * (1 - Math.exp(-dt * 6)); }
    E3.set(-this.pitch, this.yaw, this.roll, 'YXZ'); q.setFromEuler(E3);
    m4.compose(v3.set(this.x, this.y + 0.02, this.z), q, ONE); this.body.setMatrixAt(0, m4);
    vP.set(0, 1.22, 3.36).applyQuaternion(q); qP.setFromAxisAngle(Z, this.spin); q2.copy(q).multiply(qP);
    m4.compose(v3.set(this.x + vP.x, this.y + 0.02 + vP.y, this.z + vP.z), q2, ONE); this.prop.setMatrixAt(0, m4);
    for (const mesh of [this.body, this.prop]) { const iv = mesh.geometry.attributes.iV.array; iv[0] = this.dist; iv[1] = 0; mesh.geometry.attributes.iV.needsUpdate = true; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
      const id = mesh.geometry.attributes.iD.array; if (this.crashed) { id[0] = 1; id[1] = 0.6; id[2] = 63 + 0.8; id[3] = -3.6; } else id.fill(0); mesh.geometry.attributes.iD.needsUpdate = true; }
    const lowY = this.y < 25; this.under.count = lowY ? 1 : 0; this.under.visible = lowY;
    if (lowY) { m4.compose(v3.set(this.x, 0.07, this.z), q.setFromAxisAngle(Y, this.yaw), s3.set(3.2 * (1 - this.y / 40), 1, 3.6 * (1 - this.y / 40))); this.under.setMatrixAt(0, m4); this.under.instanceMatrix.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- a light aircraft passing over the town
// Now and then (every few minutes of daylight in fair weather) a small high-wing plane crosses the sky in a straight line,
// 350–750 m above the ground, at 170–210 km/h, banking a little as pilots do. Same model as the 'Letadlo' view.
const OF_COLS = ['#f1f0ea', '#f4f4f2', '#e9e4d6', '#f1f0ea', '#dfe6ee', '#f3ece0'];
export class Overflight {
  constructor(U) {
    const mat = vehicleMaterial(U, 'vehicle');
    this.body = instMesh(planeGeo(), mat, 1, [['iV', 2], ['iD', 4]]); this.prop = instMesh(propGeo(), mat, 1, [['iV', 2], ['iD', 4]]);
    this.group = new THREE.Group(); this.group.name = 'overflight'; this.group.add(this.body, this.prop); this.group.visible = false;
    for (const mesh of [this.body, this.prop]) { mesh.count = 1; mesh.visible = true; mesh.frustumCulled = false; mesh.castShadow = false; }
    this.on = false; this.wait = 70 + Math.random() * 150; this.spin = 0; this.sound = 0; this.dop = 1;
  }
  start(cam) {
    const yaw = Math.random() * Math.PI * 2, off = (Math.random() * 2 - 1) * 1600, L = 6500;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    Object.assign(this, { on: true, yaw, x: cam.x - fx * L + fz * off, z: cam.z - fz * L - fx * off, y: 350 + Math.random() * 400, v: 47 + Math.random() * 11,
      roll: 0, rollT: 0, turnT: 4 + Math.random() * 8, bob: Math.random() * 6, end: 2 * L });
    const c = OF_COLS[Math.floor(Math.random() * OF_COLS.length)]; for (const mesh of [this.body, this.prop]) { mesh.instanceColor.array.set(srgb(c), 0); mesh.instanceColor.needsUpdate = true; }
    this.group.visible = true;
  }
  // ok: daylight and weather fit for a pleasure flight
  update(dt, cam, ok) {
    this.sound = 0;
    if (!this.on) { this.wait -= dt; if (this.wait <= 0) { if (ok) this.start(cam); else this.wait = 45; } return; }
    // a gentle turn now and then (a few degrees), otherwise straight and level with a slight bob
    this.turnT -= dt; if (this.turnT < 0) { this.rollT = Math.random() < 0.5 ? 0 : (Math.random() * 2 - 1) * 0.22; this.turnT = 6 + Math.random() * 12; }
    this.roll += (this.rollT - this.roll) * (1 - Math.exp(-dt * 0.8));
    this.yaw -= 9.81 * Math.tan(this.roll) / this.v * dt;
    const d = this.v * dt; this.x += Math.sin(this.yaw) * d; this.z += Math.cos(this.yaw) * d; this.end -= d; this.bob += dt;
    const y = this.y + Math.sin(this.bob * 0.4) * 2.5; this.spin += 70 * dt;
    E3.set(0.03 * Math.sin(this.bob * 0.3), this.yaw, this.roll, 'YXZ'); q.setFromEuler(E3);
    m4.compose(v3.set(this.x, y, this.z), q, ONE); this.body.setMatrixAt(0, m4);
    vP.set(0, 1.22, 3.36).applyQuaternion(q); qP.setFromAxisAngle(Z, this.spin); q2.copy(q).multiply(qP);
    m4.compose(v3.set(this.x + vP.x, y + vP.y, this.z + vP.z), q2, ONE); this.prop.setMatrixAt(0, m4);
    for (const mesh of [this.body, this.prop]) mesh.instanceMatrix.needsUpdate = true;
    // the drone of its engine where the camera is (distance and the Doppler shift; sound itself in sound.js)
    const dx = this.x - cam.x, dy = y - cam.y, dz = this.z - cam.z, D = Math.hypot(dx, dy, dz);
    const vr = (Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz) / Math.max(D, 1) * this.v;            // + moving away
    this.sound = Math.max(0, 1 - D / 2600) ** 2; this.dop = 343 / (343 + vr);
    if (this.end < 0) { this.on = false; this.group.visible = false; this.wait = 180 + Math.random() * 420; }
  }
}

// ---------------------------------------------------------------- parked cars
// The plainest car, for parked cars far away: dark tyres, the painted body and the glasshouse (parts as in vehicles.js:
// 0 paint, 1 glass, 9 black). 36 triangles instead of about 700.
function boxCar(S) {
  const L = S.L || 4.3, W = S.W || 1.8, H = S.H || 1.5, parts = [[W * 0.96, 0.32, L * 0.8, 0.2, 0, 9], [W, H * 0.5 - 0.18, L, 0.3 + (H * 0.5 - 0.18) / 2, 0, 0], [W * 0.86, H * 0.42, L * 0.52, H * 0.5 + 0.12 + H * 0.21, -L * 0.04, 1]];
  const pos = [], nrm = [], prt = [], idx = [];
  for (const [w, h, l, y, z, part] of parts) { const g = new THREE.BoxGeometry(w, h, l).translate(0, y, z), P = g.attributes.position.array, N = g.attributes.normal.array, base = pos.length / 3;
    for (let i = 0; i < P.length; i++) { pos.push(P[i]); nrm.push(N[i]); } for (let i = 0; i < P.length / 3; i++) prt.push(part); for (const i of g.index.array) idx.push(base + i); g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(prt, 1)); g.setAttribute('aWheel', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx); return g;
}
const fwd = new THREE.Vector3(), toV = new THREE.Vector3();
export class Parked {
  constructor(list, U, workRings = []) {
    const models = vehicleCatalogue().filter(m => (m.cls === 'car' || m.cls === 'van') && !m.noPark && m.len <= 5.0);
    let tw = 0; for (const m of models) tw += m.w;
    const N = list.length / 4, C = 250; this.C = C; this.N = N; this.models = models;
    this.px = new Float32Array(N); this.pz = new Float32Array(N); this.yaw = new Float32Array(N); this.mi = new Uint8Array(N); this.paint = new Float32Array(N * 3);
    this.work = new Uint8Array(N); this.rank = new Float32Array(N); this.occ = { home: 1, work: 1 };
    // kind of each place (0 homes, 1 work, 2 shops), whether a car stands on it, the share taken and the turnover per kind (sim.js setParking)
    this.kind = this.work; this.on = new Uint8Array(N); this.tgt = [0.8, 0.6, 0.5]; this.turn = [1 / 5000, 1 / 5000, 1 / 1500]; this.dirty = false; this.started = false; this.px0 = 0; this.pz0 = 0;
    // places inside shop, office, factory and school grounds fill by day and empty at night; the rest belong to homes
    const WR = workRings.map((r) => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); } return { r, x0, z0, x1, z1 }; });
    const inWork = (x, z) => { for (const { r, x0, z0, x1, z1 } of WR) { if (x < x0 || x > x1 || z < z0 || z > z1) continue; let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; if (c) return true; } return false; };
    this.cells = new Map(); const per = models.map(() => 0);
    const h = (n, k) => { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < N; i++) {
      const x = list[i * 4] / 10, z = list[i * 4 + 1] / 10, hs = list[i * 4 + 3] + i * 7;
      let r = h(hs, 1) * tw, mi = 0; for (; mi < models.length - 1; mi++) { r -= models[mi].w; if (r <= 0) break; }
      const m = models[mi];
      const kd = Math.floor(list[i * 4 + 3] / 1000); this.work[i] = kd > 0 ? Math.min(2, kd) : inWork(x, z) ? 1 : 0; this.rank[i] = h(hs, 6);
      this.px[i] = x; this.pz[i] = z; this.yaw[i] = list[i * 4 + 2] / 1000 + (h(hs, 2) < 0.5 ? Math.PI : 0) + (h(hs, 3) - 0.5) * 0.05; this.mi[i] = mi; per[mi]++;
      this.paint.set(srgb(m.colors ? m.colors[Math.floor(h(hs, 4) * m.colors.length)] : pickPaint(h(hs, 4))), i * 3);
      const key = Math.floor(x / C) + ',' + Math.floor(z / C); let c = this.cells.get(key); if (!c) this.cells.set(key, c = { cx: (Math.floor(x / C) + 0.5) * C, cz: (Math.floor(z / C) + 0.5) * C, ids: [] }); c.ids.push(i);
    }
    const mat = vehicleMaterial(U, 'parked');
    this.group = new THREE.Group(); this.group.name = 'parked';
    this.far = models.map((m, i) => { const mesh = instMesh(m.geo(1), mat, Math.max(1, per[i]), [['iV', 2]]); mesh.geometry.attributes.iV.array.fill(-1); this.group.add(mesh); return mesh; });
    this.near = models.map((m, i) => { const mesh = instMesh(m.geo(0), mat, Math.max(1, Math.min(per[i], 260)), [['iV', 2]]); mesh.geometry.attributes.iV.array.fill(-1); this.group.add(mesh); return mesh; });
    this.box = models.map((m, i) => { const mesh = instMesh(boxCar(m.spec || {}), mat, Math.max(1, per[i]), [['iV', 2]]); mesh.geometry.attributes.iV.array.fill(-1); mesh.castShadow = false; this.group.add(mesh); return mesh; });
    this.lastF = new THREE.Vector3();
    this.under = contactShadows(1600); this.group.add(this.under);
    this.pm = models;
    this.last = new THREE.Vector3(1e9, 0, 0); this.lastR = 0;
  }
  // a car arrives at place i or leaves it (the traffic simulation drives it there and away)
  flip(i, on, mi = -1, paint = null, yaw = null) { this.on[i] = on ? 1 : 0; if (on) { if (mi >= 0) this.mi[i] = mi; if (paint) this.paint.set(paint, i * 3); if (yaw !== null) this.yaw[i] = yaw; } this.dirty = true; }
  // The share of places taken follows the hour. Out of sight the cars are simply there or not; close to the viewer nothing
  // appears or vanishes by itself: there the cars of the simulation drive in and out (sim.js parking).
  retarget(cam, occ) {
    const sh = occ.shop === undefined ? occ.work : occ.shop, first = !this.started; this.started = true;
    this.tgt[0] = occ.home; this.tgt[1] = occ.work; this.tgt[2] = sh;
    const a = occ.cars === undefined ? 0.6 : occ.cars; this.turn[0] = (0.05 + a) / 7000; this.turn[1] = (0.05 + a) / 7000; this.turn[2] = (0.08 + sh) / 1300;
    const nearR = cam.y > 260 ? 0 : 290; let ch = false;
    for (let i = 0; i < this.N; i++) { const want = this.rank[i] <= this.tgt[this.kind[i]] ? 1 : 0; if (want === this.on[i]) continue; if (!first && Math.abs(this.px[i] - cam.x) < nearR && Math.abs(this.pz[i] - cam.z) < nearR) continue; this.on[i] = want; ch = true; }
    if (ch) this.dirty = true;
  }
  // view: the camera itself. Cars behind it are not drawn (only those close enough to throw a shadow into the view), and
  // past midR they are plain boxes without shadows.
  update(cam, occ = null, view = null) {
    const R = cam.y > 900 ? 0 : 520 + cam.y * 0.6, nearR = 75, midR = 230 + cam.y * 0.4;
    const changed = occ && (!this.started || Math.abs(occ.home - this.occ.home) > 0.004 || Math.abs(occ.work - this.occ.work) > 0.004 || Math.abs((occ.shop || 0) - (this.occ.shop || 0)) > 0.004 || Math.hypot(cam.x - this.px0, cam.z - this.pz0) > 60);
    if (changed) { this.occ = { home: occ.home, work: occ.work, shop: occ.shop }; this.px0 = cam.x; this.pz0 = cam.z; this.retarget(cam, occ); }
    let cone = -2; if (view) { view.getWorldDirection(fwd); const half = Math.atan(Math.tan(view.fov * Math.PI / 360) * Math.hypot(1, view.aspect)); cone = Math.cos(Math.min(Math.PI * 0.95, half + 0.26)); }
    if (!this.dirty && Math.hypot(cam.x - this.last.x, cam.z - this.last.z) < 18 && Math.abs(R - this.lastR) < 40 && (!view || fwd.dot(this.lastF) > 0.995)) return;
    this.dirty = false; this.last.copy(cam); this.lastR = R; if (view) this.lastF.copy(fwd);
    const nf = this.far.map(() => 0), nn = this.near.map(() => 0), nb = this.box.map(() => 0); let nu = 0;
    if (R > 0) for (const c of this.cells.values()) {
      if (Math.hypot(c.cx - cam.x, c.cz - cam.z) > R + this.C * 0.71) continue;
      for (const i of c.ids) {
        if (!this.on[i]) continue;                                      // this place is empty now
        const d = Math.hypot(this.px[i] - cam.x, this.pz[i] - cam.z); if (d > R) continue;
        if (d > 45 && cone > -1) { toV.set(this.px[i] - cam.x, 0.8 - cam.y, this.pz[i] - cam.z); if (toV.dot(fwd) < cone * toV.length()) continue; }      // behind the camera
        const k = this.mi[i]; let mesh = this.far[k], cnt = nf;
        if (d < nearR && cam.y < 150 && nn[k] < this.near[k].instanceMatrix.count) { mesh = this.near[k]; cnt = nn; }
        else if (d > midR) { mesh = this.box[k]; cnt = nb; }
        const j = cnt[k]++;
        m4.compose(v3.set(this.px[i], 0.015, this.pz[i]), q.setFromAxisAngle(Y, this.yaw[i]), ONE); mesh.setMatrixAt(j, m4);
        if (d < 300 && nu < 1600) { m4.scale(s3.set(this.pm[k].wid * 0.5 + 0.3, 1, this.pm[k].len * 0.5 + 0.32)); m4.elements[13] = 0.07; this.under.setMatrixAt(nu++, m4); }
        mesh.instanceColor.array[j * 3] = this.paint[i * 3]; mesh.instanceColor.array[j * 3 + 1] = this.paint[i * 3 + 1]; mesh.instanceColor.array[j * 3 + 2] = this.paint[i * 3 + 2];
      }
    }
    const fin = (mesh, n) => { mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; } };
    this.far.forEach((m, k) => { fin(m, nf[k]); m.castShadow = cam.y < 400; }); this.near.forEach((m, k) => fin(m, nn[k])); this.box.forEach((m, k) => fin(m, nb[k]));
    this.under.count = nu; this.under.visible = nu > 0; if (nu) this.under.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- people
const P_ATTR = [['iA', 4], ['iC1', 3], ['iC2', 3], ['iC3', 3], ['iC4', 3], ['iM', 4]];
export class People {
  constructor(graph, U, max, F, shared) {
    this.U = U; shared.PAL = PAL; shared.uniform = uniformColors;
    this.sim = new CrowdSim(graph, PEOPLE, max, F, shared);
    const mat = peopleMaterial(U), dmat = peopleDepthMaterial(U), per = PEOPLE.map(() => 0); let dogs = 0;
    for (const p of this.sim.people) { per[p.ti]++; if (p.dog) dogs++; }
    this.group = new THREE.Group(); this.group.name = 'people';
    const mk = (t, lod, n) => { const mesh = instMesh(personGeometry(t, lod), mat, n, P_ATTR, false); mesh.customDepthMaterial = dmat; mesh.receiveShadow = false; this.group.add(mesh); return mesh; };
    this.meshes = PEOPLE.map((t, i) => per[i] ? mk(t, 1, per[i]) : null);
    this.near = PEOPLE.map((t, i) => per[i] ? mk(t, 0, Math.min(per[i], 24)) : null);     // detailed bodies close to the camera
    this.dogs = instMesh(buildDog(1).geometry(), mat, Math.max(1, dogs), P_ATTR, false); this.dogs.customDepthMaterial = dmat; this.dogs.receiveShadow = false; this.group.add(this.dogs);
    // leashes
    this.SEG = 5; const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, dogs) * this.SEG * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.leash = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x1a1210 })); this.leash.frustumCulled = false; this.leash.renderOrder = ORDER.world; this.group.add(this.leash);
    // the figure of the viewer in the 'Chůze' view, seen from behind
    this.meMesh = mk(PEOPLE[0], 0, 1); this.me = { t: PEOPLE[0], ph: 0, col: null };
    this.under = contactShadows(400); this.under.material.fragmentShader = this.under.material.fragmentShader.replace('0.6 * e * e', '0.42 * (1. - smoothstep(0.25, 1., length(vUv)))'); this.group.add(this.under);
    this.active = 0;
  }
  // the player's pistol in the hand held out (o: hand and aim from moves.js aim(), relative to the anchor ax, az; null:
  // put away); this.me.muzzle: where the barrel ends (gta.js: the flash, the shot)
  gunDraw(o, ax = 0, az = 0) {
    if (!o) { if (this.gun) this.gun.visible = false; this.me.muzzle = null; return; }
    if (!this.gun) {
      const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.38, metalness: 0.7 }), b = (w, h, d, x, y, z, rx = 0) => { const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); k.position.set(x, y, z); k.rotation.x = rx; g.add(k); };
      b(0.03, 0.034, 0.19, 0, 0.02, 0.04); b(0.027, 0.105, 0.04, 0, -0.035, -0.015, -0.28); b(0.008, 0.02, 0.035, 0, -0.012, 0.035);       // slide, grip, trigger guard
      this.gun = g; this.group.add(g);
    }
    const g = this.gun, d = o.dir; g.visible = true;
    g.position.set(ax + o.hand.x + d.x * 0.05, o.hand.y + d.y * 0.05 + 0.035, az + o.hand.z + d.z * 0.05);
    g.lookAt(g.position.x + d.x, g.position.y + d.y, g.position.z + d.z);
    this.me.muzzle = { x: g.position.x + d.x * 0.15, y: g.position.y + d.y * 0.15 + 0.02, z: g.position.z + d.z * 0.15, dir: d };
  }
  // tilt: lying on the back (1) or face down (-1, swimming), turned about the feet
  write(mesh, i, x, y, z, yaw, sc, ph, mode, flags, amp, c, dogCol, tilt = 0) {
    q.setFromAxisAngle(Y, yaw); if (tilt) { q.multiply(q2.setFromAxisAngle(XA, -tilt * 1.5708)); y += 0.13 * Math.abs(tilt) * sc; }
    m4.compose(v3.set(x, y, z), q, s3.set(sc, sc, sc)); mesh.setMatrixAt(i, m4);
    const A = mesh.geometry.attributes; A.iA.array.set([ph, mode, flags, amp], i * 4);
    A.iC1.array.set(dogCol || c.topC, i * 3); A.iC2.array.set(c.botC, i * 3); A.iC3.array.set(c.hairC, i * 3); A.iC4.array.set(c.accC, i * 3); A.iM.array.set([c.skin, c.shoe, c.tights, c.umbDark], i * 4);
  }
  // a dog on its leash beside p; returns the next free dog slot
  dogAt(p, nd, L, SEG, side) {
    const c = p.col, sc = p.scale;
    const d = p.dog; this.write(this.dogs, nd, d.x, p.y, d.z, d.yaw, d.size, d.ph, 9, 0, d.amp, c, c.dogC);
    // leash from the hand to the collar with a little slack
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), hx = p.x + (cy * -0.27 * side + sy * 0.3) * sc, hz = p.z + (-sy * -0.27 * side + cy * 0.3) * sc, hy = p.y + 0.93 * sc;
    const kx = d.x + Math.sin(d.yaw) * 0.35 * d.size, kz = d.z + Math.cos(d.yaw) * 0.35 * d.size, ky = p.y + 0.5 * d.size, len = Math.hypot(kx - hx, kz - hz), sag = Math.max(0.02, 0.5 - len * 0.3);
    for (let s = 0; s < SEG; s++) for (let e = 0; e < 2; e++) { const u = (s + e) / SEG, o = (nd * SEG + s) * 6 + e * 3; L[o] = hx + (kx - hx) * u; L[o + 1] = hy + (ky - hy) * u - sag * 4 * u * (1 - u); L[o + 2] = hz + (kz - hz) * u; }

    return nd + 1;
  }
  // a knocked person as a ragdoll (ragdoll.js): started from the frame it was last drawn in, pushed by the blow; the person's
  // place follows the pelvis; while getting up the doll is eased into a standing pose. false: no doll (no avatar, no room)
  ragdoll(H, p, cam, sim) {
    const A = H.avatarOf(p); if (!A) return false;
    let r = H.ragGet(p);
    if (!r) {
      if (p.ko.ph > 0) return false;                                     // (only from the moment of the blow)
      const k = p.ko, sp = Math.hypot(k.vx, k.vz), y0 = p.y || 0, ax = p.x, az = p.z, g0 = TH(ax, az), inside = sim.shared.inside;
      const row = p.hRow ?? (A.clips.idle ? A.clips.idle.row : 0);
      r = H.ragStart(p, A, row, ax, y0, az, p.yaw, 1.76 * p.scale, new THREE.Vector3(k.vx, 0, k.vz), { ground: (x, z) => TH(x + ax, z + az) - g0 + y0, inside: inside ? (x, z) => inside(x, z) : null, kind: k.kind || (sp > 4.5 && !k.fist ? 'car' : 'push'), spin: (p.i % 2 ? 1 : -1) * Math.min(3, sp * 0.25) });
      if (!r) return false; p.ragOn = true;
    }
    const c = r.rd.centre(); p.x = r.ax + c.x; p.z = r.az + c.z;
    if (p.ko.ph === 2) {
      if (!r.rd.target) { p.yaw = r.rd.facing(); const s = 1.76 * p.scale / A.height, st = A.clips.idle ? A.clips.idle.row : 0; r.rd.standUp(st, m4.compose(v3.set(c.x, r.y, c.z), q.setFromAxisAngle(Y, p.yaw), s3.set(s, s, s)), A.clips.sit ? A.clips.sit.row : -1); }
      r.rd.blend = 1 - p.ko.lie;
    }
    return H.ragDraw(p, cam);
  }
  update(dt, focus, cam, opts) {
    const sim = this.sim; sim.update(Math.min(dt, 0.1), focus, cam, opts); this.active = sim.active;
    const n = this.meshes.map(() => 0), nh = this.meshes.map(() => 0); let nd = 0, nu = 0; const L = this.leash.geometry.attributes.position.array, SEG = this.SEG, side = opts.leashSide || 1;
    const H = this.humans && this.humans.av.length ? this.humans : null; if (H) H.begin();
    const rainy = (opts.rain || 0) > 0.25;       // the realistic figures (humans.js) where there is one
    if (H) H.ragStep(Math.min(dt, 0.05));
    for (const p of sim.people) {
      if (!p.live) { if (H && p.ragOn) { H.ragEnd(p); p.ragOn = false; } if (H && p.posed) { H.ragEnd(p.pkey); p.posed = false; } continue; }
      // knocked over (sim.knock): a ragdoll from the moment of the blow until the person is back on its feet
      if (H && p.ko && p.ko.ph < 3 && this.ragdoll(H, p, cam, sim)) { if (nu < 400 && Math.abs(p.x - cam.x) + Math.abs(p.z - cam.z) < 140) { m4.compose(v3.set(p.x, p.y + 0.05, p.z), q.identity(), s3.set(0.5 * p.scale, 1, 0.5 * p.scale)); this.under.setMatrixAt(nu++, m4); } continue; }
      if (H && p.ragOn) { H.ragEnd(p); p.ragOn = false; }
      // somebody throwing a punch (a fight with the player, gta.js: p.strike)
      if (H && p.strike && !p.lie) {
        const A = H.avatarOf(p), st = p.strike, row = A ? H.rowOf(A, cam, p.x, p.y, p.z, p.yaw, 1.76 * p.scale, 1, 0, 1.3, p.i) : -1;
        if (row >= 0 && H.poseDraw(p.pkey || (p.pkey = 'f' + p.i), A, row, p.x, p.y, p.z, p.yaw, 1.76 * p.scale, (rd) => punch(rd, p.yaw, st.side, st.e), cam)) {
          p.posed = true; if (nu < 400) { m4.compose(v3.set(p.x, p.y + 0.05, p.z), q.identity(), s3.set(0.42 * p.scale, 1, 0.42 * p.scale)); this.under.setMatrixAt(nu++, m4); } continue;
        }
      }
      if (H && p.posed && !p.strike) { H.ragEnd(p.pkey); p.posed = false; }
      // the avatar for everybody: lying (no ragdoll free for it) laid on its back, a skater standing on the board
      if (H && (HMODE[p.mode] || p.mode === 5)) {
        const A = H.avatarOf(p), sc0 = p.scale, md = p.mode === 5 ? 1 : p.lie ? 1 : p.mode, umb = rainy && (p.flags & 16) && md !== 3 && md !== 6;
        if (p.dirty) { const c = p.col; c.topC = srgb(c.top); c.botC = srgb(c.bot); c.hairC = srgb(c.hair); c.accC = srgb(c.acc); c.dogC = srgb(c.dog); p.dirty = false; }
        const step = md === 3 ? p.ph : p.ph * sc0 / (md === 2 ? 3.1 : 4.5), sk = p.mode === 5, ly = p.lie || 0;
        if (A) H.tiltNext = ly ? -1.5 * ly : 0;
        if (A && H.draw(A, cam, p.x, p.y + (sk ? (p.t.yOff || 0) * sc0 : 0) + 0.12 * ly, p.z, p.yaw + (sk ? (p.t.yawOff || 0) : 0), 1.76 * sc0, md, step, p.speed || 1.3, p.i, !!(p.spot && p.spot.chat), umb, p.rbS || 0)) {
          p.hRow = H.lastRow;
          if (nu < 400 && Math.abs(p.x - cam.x) + Math.abs(p.z - cam.z) < 140) { m4.compose(v3.set(p.x, p.y + 0.05, p.z), q.identity(), s3.set(0.42 * sc0, 1, 0.42 * sc0)); this.under.setMatrixAt(nu++, m4); }
          if (p.dog) nd = this.dogAt(p, nd, L, SEG, side);
          if (p.t.prop || umb) {          // the pram, the bicycle or the umbrella from the old figure, its body hidden
            const hi = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 + (cam.y - p.y) ** 2 < 900 && nh[p.ti] < this.near[p.ti].instanceMatrix.count;
            const mesh = hi ? this.near[p.ti] : this.meshes[p.ti], i = hi ? nh[p.ti]++ : n[p.ti]++;
            this.write(mesh, i, p.x, p.y + (p.t.yOff || 0) * sc0, p.z, p.yaw + (p.t.yawOff || 0), sc0, p.ph, p.mode, p.flags | PROPS_ONLY, p.amp, p.col);
          }
          continue;
        }
      }
      const t = p.t, c = p.col, sc = p.scale, hi = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 + (cam.y - p.y) ** 2 < 900 && nh[p.ti] < this.near[p.ti].instanceMatrix.count;
      const mesh = hi ? this.near[p.ti] : this.meshes[p.ti], i = hi ? nh[p.ti]++ : n[p.ti]++;
      if (p.dirty) { c.topC = srgb(c.top); c.botC = srgb(c.bot); c.hairC = srgb(c.hair); c.accC = srgb(c.acc); c.dogC = srgb(c.dog); p.dirty = false; }
      const y = p.y + (p.mode === 4 ? -0.44 * sc : (t.yOff || 0) * sc);
      if (nu < 400 && Math.abs(p.x - cam.x) + Math.abs(p.z - cam.z) < 140) { m4.compose(v3.set(p.x, p.y + 0.05, p.z), q.identity(), s3.set(0.42 * sc, 1, 0.42 * sc)); this.under.setMatrixAt(nu++, m4); }
      this.write(mesh, i, p.x, y, p.z, p.yaw + (t.yawOff || 0), sc, p.ph, p.mode, p.flags, p.amp, c, undefined, p.lie || 0);
      if (p.dog) nd = this.dogAt(p, nd, L, SEG, side);
    }
    const fin = (mesh, k) => { mesh.count = k; mesh.visible = k > 0; if (k) { mesh.instanceMatrix.needsUpdate = true; for (const [a] of P_ATTR) mesh.geometry.attributes[a].needsUpdate = true; } };
    { const w = opts.me, me = this.me;                                  // the viewer on foot
      if (w && w.show) {
        const wy = (w.y || 0) + (w.roof || 0);                          // (height above the ground: a jump, a swim, a roof)
        if (!me.col) { sim.dress(me, { temp: 14 }); const c = me.col; c.top = '#b3372c'; c.bot = '#2a3142'; c.hair = '#3a2a1e'; c.skin = 0.12; c.shoe = 0.2; c.topC = srgb(c.top); c.botC = srgb(c.bot); c.hairC = srgb(c.hair); c.accC = srgb(c.acc); me.flags = (me.flags | 3) & ~(7 * 32); }
        const run = w.run && w.v > 2.2, still = w.v < 0.15; me.ph += (w.swim ? Math.max(1.2, w.v) * 0.7 : w.v) * dt * (run ? 3.1 : 4.5);
        // the game (gta.js) may set a pose of its own: sitting, lying, swimming, a punch, a jump
        const mode = w.pose !== undefined ? w.pose : w.swim ? 0 : still ? 1 : run ? 2 : 0, amp = w.pose !== undefined ? (w.poseAmp ?? 0) : w.swim ? 1 : still ? 0 : run ? 1 : Math.max(0.6, Math.min(1.15, w.v / 1.3));
        // knocked down (gta.js): the player's own figure as a ragdoll, eased back onto its feet in the last moments
        const RA = H && w.ko && H.byId[HUMAN_ME] ? H.byId[HUMAN_ME] : null;
        let ragged = false;
        if (RA) {
          let r = H.ragGet('me');
          if (!r) {
            const kv = w.koV || [0, 0], sp = Math.hypot(kv[0], kv[1]), ax = w.x, az = w.z, y0 = wy, g0 = TH(ax, az), inside = this.sim.shared.inside;
            r = H.ragStart('me', RA, this.meRow ?? (RA.clips.idle ? RA.clips.idle.row : 0), ax, y0, az, w.yaw, 1.8, new THREE.Vector3(kv[0], 0, kv[1]), { ground: (x, z) => TH(x + ax, z + az) - g0 + y0, inside: inside ? (x, z) => inside(x, z) : null, kind: sp > 4.5 ? 'car' : 'push', spin: Math.min(3, sp * 0.25) });
          }
          if (r) {
            if (w.koLeft !== undefined && w.koLeft < 0.9) {
              if (!r.rd.target) { const s = 1.8 / RA.height; r.rd.standUp(RA.clips.idle ? RA.clips.idle.row : 0, m4.compose(v3.set(w.x - r.ax, r.y, w.z - r.az), q.setFromAxisAngle(Y, w.yaw), s3.set(s, s, s)), RA.clips.sit ? RA.clips.sit.row : -1); }
              r.rd.blend = Math.min(1, 1 - w.koLeft / 0.9);
            }
            ragged = H.ragDraw('me', cam);
          }
        } else if (H && H.ragGet('me')) H.ragEnd('me');
        // lying down or getting up (gta.js: w.lieK 0..1): its standing frame, the body laid down by hand (moves.js)
        const LA = H && w.lieK !== undefined && !ragged && !w.swim ? H.byId[HUMAN_ME] : null;
        if (LA) {
          const row = LA.clips.idle ? LA.clips.idle.row : 0, gy = wy;
          if (H.poseDraw('me-l', LA, row, w.x, gy, w.z, w.yaw, 1.8, (rd) => lieDown(rd, w.yaw, w.lieK, gy), cam)) ragged = true;
        } else if (H && H.ragGet('me-l')) H.ragEnd('me-l');
        // a punch, a kick or the pistol held out (gta.js: w.act): the clip frame the figure would show, its arms (or a leg)
        // then moved by hand (moves.js); the pistol in the hand
        const PA = H && w.act && !ragged && !w.swim && !w.tilt ? H.byId[HUMAN_ME] : null; let gunAt = null;
        if (PA) {
          const row = H.rowOf(PA, cam, w.x, wy, w.z, w.yaw, 1.8, w.act.still ? 1 : mode, me.ph / (run ? 3.1 : 4.5), w.v || 1.3, 1), yw = w.act.yaw ?? w.yaw;
          if (row >= 0 && H.poseDraw('me-a', PA, row, w.x, wy, w.z, yw, 1.8, (rd) => { const o = w.act.fn(rd, yw); if (o && o.hand) gunAt = o; }, cam)) ragged = true;
        } else if (H && H.ragGet('me-a')) H.ragEnd('me-a');
        this.gunDraw(gunAt && w.gun ? gunAt : null, w.x, w.z);
        // the avatar in every pose of the game: sitting (its sitting clip; on the ground lower), a jump (running, in the air),
        // swimming (running, laid face down at the surface); lying and knocked down are its ragdoll above
        let hm = mode, hy = wy, ht = w.fall || 0;
        if (w.pose === 4) { hm = 4; hy = w.sitGround ? -0.42 : 0; } else if (w.pose === 2) hm = 2; else if (w.pose !== undefined) hm = 1;
        if (w.swim) { hm = 2; ht = 1.42; hy = wy + 0.14; }
        const MA = H ? H.byId[HUMAN_ME] : null;
        if (ragged) fin(this.meMesh, 0);
        else if (MA && (H.tiltNext = ht, H.draw(MA, cam, w.x, hy, w.z, w.yaw, 1.8, hm, me.ph / (run || w.swim ? 3.1 : 4.5), w.swim ? 1.2 : w.v || 1.3, 1, false))) { this.meRow = H.lastRow; fin(this.meMesh, 0); }
        else this.write(this.meMesh, 0, w.x, wy, w.z, w.yaw, 1, me.ph, mode, me.flags, amp, me.col, undefined, w.tilt || 0);
        if (nu < 400 && !w.swim && !(wy > 0.3)) { m4.compose(v3.set(w.x, 0.05, w.z), q.identity(), s3.set(0.42, 1, 0.42)); this.under.setMatrixAt(nu++, m4); }
        if (!ragged && (!MA || this.meMesh.count !== 0)) fin(this.meMesh, MA ? 0 : 1);
      } else { fin(this.meMesh, 0); if (H && H.ragGet('me')) H.ragEnd('me'); if (H && H.ragGet('me-a')) H.ragEnd('me-a'); if (H && H.ragGet('me-l')) H.ragEnd('me-l'); this.gunDraw(null); } }
    if (H) H.end();
    this.meshes.forEach((mesh, k) => mesh && fin(mesh, n[k])); this.near.forEach((mesh, k) => mesh && fin(mesh, nh[k])); fin(this.dogs, nd);
    this.under.count = nu; this.under.visible = nu > 0; if (nu) this.under.instanceMatrix.needsUpdate = true;
    this.leash.geometry.setDrawRange(0, nd * SEG * 2); this.leash.visible = nd > 0; if (nd) this.leash.geometry.attributes.position.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- live buses (real positions from the ODIS map)
const CARRIER = [[/arriva/i, '#39b3c2'], [/DPO|Dopravní podnik Ostrava/i, '#1d5fa6'], [/MDPO/i, '#c8a21c'], [/Transdev|ČSAD|CSAD/i, '#ecece8']];
export class LiveBuses {
  constructor(U, max = 48) {
    const bus = vehicleCatalogue().find((m) => m.id === 'bus');
    this.mesh = instMesh(bus.geo(0), vehicleMaterial(U, 'vehicle'), max, [['iV', 2]]); this.max = max;
    this.group = new THREE.Group(); this.group.name = 'liveBuses'; this.group.add(this.mesh);
  }
  update(list, on) {
    let n = 0; const mesh = this.mesh, iv = mesh.geometry.attributes.iV.array;
    if (on) for (const v of list) {
      if (v.kind !== 'bus' || n >= this.max) continue;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw);                         // drawn in the right-hand lane
      m4.compose(v3.set(v.x - c * 1.6, v.y + 0.015, v.z + s * 1.6), q.setFromAxisAngle(Y, v.yaw), ONE); mesh.setMatrixAt(n, m4);
      if (!v.paint) { const hit = CARRIER.find(([re]) => re.test(v.carrier)); v.paint = srgb(hit ? hit[1] : '#ecece8'); }
      mesh.instanceColor.array.set(v.paint, n * 3); iv[n * 2] = v.dist; iv[n * 2 + 1] = v.speed < 0.3 ? 1 : 0; n++;
    }
    mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.geometry.attributes.iV.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- buses standing in the depot yard
export class DepotBuses {
  constructor(U, slots) {
    const cat = vehicleCatalogue(), bus = cat.find((m) => m.id === 'bus'), mat = vehicleMaterial(U, 'parked');
    this.hi = instMesh(bus.geo(0), mat, slots.length, [['iV', 2]]); this.lo = instMesh(bus.geo(1), mat, slots.length, [['iV', 2]]); this.mesh = this.lo; this.n = -1; this.slots = slots;
    this.group = new THREE.Group(); this.group.name = 'depot'; this.group.add(this.hi, this.lo);
    // (the yard is one place: a sphere round it lets the view and the shadow camera skip it when it is out of sight)
    let cx = 0, cz = 0; for (const s of slots) { cx += s.x; cz += s.z; } cx /= Math.max(1, slots.length); cz /= Math.max(1, slots.length); let r = 0; for (const s of slots) r = Math.max(r, Math.hypot(s.x - cx, s.z - cz));
    this.cx = cx; this.cz = cz; for (const m of [this.hi, this.lo]) { m.frustumCulled = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 0, cz), r + 140); }
    for (const mesh of [this.hi, this.lo]) {
    const iv = mesh.geometry.attributes.iV.array, cols = bus.colors || ['#ecece8'];
    // filled from the middle of the yard outwards, so that the buses that are out leave gaps at its edges
    slots.forEach((s, i) => {
      m4.compose(v3.set(s.x, 0.015, s.z), q.setFromAxisAngle(Y, s.yaw), ONE); mesh.setMatrixAt(i, m4);
      const p = srgb(cols[i % cols.length]), k = 0.9 + ((i * 37) % 11) / 60; mesh.instanceColor.array.set([p[0] * k, p[1] * k, p[2] * k], i * 3); iv[i * 2] = 0; iv[i * 2 + 1] = -1;
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.geometry.attributes.iV.needsUpdate = true; }
  }
  update(n, cam = null) {
    n = Math.max(0, Math.min(this.slots.length, n | 0)); const near = !!cam && cam.y < 160 && Math.hypot(cam.x - this.cx, cam.z - this.cz) < 220, m = near ? this.hi : this.lo;
    if (n !== this.n || m !== this.mesh) { this.n = n; this.mesh = m; this.hi.count = this.lo.count = n; this.hi.visible = near && n > 0; this.lo.visible = !near && n > 0; }
  }
}
