// What a car does to a street lamp. A tall lamp (a steel or concrete pole, 6 m and more) is a wall to it, like a tree trunk: it
// stops the car (sim.js: shared.solid). A light one (the garden and park lamps up to 5 m, the cast-iron lanterns of the old town)
// holds against a slow push and breaks off at speed: it falls over the way it was hit, and its pool of light goes out. Like the
// signs and bins, it is a sim.js Props object ({ x, z, r, m, kind: 'pole', down, tilt, dir, place() }).
import * as THREE from 'three';

const SMALL_H = 5;          // m: up to this height a lamp is light enough to be knocked over
const SOLID_R = 0.2;        // m: the radius of the foot of a tall lamp
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

// L: what buildLamps made (city.lamps); N: the lamp data (N.lamps, N.lampMeta)
export function buildLampProps(L, N) {
  const lamps = N.lamps, meta = N.lampMeta, n = lamps.length / 3, solid = new Map(), knock = [];
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), m4 = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  // the lamps were cut into squares (main.js chunkInstanced): change the instance where it now is
  const setAt = (mesh, i, m) => {
    const part = mesh.userData.part && mesh.userData.part[i];
    if (part) { part.setMatrixAt(mesh.userData.at[i], m); part.instanceMatrix.needsUpdate = true; } else { mesh.setMatrixAt(i, m); mesh.instanceMatrix.needsUpdate = true; }
  };
  let tall = 0;
  for (let i = 0; i < n; i++) {
    const x = lamps[3 * i] / 10, z = lamps[3 * i + 1] / 10, yaw = lamps[3 * i + 2] / 100, lantern = L.isLant[i] === 1, h = meta ? meta.h[i] : 0;
    if (!lantern && !(h > 0 && h <= SMALL_H)) {                          // a tall one (no height given: the usual 7.5 m pole of the model)
      const k = Math.floor(x / 8) * 8192 + Math.floor(z / 8); let l = solid.get(k); if (!l) solid.set(k, l = []); l.push(x, z, SOLID_R); tall++; continue;
    }
    const idx = L.idx[i], hs = L.hs[i];
    knock.push({
      x, z, yaw, r: 0.14, m: 45, kind: 'pole', down: false, tilt: 0, dir: 0, dark: false,
      place() {                                                           // where it is now: upright, or tipped over towards dir (tilt 0 ... 1)
        if (this.tilt > 0) qa.setFromAxisAngle(Y, this.dir).multiply(qb.setFromAxisAngle(X, this.tilt * Math.PI / 2 * 0.985)).multiply(qb.setFromAxisAngle(Y, this.yaw - this.dir)); else qa.setFromAxisAngle(Y, this.yaw);
        p.set(this.x, 0.08 * this.tilt, this.z); s.set(1, hs, 1); m4.compose(p, qa, s);
        if (lantern) setAt(L.lantern, idx, m4); else { setAt(L.mesh, idx, m4); setAt(L.lo, idx, m4); }
        if (this.tilt > 0.25 && !this.dark) { this.dark = true; setAt(L.pools, i, zero); }       // the light goes out
      },
    });
  }
  return { solid, knock, counts: { tall, light: knock.length } };
}
