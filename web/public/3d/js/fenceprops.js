// What a car does to a fence. Until now the fences (details.js buildFences) were only to look at: a car drove through them. Now a
// panel is a thing of the sim: a car that hits it slowly is stopped (it holds, like a bus shelter's frame), one that hits it hard
// enough breaks it: the panel falls the way the car pushed it, the car loses some speed (sim.js round: p.holdV, p.m), and there are
// splinters or wire and a clang (hooks.broke). A brick or concrete wall (style 'wall') does not break: it is a wall, like a tree
// trunk (shared.solid). A panel is 2.5 m long, so it is three circles; they break together (p.group). Like the lamps and the signs,
// the objects are sim.js Props ({ x, z, r, m, kind: 'pole', down, tilt, dir, place() }).
import * as THREE from 'three';

// style -> [speed (m/s) at which a car breaks it, mass (kg)]; the 3 m ball cage on a court is a mesh as well, but stiffer
const KIND = { picket: [3.2, 40], rail: [2.6, 30], mesh: [5.0, 70], cage: [6.5, 130] };
const R_PANEL = 0.45, R_WALL = 0.28, SPREAD = 0.95;
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), AX = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4();

// panels: city.fences.userData.panels; shared: { props (Props), solid (Map or undefined) }; hooks.broke(x, z, speed, style): debris and sound.
// There are 26,000 panels (74,000 circles), so a panel gets its objects only when somebody drives near: update(x, z) from the main loop for
// the car the viewer drives (a car of the traffic never breaks a fence, the traffic keeps to the roads). Cells of CELL m, built once.
const CELL = 48, NEAR = 1;
export function buildFenceProps(panels, shared, hooks = {}) {
  const solid = shared.solid || (shared.solid = new Map());
  const key = (x, z) => Math.floor(x / 8) * 8192 + Math.floor(z / 8);
  const setAt = (p, m) => { const a = p.rec; for (const mesh of a.meshes) { mesh.setMatrixAt(p.idx, m); mesh.instanceMatrix.needsUpdate = true; } };
  const cells = new Map(), done = new Set(); let made = 0, walls = 0, breakable = 0;
  for (const p of panels) { const k = Math.floor(p.x / CELL) * 4096 + Math.floor(p.z / CELL); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(p); }
  const make = (p) => {
    if (p.style === 'wall') {                                              // solid: a row of posts the car stops at
      for (let t = -p.len / 2 + 0.4; t <= p.len / 2 - 0.35; t += 0.8) { const x = p.x + p.dx * t, z = p.z + p.dz * t, k = key(x, z); let l = solid.get(k); if (!l) solid.set(k, l = []); l.push(x, z, R_WALL); }
      walls++; return;
    }
    const kind = p.style === 'mesh' && p.h > 3 ? 'cage' : p.style, [holdV, mass] = KIND[kind] || KIND.mesh;
    const nxz = [-p.dz, p.dx];                                             // the panel's normal: the way its top goes when it tips towards it
    const base = { r: R_PANEL, m: mass, kind: 'pole', down: false, tilt: 0, dir: 0, holdV };
    const main = {
      ...base, x: p.x, z: p.z,
      place() {                                                            // upright, or lying down towards dir (tilt 0 ... 1)
        if (this.tilt <= 0) return;
        const s = (nxz[0] * Math.sin(this.dir) + nxz[1] * Math.cos(this.dir)) >= 0 ? 1 : -1;
        AX.set(p.dx, 0, p.dz); Q.setFromAxisAngle(AX, s * this.tilt * Math.PI / 2 * 0.97);
        X.set(p.dx * p.len, 0, p.dz * p.len).applyQuaternion(Q); Y.set(0, p.h, 0).applyQuaternion(Q); Z.set(-p.dz, 0, p.dx).applyQuaternion(Q);
        M.makeBasis(X, Y, Z); P.set(this.x, 0.03 * this.tilt, this.z); M.setPosition(P); setAt(p, M);
      },
      onBreak(vn) { if (hooks.broke) hooks.broke(this.x, this.z, vn, kind); },
    };
    const side = [-1, 1].map((o) => ({ ...base, x: p.x + p.dx * o * SPREAD, z: p.z + p.dz * o * SPREAD, place() {} }));
    const group = [main, ...side]; for (const o of group) { o.group = group; shared.props.add(o); }
    p.prop = main;                                                         // (so that a test, or the debugger, can find the object of a panel)
    breakable++;
  };
  return {
    panels: panels.length,
    // the panels within one cell of (x, z) get their objects (once)
    update(x, z) {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let i = -NEAR; i <= NEAR; i++) for (let j = -NEAR; j <= NEAR; j++) { const k = (cx + i) * 4096 + (cz + j); if (done.has(k)) continue; done.add(k); const l = cells.get(k); if (l) { for (const p of l) make(p); made += l.length; } }
    },
    stats: () => ({ panels: panels.length, made, breakable, walls, cells: done.size }),
  };
}
