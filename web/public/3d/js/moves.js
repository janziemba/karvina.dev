// Punches, kicks and a pistol held out, laid over a clip frame of a Rocketbox avatar (humans.js poseDraw): the clip gives
// the body (standing, or the legs walking), these functions then move the points of its doll (ragdoll.js) - the arms, or
// the kicking leg - and the doll's parts turn the skin with them. e: how far the move has got, 0 (rest) .. 1 (full out).
// The points are those of ragdoll.js PTS, in its order.
import * as THREE from 'three';

const P = 0, C = 1, N = 2, HT = 3, LHip = 4, RHip = 5, LS = 6, RS = 7, LE = 8, RE = 9, LW = 10, RW = 11, LF = 12, RF = 13, LK = 14, RK = 15, LA = 16, RA = 17, LT = 18, RT = 19;
const UP = new THREE.Vector3(0, 1, 0), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _h = new THREE.Vector3();
const ARM = { L: [LS, LE, LW, LF], R: [RS, RE, RW, RF] };

// two bones from the root a: the end wants to be at t, the middle joint bends towards hint; f: the tip beyond the end, along
// the lower bone (a hand's or a foot's length)
function ik(X, a, m, e, f, t, hint, tipDir = null) {
  const la = X[a].distanceTo(X[m]), lb = X[m].distanceTo(X[e]), lf = X[e].distanceTo(X[f]);
  _a.subVectors(t, X[a]); let d = _a.length(); if (d < 1e-4) return; _a.divideScalar(d); d = Math.min(Math.max(d, Math.abs(la - lb) + 0.01), la + lb - 1e-3);
  const along = (la * la + d * d - lb * lb) / (2 * d), h = Math.sqrt(Math.max(0, la * la - along * along));
  _h.copy(hint).addScaledVector(_a, -hint.dot(_a)); if (_h.lengthSq() < 1e-6) _h.set(0, -1, 0).addScaledVector(_a, _a.y); _h.normalize();
  X[m].copy(X[a]).addScaledVector(_a, along).addScaledVector(_h, h);
  X[e].copy(X[a]).addScaledVector(_a, d);
  _b.copy(tipDir || _c.subVectors(X[e], X[m])).normalize(); X[f].copy(X[e]).addScaledVector(_b, lf);
}
// turn points about the vertical through o by angle a
function twist(X, ids, o, a) { const s = Math.sin(a), c = Math.cos(a); for (const k of ids) { const x = X[k].x - o.x, z = X[k].z - o.z; X[k].x = o.x + x * c + z * s; X[k].z = o.z - x * s + z * c; } }
// turn points about the horizontal axis ax through o by angle a (forwards or back)
function lean(X, ids, o, ax, a) { const q = new THREE.Quaternion().setFromAxisAngle(ax, a); for (const k of ids) X[k].sub(o).applyQuaternion(q).add(o); }
const UPPER = [N, HT, LS, RS, LE, RE, LW, RW, LF, RF];
function frame(X, yaw) {
  _f.set(Math.sin(yaw), 0, Math.cos(yaw));
  _r.subVectors(X[RS], X[LS]); _r.y = 0; if (_r.lengthSq() < 1e-6) _r.set(_f.z, 0, -_f.x); _r.normalize();      // the figure's own right
  return X[LS].distanceTo(X[RS]) / 0.36;                                       // its size (a shoulder width of 36 cm = 1)
}
// both fists up by the chin (sd: which one; k 0..1 how far)
function guard(X, sd, sc, k = 1) {
  const [s, el, w, f] = ARM[sd], side = sd === 'R' ? 1 : -1;
  if (k <= 0) return;
  const t = _d.copy(X[N]).addScaledVector(_f, 0.27 * sc).addScaledVector(_r, side * 0.1 * sc).addScaledVector(UP, -0.1 * sc);
  if (k < 1) t.lerp(X[w], 1 - k);
  ik(X, s, el, w, f, t, _c.set(0, -1, 0).addScaledVector(_r, side * 0.7).addScaledVector(_f, -0.3), _b.copy(UP).addScaledVector(_f, 0.5));
}

// a punch with the hand sd ('L' or 'R'); the other fist keeps the guard
export function punch(rd, yaw, sd, e) {
  const X = rd.x, sc = frame(X, yaw), side = sd === 'R' ? 1 : -1;
  // the shoulders turn into the blow
  const a0 = 0.42 * e; twist(X, UPPER, X[C], a0); if (_d.subVectors(X[ARM[sd][0]], X[C]).dot(_f) < 0) twist(X, UPPER, X[C], -2 * a0);
  frame(X, yaw); guard(X, sd === 'R' ? 'L' : 'R', sc);
  const [s, el, w, f] = ARM[sd], reach = X[s].distanceTo(X[el]) + X[el].distanceTo(X[w]);
  const g = _a.copy(X[N]).addScaledVector(_f, 0.27 * sc).addScaledVector(_r, side * 0.1 * sc).addScaledVector(UP, -0.1 * sc);
  const out = new THREE.Vector3().copy(X[s]).addScaledVector(_f, reach * 0.97).addScaledVector(_r, -side * 0.06 * sc).addScaledVector(UP, 0.02 * sc);
  const t = g.clone().lerp(out, e);
  ik(X, s, el, w, f, t, _c.set(0, -1, 0).addScaledVector(_r, side * 0.9), _b.copy(_f).addScaledVector(UP, 0.15));
}
// a front kick with the right leg: the knee comes up, the leg shoots out at hip height and back; the body leans back
export function kick(rd, yaw, e) {
  const X = rd.x, sc = frame(X, yaw);
  lean(X, UPPER, X[C], _r, -0.32 * e); frame(X, yaw);
  guard(X, 'L', sc, 0.8); guard(X, 'R', sc, 0.8);
  const L = X[RHip].distanceTo(X[RK]) + X[RK].distanceTo(X[RA]), h = X[RHip], a0 = X[RA].clone();
  const chamber = h.clone().addScaledVector(_f, 0.38 * L).addScaledVector(UP, -0.38 * L), out = h.clone().addScaledVector(_f, 0.9 * L).addScaledVector(UP, 0.02 * L);
  const t = e < 0.5 ? a0.lerp(chamber, e / 0.5) : chamber.lerp(out, (e - 0.5) / 0.5);
  const toe = _b.copy(_f).multiplyScalar(0.3 + e).addScaledVector(UP, e > 0.5 ? (e - 0.5) * 0.8 : -0.4 * (1 - e));
  ik(X, RHip, RK, RA, RT, t, _c.copy(_f).addScaledVector(UP, 0.4), toe);
}
// the pistol held out in the right hand, the left under it, towards yaw and pitch (radians up); returns the hand and the aim
export function aim(rd, yaw, pitch, out = {}) {
  const X = rd.x; frame(X, yaw);
  const d = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  twist(X, UPPER, X[C], 0.18); if (_a.subVectors(X[RS], X[C]).dot(_f) < 0) twist(X, UPPER, X[C], -0.36);
  const sc = frame(X, yaw), reach = X[RS].distanceTo(X[RE]) + X[RE].distanceTo(X[RW]);
  const hand = X[RS].clone().addScaledVector(d, reach * 0.93).addScaledVector(_r, -0.1 * sc);
  ik(X, RS, RE, RW, RF, hand, _c.set(0, -1, 0).addScaledVector(_r, 0.6), d);
  const left = hand.clone().addScaledVector(_r, -0.05 * sc).addScaledVector(UP, -0.05 * sc).addScaledVector(d, -0.04 * sc);
  ik(X, LS, LE, LW, LF, left, _c.set(0, -1, 0).addScaledVector(_r, -0.6), _b.copy(d).addScaledVector(_r, 0.5));
  out.hand = X[RW].clone(); out.dir = d; return out;
}
// lying down on the back, from a standing frame: e 0 (standing) .. 1 (lying). First the figure sits down behind its feet
// (knees up, the body leaning a little forwards over them), then lies back, the legs sliding out straight along the ground;
// played backwards it gets up the same way. gy: the ground's height under it (the y the figure stands at).
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const BODY = [C, N, HT, LS, RS, LE, RE, LW, RW, LF, RF];
export function lieDown(rd, yaw, e, gy = 0) {
  const X = rd.x, sc = frame(X, yaw), s1 = sm(0, 0.5, e), s2 = sm(0.4, 1, e);
  const la = X[LA].clone(), ra = X[RA].clone(), aY = Math.min(la.y, ra.y) - gy;          // the feet where they stand; the ankles' height
  const leg = X[LHip].distanceTo(X[LK]) + X[LK].distanceTo(X[LA]);
  // the upper body: leaning back a little on its hands while sitting down, then back until it lies on the ground (the arms
  // along it). (lean about the figure's right: positive tips it backwards)
  lean(X, BODY, X[P], _r, 0.25 * s1 + 1.29 * s2);
  // the pelvis comes down behind the feet, to the height it has lying on the back
  const p0 = X[P].clone(), hp = p0.y - gy, back = (0.3 * s1 + 0.12 * s2) * sc;
  const d = new THREE.Vector3().copy(_f).multiplyScalar(-back); d.y = (0.14 * sc - hp) * s1 - 0.03 * sc * s2;
  for (const k of [P, LHip, RHip, LK, RK, LA, RA, LT, RT, ...BODY]) X[k].add(d);      // (the whole legs too, so that their bones keep their lengths for ik)
  // the arms: hands to the ground beside the hips while it sits, along the body once it lies
  for (const sd of ['L', 'R']) { const [s, el, w, f] = ARM[sd], side = sd === 'R' ? 1 : -1, k = s1 * (1 - s2);
    if (k <= 0.01) continue;
    const t = _d.copy(X[P]).addScaledVector(_r, side * 0.24 * sc).addScaledVector(_f, -0.18 * sc); t.y = gy + 0.04 * sc; t.lerp(X[w], 1 - k);
    ik(X, s, el, w, f, t, _c.set(0, 0, 0).addScaledVector(_f, -1).addScaledVector(_r, side * 0.5), _b.copy(_f).addScaledVector(_r, side * 0.3)); }
  // the legs: the feet stay put while it sits down, then slide out until the legs lie straight, toes up
  for (const [h, kn, an, to, a0] of [[LHip, LK, LA, LT, la], [RHip, RK, RA, RT, ra]]) {
    const out = _a.copy(X[h]).addScaledVector(_f, leg * 0.99); out.y = gy + Math.max(0.06 * sc, aY * 0.8);
    const t = a0.clone().lerp(out, s2);
    ik(X, h, kn, an, to, t, _c.copy(_f).addScaledVector(UP, 1.2), _b.copy(_f).multiplyScalar(1 - s2).addScaledVector(UP, 0.25 + s2));
  }
}
