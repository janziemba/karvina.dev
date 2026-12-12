// Fire, smoke, sparks and flying debris: crashes, damaged cars and the airplane coming down. Heights are above the ground
// under each particle (the shader adds the relief, as for the vehicles). Billboards drawn as instanced quads in two passes:
// smoke and dust blended normally, fire and sparks added on top. Debris: small boxes that fly, bounce and come to rest.
import * as THREE from 'three';
import { terrainU } from './terrain.js';

const MAXP = 1800, MAXD = 160;
const VS = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 iP; attribute vec4 iA;          // iP: x, y (above ground), z, size; iA: kind, life 0..1, seed, stretch
varying vec2 vUv; varying vec4 vA; varying float vH;
void main() {
  vUv = position.xy; vA = iA;
  vec4 c = vec4(iP.xyz, 1.); c.y += terrainH(iP.xz) - terrainLift(); vH = iP.y;
  vec4 mv = viewMatrix * c;
  float a = iA.z * 6.2832 + iA.y * (iA.x < 0.5 ? 0.8 : 2.);
  vec2 q = vec2(position.x * cos(a) - position.y * sin(a), position.x * sin(a) + position.y * cos(a));
  if (iA.x > 1.5 && iA.x < 2.5) q = vec2(position.x * 0.25, position.y * (1. + iA.w));          // sparks: streaks
  mv.xy += q * iP.w;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
const FS = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uAmb, uNight; uniform vec3 uSunCol, uSkyHor; uniform float uAdd;
varying vec2 vUv; varying vec4 vA; varying float vH;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vUv), k = vA.x, life = vA.y, sd = vA.z;
  if (r > 1.) discard;
  float nz = n2(vUv * 2.6 + sd * 17.) * 0.6 + n2(vUv * 5.3 - sd * 9.) * 0.4;
  vec4 o;
  if (k > 6.5) {            // water thrown up by wheels: droplets and spray, white where thick
    float a = smoothstep(1., 0.25, r + (nz - 0.5) * 0.7) * (1. - life) * 0.8;
    vec3 col = mix(vec3(0.62, 0.72, 0.78), vec3(0.97), nz * 0.8 + 0.2) * (0.35 + 0.65 * uAmb) + uSkyHor * 0.1;
    o = vec4(col, a);
  } else if (k > 5.5) {     // mud thrown up by wheels: dark brown clods
    float a = smoothstep(1., 0.5, r + (nz - 0.5) * 0.9) * (1. - life * life) * 0.95;
    vec3 col = mix(vec3(0.1, 0.07, 0.04), vec3(0.27, 0.2, 0.12), nz) * (0.4 + 0.6 * uAmb);
    o = vec4(col, a);
  } else if (k > 4.5) {     // water from a fire hose: a fine spray, whiter where it is thick, mist as it spreads
    float a = smoothstep(1., 0.1, r + (nz - 0.5) * 0.5) * (1. - life * 0.7) * 0.42;
    vec3 col = mix(vec3(0.78, 0.84, 0.88), vec3(0.95), nz) * (0.4 + 0.6 * uAmb) + uSkyHor * 0.08;
    o = vec4(col, a);
  } else if (k > 3.5) {            // black smoke of burning fuel and tyres
    float a = smoothstep(1., 0.12, r + (nz - 0.5) * 0.6) * (1. - life) * smoothstep(0., 0.06, life) * 0.92;
    vec3 col = mix(vec3(0.018, 0.017, 0.016), vec3(0.13, 0.125, 0.12), smoothstep(0.2, 0.9, life + sd * 0.15)) * (0.45 + 0.55 * uAmb) + uSunCol * 0.05 * (1. - nz);
    o = vec4(col, a);
  } else if (k < 0.5) {     // smoke: soft puffs, dark when fresh, grey when old; lit by the sky and the sun
    float a = smoothstep(1., 0.15, r + (nz - 0.5) * 0.55) * (1. - life) * (1. - life) * smoothstep(0., 0.08, life) * 0.85;
    vec3 col = mix(vec3(0.05, 0.05, 0.05), vec3(0.34, 0.33, 0.32), smoothstep(0.05, 0.6, life + sd * 0.2));
    col *= 0.35 + 0.65 * uAmb; col += uSunCol * 0.18 * (1. - nz) + uSkyHor * 0.08;
    o = vec4(col, a);
  } else if (k < 1.5) {     // fire: white-yellow core to orange to dull red
    float t = clamp(r + (nz - 0.5) * 0.7 + life * 0.6, 0., 1.6);
    vec3 col = mix(vec3(1.7, 1.25, 0.6), vec3(1.25, 0.42, 0.07), smoothstep(0.1, 0.55, t)); col = mix(col, vec3(0.3, 0.05, 0.015), smoothstep(0.55, 1.05, t));
    float a = smoothstep(1.1, 0.4, t) * (1. - smoothstep(0.7, 1., life)) * (0.55 + 0.45 * nz);
    o = vec4(col * a * (0.8 + 0.7 * uNight), a);
  } else if (k < 2.5) {     // spark
    float a = smoothstep(1., 0., r) * (1. - life);
    o = vec4(vec3(3., 1.9, 0.8) * a * (1. + uNight), a);
  } else {                  // dust and grit
    float a = smoothstep(1., 0.2, r + (nz - 0.5) * 0.5) * (1. - life) * 0.6;
    o = vec4(vec3(0.42, 0.38, 0.32) * (0.4 + 0.6 * uAmb), a);
  }
  if (uAdd > 0.5) { if (k < 0.5 || k > 2.5) discard; gl_FragColor = vec4(o.rgb * 0.6, 1.); }
  else { if (k > 0.5 && k < 2.5) discard; gl_FragColor = o; }
}`;

export class FX {
  constructor(U) {
    this.group = new THREE.Group(); this.group.name = 'fx';
    const q = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position);
    this.P = new Float32Array(MAXP * 4); this.A = new Float32Array(MAXP * 4);
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(this.P, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iA', new THREE.InstancedBufferAttribute(this.A, 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
    const mk = (add) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { ...terrainU, uAmb: U.uAmb, uNight: U.uNight, uSunCol: U.uSunCol, uSkyHor: U.uSkyHor, uAdd: { value: add ? 1 : 0 } } });
    this.soft = new THREE.Mesh(g, mk(false)); this.glow = new THREE.Mesh(g, mk(true));
    for (const m of [this.soft, this.glow]) { m.frustumCulled = false; m.renderOrder = 30; this.group.add(m); }
    this.glow.renderOrder = 31; this.geo = g;
    // particles: x y z size | kind life seed stretch | vx vy vz | age dur grow drag
    this.p = []; this.free = [];
    // debris
    const dm = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.3 });
    this.deb = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dm, MAXD); this.deb.count = 0; this.deb.frustumCulled = false; this.deb.castShadow = true;
    this.deb.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.deb.setColorAt(0, new THREE.Color(1, 1, 1));
    const base = dm.onBeforeCompile; dm.onBeforeCompile = (sh) => { base && base(sh); sh.uniforms = Object.assign(sh.uniforms, terrainU); };
    this.group.add(this.deb); this.d = [];
    this.emitters = []; this.time = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
  }
  add(kind, x, y, z, vx, vy, vz, size, dur, grow = 1, drag = 0.6, stretch = 0, floor = 0) {
    if (this.p.length >= MAXP) { if (kind === 2 || kind >= 6) return; this.p.shift(); }
    this.p.push({ x, y, z, s: size, k: kind, sd: Math.random(), vx, vy, vz, age: 0, dur, grow, drag, st: stretch, floor });
  }
  // what the wheels of a car throw up: mud off grass and fields, water when it drives through it. x z: the wheel, y: the
  // ground (or the water's surface, above the ground), fx fz: its heading, v: its speed, k: how much (0..1+)
  wheelSpray(kind, x, y, z, fx, fz, v, k) {
    const n = Math.random() < k * (kind === 'water' ? 1.6 : 1) ? (kind === 'water' ? 3 : 2) : 0;
    for (let i = 0; i < n; i++) {
      const sx = (Math.random() - 0.5) * 2.2, back = kind === 'water' ? 0.6 + Math.random() * 1.6 + v * 0.12 : 1.2 + Math.random() * 1.8 + v * 0.18;
      const vx = -fx * back + fz * sx, vz = -fz * back - fx * sx, vy = (kind === 'water' ? 1.6 + Math.random() * 2.6 + v * 0.1 : 1.2 + Math.random() * 2.4);
      if (kind === 'water') this.add(7, x, y + 0.1, z, vx, vy, vz, 0.12 + Math.random() * 0.22, 0.6 + Math.random() * 0.5, 2.2, 0.5, 0, y);
      else this.add(6, x, y + 0.15, z, vx, vy, vz, 0.035 + Math.random() * 0.05, 0.9 + Math.random() * 0.8, 1, 0.3, 0, 0.02);
    }
  }
  // a burst of sparks where metal met metal (k: the speed of the blow, m/s)
  sparks(x, y, z, k = 6) {
    const n = Math.min(60, Math.round(6 + k * 3));
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 2 + Math.random() * (2 + k * 0.6); this.add(2, x, y, z, Math.cos(a) * s, 1 + Math.random() * s * 0.8, Math.sin(a) * s, 0.05 + Math.random() * 0.04, 0.25 + Math.random() * 0.45, 1, 0.4, 3); }
    for (let i = 0; i < Math.min(8, n / 6); i++) this.add(3, x + (Math.random() - 0.5), y * 0.5, z + (Math.random() - 0.5), (Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2, 0.5 + Math.random() * 0.5, 1.2 + Math.random(), 2.5, 1.2);
  }
  // bits of glass and plastic off a car, or panels off an airplane
  debris(x, y, z, n, speed, cols, size = 0.15) {
    for (let i = 0; i < n; i++) {
      if (this.d.length >= MAXD) this.d.shift();
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random() * 0.7);
      this.d.push({ x, y, z, vx: Math.cos(a) * s, vy: speed * (0.3 + Math.random() * 0.9), vz: Math.sin(a) * s, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, wx: (Math.random() - 0.5) * 14, wy: (Math.random() - 0.5) * 14, wz: (Math.random() - 0.5) * 14,
        sx: size * (0.5 + Math.random()), sy: size * (0.15 + Math.random() * 0.3), sz: size * (0.5 + Math.random() * 1.2), col: cols[Math.floor(Math.random() * cols.length)], rest: 0, age: 0 });
    }
  }
  // a fireball, a column of smoke, debris; then whatever burns goes on burning for `burn` seconds
  explosion(x, y, z, scale = 1, burn = 40, cols = [0x2a2a2a, 0x8c8c8c, 0xe8e6e0]) {
    for (let i = 0; i < 46 * scale; i++) { const a = Math.random() * 6.283, b = Math.random() * 1.4, s = (4 + Math.random() * 9) * scale; this.add(1, x, y + 0.5, z, Math.cos(a) * Math.cos(b) * s, Math.sin(b) * s * 0.9 + 2, Math.sin(a) * Math.cos(b) * s, (1.6 + Math.random() * 2.2) * scale, 0.7 + Math.random() * 0.9, 2.4, 2.6); }
    for (let i = 0; i < 34 * scale; i++) { const a = Math.random() * 6.283, s = (1 + Math.random() * 5) * scale; this.add(i % 3 ? 4 : 0, x, y + 1, z, Math.cos(a) * s, 2 + Math.random() * 6 * scale, Math.sin(a) * s, (2 + Math.random() * 2) * scale, 3 + Math.random() * 5, 3.4, 0.9); }
    this.sparks(x, y + 1, z, 30 * scale);
    this.debris(x, y + 1, z, Math.round(26 * scale), 9 * scale, cols, 0.35 * scale);
    for (let i = 0; i < 3; i++) this.add(1, x, y + 1.5, z, 0, 1, 0, (9 + i * 5) * scale, 0.22 + i * 0.08, 1.6, 0);      // the flash
    if (burn > 0) this.emitters.push({ x, y, z, t: burn, fire: 1, smoke: 1, scale, acc: 0, follow: null });
  }
  // a car with a broken engine: smoke from under the bonnet (get(): {x, y, z} each frame, null when it is gone)
  smoker(get, rate = 1, fire = 0) { const e = { get, t: 1e9, fire, smoke: rate, scale: 0.5, acc: 0 }; this.emitters.push(e); return e; }
  update(dt, cam) {
    this.time += dt; const g = 9.81, wind = 0.8;
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.t -= dt; let px = e.x, py = e.y, pz = e.z;
      if (e.get) { const p = e.get(); if (!p) { this.emitters.splice(i, 1); continue; } px = p.x; py = p.y; pz = p.z; }
      if (e.t <= 0) { this.emitters.splice(i, 1); continue; }
      const far = Math.hypot(px - cam.x, pz - cam.z) > 900; if (far) continue;
      const fade = Math.min(1, e.t / 8); e.acc += dt * (e.fire * 28 + e.smoke * 10) * e.scale * fade;
      while (e.acc > 1) { e.acc -= 1;
        if (e.fire && Math.random() < e.fire * 0.75) this.add(1, px + (Math.random() - 0.5) * 2 * e.scale, py + 0.2, pz + (Math.random() - 0.5) * 2 * e.scale, (Math.random() - 0.5) * 0.5, 1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.5, (0.35 + Math.random() * 0.45) * e.scale * 1.4, 0.45 + Math.random() * 0.5, 0.35, 0.4);
        else this.add(e.fire > 0.5 ? 4 : 0, px + (Math.random() - 0.5) * e.scale, py + 0.6, pz + (Math.random() - 0.5) * e.scale, wind * 0.5, (e.fire > 0.5 ? 2.2 : 1.2) + Math.random() * 1.6, (Math.random() - 0.5) * 0.4, (0.5 + Math.random() * 0.5) * e.scale * 2.2, (e.fire > 0.5 ? 7 : 4) + Math.random() * 4, e.fire > 0.5 ? 5 : 3.5, 0.3);
      }
    }
    // particles
    const P = this.P, A = this.A; let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const q = this.p[i]; q.age += dt; const life = q.age / q.dur; if (life >= 1) { this.p.splice(i, 1); continue; }
      const dr = Math.exp(-q.drag * dt); q.vx *= dr; q.vz *= dr; q.vy *= dr;
      if (q.k === 2 || q.k >= 5) q.vy -= g * dt; else if (q.k === 0 || q.k === 4) { q.vy += 0.4 * dt; q.vx += wind * 0.3 * dt; } else if (q.k === 1) q.vy += 2.2 * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < (q.floor || 0.02)) { q.y = q.floor || 0.02; q.vy = q.k === 2 ? -q.vy * 0.3 : 0; if (q.k >= 5) { q.vx *= q.k === 6 ? 0 : 0.2; q.vz *= q.k === 6 ? 0 : 0.2; if (q.k === 7 && q.age < q.dur * 0.7) q.age = q.dur * 0.7; } }
    }
    for (const q of this.p) { if (n >= MAXP) break; const life = q.age / q.dur, s = q.s * (1 + (q.grow - 1) * Math.min(1, life * 1.6)); P[4 * n] = q.x; P[4 * n + 1] = q.y; P[4 * n + 2] = q.z; P[4 * n + 3] = s; A[4 * n] = q.k; A[4 * n + 1] = life; A[4 * n + 2] = q.sd; A[4 * n + 3] = q.k === 2 ? Math.min(6, Math.hypot(q.vx, q.vy, q.vz) * 0.25) : 0; n++; }
    this.geo.instanceCount = n; this.geo.attributes.iP.needsUpdate = true; this.geo.attributes.iA.needsUpdate = true; this.soft.visible = this.glow.visible = n > 0;
    // debris
    const D = this.deb; let k = 0;
    for (let i = this.d.length - 1; i >= 0; i--) {
      const b = this.d[i]; b.age += dt; if (b.age > 60) { this.d.splice(i, 1); continue; }
      if (b.rest < 1) { b.vy -= g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.wx * dt; b.ry += b.wy * dt; b.rz += b.wz * dt;
        if (b.y < b.sy * 0.5) { b.y = b.sy * 0.5; b.vy = -b.vy * 0.3; b.vx *= 0.5; b.vz *= 0.5; b.wx *= 0.5; b.wy *= 0.5; b.wz *= 0.5; if (Math.abs(b.vy) < 0.6 && Math.hypot(b.vx, b.vz) < 0.4) { b.rest = 1; b.rx = Math.round(b.rx / Math.PI) * Math.PI; b.rz = Math.round(b.rz / Math.PI) * Math.PI; } } }
    }
    for (const b of this.d) { if (k >= MAXD) break; this._e.set(b.rx, b.ry, b.rz); this._q.setFromEuler(this._e); this._m.compose(this._v.set(b.x, b.y, b.z), this._q, this._s.set(b.sx, b.sy, b.sz)); D.setMatrixAt(k, this._m); D.setColorAt(k, this._c.set(b.col)); k++; }
    D.count = k; D.visible = k > 0; if (k) { D.instanceMatrix.needsUpdate = true; D.instanceColor.needsUpdate = true; }
  }
  get busy() { return this.p.length + this.d.length + this.emitters.length; }
}
