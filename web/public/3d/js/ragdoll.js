// Ragdolls for the people (humans.js avatars). When somebody is knocked over - by a car, a fist, a fall - the motion
// captured clip lets go and the body falls as a jointed doll: twenty points (hip centre, hips, spine, neck, top of the head,
// shoulders, elbows, wrists, finger tips, knees, ankles, toes) moved by gravity and the blow (Verlet integration), held
// together by their bone lengths, kept within joint ranges (elbows and knees bend one way, the spine and the neck only so
// far), stopped by the ground (with friction) and by the walls of buildings. Each body part - pelvis, chest, head, upper and
// lower arms, hands, thighs, calves, feet - is a rigid piece whose turn follows its points; every bone of the avatar's skin
// moves with its part. The resulting skinning matrices go to a small float texture of the avatar (uRag), one row per doll,
// which the skin shader reads instead of a clip frame. To get up the doll is eased back into a standing pose.
import * as THREE from 'three';

const fromHalf = THREE.DataUtils.fromHalfFloat;
export const RAG_ROWS = 10;                // dolls (and posed figures) per avatar at a time
const GRAV = -9.81;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _p2 = new THREE.Vector3(), _s2 = new THREE.Vector3();

// ---------------------------------------------------------------- an avatar's doll, made once from its bind pose
const PART_OF = (n) => {
  if (n === 'Pelvis' || n === 'Spine') return 'pelvis';
  if (n === 'Spine1' || n === 'Spine2' || n === 'Neck' || / Clavicle$/.test(n)) return 'chest';
  if (n === 'Head') return 'head';
  const m = /^([LR]) (\w+)$/.exec(n); if (!m) return 'chest';
  const s = m[1], b = m[2];
  if (/^UpperArm|^UpArm/.test(b)) return s + 'upper';
  if (/^Fore/.test(b)) return s + 'fore';
  if (/^Hand|^Finger/.test(b)) return s + 'hand';
  if (/^Thigh/.test(b)) return s + 'thigh';
  if (/^Calf/.test(b)) return s + 'calf';
  if (/^Foot|^Toe/.test(b)) return s + 'foot';
  return 'chest';
};
// particles: name, the bone that carries it, where (bone head, or tail)
const PTS = [['P', 'Pelvis'], ['C', 'Spine1'], ['N', 'Neck'], ['HT', 'Head'], ['LHip', 'L Thigh'], ['RHip', 'R Thigh'], ['LS', 'L UpperArm'], ['RS', 'R UpperArm'],
  ['LE', 'L Forearm'], ['RE', 'R Forearm'], ['LW', 'L Hand'], ['RW', 'R Hand'], ['LF', 'L Hand'], ['RF', 'R Hand'], ['LK', 'L Calf'], ['RK', 'R Calf'],
  ['LA', 'L Foot'], ['RA', 'R Foot'], ['LT', 'L Toe0'], ['RT', 'R Toe0']];
// parts: rigid three-point frames (pelvis, chest) or segments turning with their parent
const PARTS = [['pelvis', 'tri', ['P', 'LHip', 'RHip', 'C']], ['chest', 'tri', ['C', 'LS', 'RS', 'N']], ['head', 'seg', ['N', 'HT'], 'chest'],
  ['Lupper', 'seg', ['LS', 'LE'], 'chest'], ['Lfore', 'seg', ['LE', 'LW'], 'Lupper'], ['Lhand', 'seg', ['LW', 'LF'], 'Lfore'],
  ['Rupper', 'seg', ['RS', 'RE'], 'chest'], ['Rfore', 'seg', ['RE', 'RW'], 'Rupper'], ['Rhand', 'seg', ['RW', 'RF'], 'Rfore'],
  ['Lthigh', 'seg', ['LHip', 'LK'], 'pelvis'], ['Lcalf', 'seg', ['LK', 'LA'], 'Lthigh'], ['Lfoot', 'seg', ['LA', 'LT'], 'Lcalf'],
  ['Rthigh', 'seg', ['RHip', 'RK'], 'pelvis'], ['Rcalf', 'seg', ['RK', 'RA'], 'Rthigh'], ['Rfoot', 'seg', ['RA', 'RT'], 'Rcalf']];
// stiff pairs (the bones and the two rigid frames); ranges: [a, b, min, max] as fractions of the bind distance (or of the
// straight limb: [a, b, min, max, via])
const STIFF = [['P', 'LHip'], ['P', 'RHip'], ['LHip', 'RHip'], ['P', 'C'], ['LHip', 'C'], ['RHip', 'C'], ['C', 'LS'], ['C', 'RS'], ['LS', 'RS'], ['C', 'N'], ['N', 'LS'], ['N', 'RS'],
  ['N', 'HT'], ['LS', 'LE'], ['LE', 'LW'], ['LW', 'LF'], ['RS', 'RE'], ['RE', 'RW'], ['RW', 'RF'], ['LHip', 'LK'], ['LK', 'LA'], ['LA', 'LT'], ['RHip', 'RK'], ['RK', 'RA'], ['RA', 'RT']];
const RANGE = [['P', 'N', 0.8, 1.03], ['LHip', 'LS', 0.78, 1.06], ['RHip', 'RS', 0.78, 1.06], ['LHip', 'RS', 0.85, 1.06], ['RHip', 'LS', 0.85, 1.06],
  ['C', 'HT', 0.86, 1.02], ['LS', 'HT', 0.82, 1.12], ['RS', 'HT', 0.82, 1.12],
  ['LS', 'LW', 0.32, 1.0, 'LE'], ['RS', 'RW', 0.32, 1.0, 'RE'], ['LE', 'LF', 0.8, 1.0, 'LW'], ['RE', 'RF', 0.8, 1.0, 'RW'],
  ['LHip', 'LA', 0.42, 1.0, 'LK'], ['RHip', 'RA', 0.42, 1.0, 'RK'], ['LK', 'LT', 0.92, 1.06], ['RK', 'RT', 0.92, 1.06], ['LK', 'RK', 0.35, 4], ['LA', 'RA', 0.3, 6],
  ['LE', 'P', 0.35, 9], ['RE', 'P', 0.35, 9], ['LW', 'C', 0.3, 9], ['RW', 'C', 0.3, 9]];
const RADIUS = { HT: 0.11, P: 0.12, C: 0.12, N: 0.07, LHip: 0.09, RHip: 0.09, LS: 0.07, RS: 0.07, LK: 0.06, RK: 0.06, LA: 0.05, RA: 0.05, LT: 0.03, RT: 0.03, LE: 0.05, RE: 0.05, LW: 0.04, RW: 0.04, LF: 0.03, RF: 0.03 };
const HEAVY = { P: 3, C: 3, N: 1.5, HT: 1.4, LHip: 2, RHip: 2, LS: 1.6, RS: 1.6, LK: 1.4, RK: 1.4 };

export function rigOf(A) {
  if (A.rig !== undefined) return A.rig;
  const S = A.skel; if (!S) return (A.rig = null);
  const ix = new Map(S.n.map((n, i) => [n, i])), head = (i) => new THREE.Vector3(S.h[3 * i], S.h[3 * i + 1], S.h[3 * i + 2]), tail = (i) => new THREE.Vector3(S.t[3 * i], S.t[3 * i + 1], S.t[3 * i + 2]);
  for (const [, b] of PTS) if (!ix.has(b)) return (A.rig = null);
  const pi = new Map(PTS.map(([n], k) => [n, k])), bind = [], bone = [];
  for (const [n, b] of PTS) {
    const i = ix.get(b); let p = head(i);
    if (n === 'P') p = head(ix.get('L Thigh')).add(head(ix.get('R Thigh'))).multiplyScalar(0.5);
    if (n === 'HT') p = head(i).add(new THREE.Vector3(0, 0.2 * A.height / 1.75, 0.02));
    if (n === 'LF' || n === 'RF') { const f = ix.get(n[0] + ' Finger21') ?? ix.get(n[0] + ' Finger2'); p = f !== undefined ? tail(f) : head(i).add(head(i).sub(head(ix.get(n[0] + ' Forearm'))).setLength(0.17)); }
    if (n === 'LT' || n === 'RT') p = tail(i);
    bind.push(p); bone.push(i);
  }
  const d0 = (a, b) => bind[pi.get(a)].distanceTo(bind[pi.get(b)]);
  const stiff = STIFF.map(([a, b]) => [pi.get(a), pi.get(b), d0(a, b)]);
  const range = RANGE.map(([a, b, lo, hi, via]) => { const L = via ? d0(a, via) + d0(via, b) : d0(a, b); return [pi.get(a), pi.get(b), lo * L, hi * L]; });
  const partIx = new Map(PARTS.map(([n], k) => [n, k]));
  const parts = PARTS.map(([n, type, pts, parent]) => ({ n, type, pts: pts.map((p) => pi.get(p)), parent: parent ? partIx.get(parent) : -1 }));
  const boneParts = S.n.map((n) => partIx.get(PART_OF(n)) ?? partIx.get('chest'));
  const inv = PTS.map(([n]) => 1 / (HEAVY[n] || 1)), rad = PTS.map(([n]) => RADIUS[n] || 0.05);
  // knees and elbows: which way they bend (the hinge points must stay on one side of the line between their neighbours)
  const hinge = [['LHip', 'LK', 'LA', 1], ['RHip', 'RK', 'RA', 1], ['LS', 'LE', 'LW', -1], ['RS', 'RE', 'RW', -1]].map(([a, k, b, s]) => [pi.get(a), pi.get(k), pi.get(b), s]);
  return (A.rig = { pi, bind, bone, stiff, range, parts, boneParts, inv, rad, hinge, nb: S.n.length, lower: new Set(['P', 'LHip', 'RHip', 'LK', 'RK', 'LA', 'RA', 'LT', 'RT'].map((n) => pi.get(n))) });
}

// the skinning matrices of one frame of the avatar's clips (row), out of its half-float bone texture
export function frameMatrices(A, row, out) {
  const B = A.boneCount, H = A.boneData, W = B * 3 * 4, o0 = row * W;
  for (let b = 0; b < B; b++) {
    const o = o0 + b * 12, m = out[b] || (out[b] = new THREE.Matrix4());
    m.set(fromHalf(H[o]), fromHalf(H[o + 1]), fromHalf(H[o + 2]), fromHalf(H[o + 3]), fromHalf(H[o + 4]), fromHalf(H[o + 5]), fromHalf(H[o + 6]), fromHalf(H[o + 7]), fromHalf(H[o + 8]), fromHalf(H[o + 9]), fromHalf(H[o + 10]), fromHalf(H[o + 11]), 0, 0, 0, 1);
  }
  return out;
}

// a basis from a rigid frame's points: x across (first to second side point), y up the frame, z = x × y
function triBasis(P, pts, m) {
  const o = P[pts[0]], l = P[pts[1]], r = P[pts[2]], u = P[pts[3]];
  _a.subVectors(r, l).normalize(); _b.subVectors(u, o); _b.addScaledVector(_a, -_b.dot(_a)).normalize(); _c.crossVectors(_a, _b);
  return m.makeBasis(_a, _b, _c);
}

// ---------------------------------------------------------------- one doll
export class Ragdoll {
  // A: the avatar, row: the clip frame it was in, model: its placement (relative to the anchor), vel: the blow (m/s),
  // ground(x, z): the height of the ground (relative to the anchor's), inside(x, z): a building there
  constructor(A, row, model, vel, opts = {}) {
    const R = rigOf(A); this.A = A; this.R = R; this.ok = !!R; if (!R) return;
    this.ground = opts.ground || (() => 0); this.inside = opts.inside || null; this.ax = opts.ax || 0; this.az = opts.az || 0;
    const F = frameMatrices(A, row, []);
    this.W0 = F.map((m) => new THREE.Matrix4().multiplyMatrices(model, m));                     // every bone's skin at the start
    const n = R.bind.length; this.x = []; this.xp = [];
    for (let k = 0; k < n; k++) { const p = R.bind[k].clone().applyMatrix4(this.W0[R.bone[k]]); this.x.push(p); this.xp.push(p.clone()); }
    this.scale = model.getMaxScaleOnAxis();
    this.stiff = R.stiff.map(([a, b, d]) => [a, b, d * this.scale]); this.range = R.range.map(([a, b, lo, hi]) => [a, b, lo * this.scale, hi * this.scale]);
    // the start frames of the parts
    this.B0 = R.parts.map(() => new THREE.Matrix4()); this.o0 = R.parts.map(() => new THREE.Vector3()); this.ax0 = R.parts.map(() => new THREE.Vector3());
    R.parts.forEach((p, k) => { if (p.type === 'tri') triBasis(this.x, p.pts, this.B0[k]); this.o0[k].copy(this.x[p.pts[0]]); if (p.type === 'seg') this.ax0[k].subVectors(this.x[p.pts[1]], this.x[p.pts[0]]).normalize(); });
    this.Rq = R.parts.map(() => new THREE.Quaternion()); this.D = R.parts.map(() => new THREE.Matrix4());
    this.out = F.map(() => new THREE.Matrix4()); this.t = 0; this.still = 0; this.sleep = false; this.blend = 0; this.target = null;
    this.kick(vel || new THREE.Vector3(), opts.kind || 'push', opts.spin || 0);
  }
  // the blow: every point gets a speed (in the previous position, as Verlet keeps it); a car sweeps the legs, a fist the chest.
  // A bullet gives a body almost no push (a 9 mm one some 3 kg m/s to a 75 kg man): the chest goes back a little, the legs hardly
  // move and nothing is lifted, so the person folds and drops where they stood.
  kick(v, kind, spin) {
    const R = this.R, dt = 1 / 60, sp = v.length(), up = kind === 'car' ? 0.32 * sp : kind === 'shot' ? 0 : 0.12 * sp;
    const side = new THREE.Vector3(v.z, 0, -v.x).normalize();
    this.x.forEach((p, k) => {
      const low = R.lower.has(k), name = PTS[k][0], upper = name === 'HT' || name === 'N' || name === 'C' || name[1] === 'S';
      const f = kind === 'car' ? (low ? 1.15 : 0.75) : kind === 'shot' ? (low ? 0.05 : upper ? 1.2 : 0.5) : (upper ? 1.15 : 0.45);
      const vy = kind === 'car' ? (low ? up * 1.1 : up * 0.7) : (upper ? up : 0);
      const vx = v.x * f + side.x * spin * (p.y - this.x[0].y), vz = v.z * f + side.z * spin * (p.y - this.x[0].y);
      this.xp[k].set(p.x - vx * dt, p.y - vy * dt, p.z - vz * dt);
    });
    this.dt0 = dt; this.sleep = false; this.still = 0;
  }
  step(dt) {
    if (!this.ok || this.sleep) return;
    const n = Math.min(6, Math.max(1, Math.ceil(dt / 0.0112))), h = dt / n;
    for (let s = 0; s < n; s++) this.sub(h);
    this.t += dt;
    // asleep when it has stopped moving for half a second
    let vmax = 0; for (let k = 0; k < this.x.length; k++) vmax = Math.max(vmax, this.x[k].distanceToSquared(this.xp[k]));
    vmax = Math.sqrt(vmax) / h; this.still = vmax < 0.06 ? this.still + dt : 0; if (this.still > 0.6 && this.t > 1) this.sleep = true;
  }
  sub(h) {
    const X = this.x, XP = this.xp, R = this.R, inv = R.inv, n = X.length, r0 = this.dt0 || h, g = GRAV * h * h;
    for (let k = 0; k < n; k++) {
      const p = X[k], q = XP[k], s = h / r0;                    // (the stored speed was for a step of r0)
      const vx = (p.x - q.x) * s * 0.998, vy = (p.y - q.y) * s * 0.998, vz = (p.z - q.z) * s * 0.998;
      q.copy(p); p.x += vx; p.y += vy + g; p.z += vz;
    }
    this.dt0 = h;
    for (let it = 0; it < 10; it++) {
      for (const [a, b, d] of this.stiff) this.dist(X[a], X[b], inv[a], inv[b], d, d);
      for (const [a, b, lo, hi] of this.range) this.dist(X[a], X[b], inv[a], inv[b], lo, hi);
      if (it % 2 === 0) this.hinges();
      this.collide();
    }
  }
  dist(p, q, wa, wb, lo, hi) {
    _a.subVectors(q, p); const d = _a.length(); if (d < 1e-6) return;
    const t = d < lo ? lo : d > hi ? hi : d; if (t === d) return;
    const k = (d - t) / d / (wa + wb); p.addScaledVector(_a, k * wa); q.addScaledVector(_a, -k * wb);
  }
  // knees bend forwards, elbows backwards (relative to the pelvis / chest facing)
  hinges() {
    const X = this.x, R = this.R;
    triBasis(X, R.parts[0].pts, _m); const fp = _c.clone();                  // pelvis forward (z of its basis)
    triBasis(X, R.parts[1].pts, _m); const fc = _c.clone();
    for (const [a, k, b, s] of R.hinge) {
      const f = s > 0 ? fp : fc, m = _a.addVectors(X[a], X[b]).multiplyScalar(0.5), off = _b.subVectors(X[k], m).dot(f) * s;
      if (off < 0.01) { const push = 0.01 - off; X[k].addScaledVector(f, push * s * 0.7); X[a].addScaledVector(f, -push * s * 0.15); X[b].addScaledVector(f, -push * s * 0.15); }
    }
  }
  collide() {
    const X = this.x, XP = this.xp, R = this.R;
    for (let k = 0; k < X.length; k++) {
      const p = X[k], r = R.rad[k] * this.scale, g = this.ground(p.x, p.z) + r;
      if (p.y < g) {
        p.y = g;
        // friction: what slid along the ground this step is mostly taken back
        const q = XP[k]; q.x = p.x - (p.x - q.x) * 0.55; q.z = p.z - (p.z - q.z) * 0.55; if (q.y < p.y) q.y = p.y - (p.y - q.y) * 0.2;
      }
      if (this.inside && this.inside(p.x + this.ax, p.z + this.az)) { const q = XP[k]; p.x = q.x; p.z = q.z; }
    }
  }
  // the pelvis, for the person's own position
  centre() { return this.x[0]; }
  facing() { triBasis(this.x, this.R.parts[0].pts, _m); return Math.atan2(_c.x, _c.z); }
  // every bone's skin now: each part's turn and shift since the start, applied to its bones' start skins
  pose() {
    const R = this.R, X = this.x;
    R.parts.forEach((p, k) => {
      if (p.type === 'tri') { triBasis(X, p.pts, _m); _m2.copy(this.B0[k]).transpose(); _m.multiply(_m2); this.Rq[k].setFromRotationMatrix(_m); }
      else {
        const qp = this.Rq[p.parent]; _a.copy(this.ax0[k]).applyQuaternion(qp); _b.subVectors(X[p.pts[1]], X[p.pts[0]]).normalize();
        _q.setFromUnitVectors(_a, _b); this.Rq[k].multiplyQuaternions(_q, qp);
      }
      // D = T(o1) R T(-o0)
      const D = this.D[k]; D.makeRotationFromQuaternion(this.Rq[k]); _a.copy(this.o0[k]).applyQuaternion(this.Rq[k]); D.setPosition(_b.subVectors(X[p.pts[0]], _a));
    });
    for (let b = 0; b < R.nb; b++) this.out[b].multiplyMatrices(this.D[R.boneParts[b]], this.W0[b]);
    // getting up: eased through a crouch (the sitting clip without its chair) into a standing pose
    if (this.target && this.blend > 0) {
      const u = this.blend * this.blend * (3 - 2 * this.blend);
      if (!this.crouch) return this.mix(this.out, this.target, u, this.bl || (this.bl = this.out.map(() => new THREE.Matrix4())));
      const b1 = this.bl || (this.bl = this.out.map(() => new THREE.Matrix4()));
      if (u < 0.55) return this.mix(this.out, this.crouch, u / 0.55, b1);
      return this.mix(this.crouch, this.target, (u - 0.55) / 0.45, b1);
    }
    return this.out;
  }
  // the standing pose to get up into (a clip frame placed by model), and on the way the crouch (another frame, optional)
  standUp(row, model, crouchRow = -1) {
    const F = frameMatrices(this.A, row, []); this.target = F.map((m) => new THREE.Matrix4().multiplyMatrices(model, m));
    if (crouchRow >= 0) { const C = frameMatrices(this.A, crouchRow, []); this.crouch = C.map((m) => new THREE.Matrix4().multiplyMatrices(model, m)); }
  }
  // Ma -> Mb by u, joint by joint: the root's place and turn blended, every other bone turned about its own joint relative
  // to its parent (so that no limb comes apart on the way)
  mix(Ma, Mb, u, out) {
    const S = this.A.skel, n = this.R.nb;
    for (let b = 0; b < n; b++) {
      const p = S.p[b];
      if (p < 0) { Ma[b].decompose(_p, _q, _s); Mb[b].decompose(_p2, _q2, _s2); _p.lerp(_p2, u); _q.slerp(_q2, u); _s.lerp(_s2, u); out[b].compose(_p, _q, _s); continue; }
      _m.copy(Ma[p]).invert().multiply(Ma[b]); _q.setFromRotationMatrix(_m);
      _m2.copy(Mb[p]).invert().multiply(Mb[b]); _q2.setFromRotationMatrix(_m2); _q.slerp(_q2, u);
      _a.set(S.h[3 * b], S.h[3 * b + 1], S.h[3 * b + 2]); _m.makeRotationFromQuaternion(_q); _b.copy(_a).applyQuaternion(_q); _m.setPosition(_a.sub(_b));
      out[b].multiplyMatrices(out[p], _m);
    }
    return out;
  }
}
