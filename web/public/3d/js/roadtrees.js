// A few of the register's trees stand in the middle of a road of the model (the survey is a metre or two off, and the road model is a little wider than the
// real one). Such a tree is moved out to the edge of the carriageway, just clear of it, or dropped when that place is on another carriageway too. Done once to the
// tree list (N.trees, N.crowns: x dm, z dm, height dm, kind; one crown width per tree) before anything is built from it. Bridges are left out: what grows
// under a bridge is not in the road above.
const CELL = 40, CLEAR = 1.3;

export function clearRoadTrees(N, graph) {
  const T = N.trees, C = N.crowns, n = T.length / 4, grid = new Map(), key = (i, j) => i * 100003 + j, segs = [];
  for (const e of graph.edges) {
    if (e.ys) continue;                                               // (elevated: a bridge or a ramp)
    const p = e.pts, half = (e.w || 6) / 2;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const si = segs.length; segs.push([p[i], p[i + 1], p[i + 2], p[i + 3], half]);
      for (let a = Math.floor((Math.min(p[i], p[i + 2]) - 14) / CELL); a <= Math.floor((Math.max(p[i], p[i + 2]) + 14) / CELL); a++)
        for (let b = Math.floor((Math.min(p[i + 1], p[i + 3]) - 14) / CELL); b <= Math.floor((Math.max(p[i + 1], p[i + 3]) + 14) / CELL); b++) { const k = key(a, b); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(si); }
    }
  }
  // the carriageway the point is deepest in: { depth (m inside its edge), nearest point, direction out } or null
  const worst = (x, z) => {
    const l = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return null; let best = null;
    for (const si of l) {
      const [ax, az, bx, bz, half] = segs[si], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1; let t = ((x - ax) * dx + (z - az) * dz) / L2; t = Math.max(0, Math.min(1, t));
      const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz), depth = half - d;
      if (depth > 0 && (!best || depth > best.depth)) { let ux = d > 0.05 ? (x - px) / d : -dz / Math.sqrt(L2), uz = d > 0.05 ? (z - pz) / d : dx / Math.sqrt(L2); best = { depth, px, pz, ux, uz, half }; }
    }
    return best;
  };
  const keep = [], st = { trees: n, moved: 0, removed: 0 };
  const nt = [], nc = [];
  for (let i = 0; i < n; i++) {
    let x = T[4 * i] / 10, z = T[4 * i + 1] / 10, ox = x, oz = z;
    const w = worst(x, z);
    if (w) {
      const nx = w.px + w.ux * (w.half + CLEAR), nz = w.pz + w.uz * (w.half + CLEAR);
      if (!worst(nx, nz)) { x = nx; z = nz; st.moved++; } else { st.removed++; continue; }
    }
    nt.push(Math.round(x * 10), Math.round(z * 10), T[4 * i + 2], T[4 * i + 3]); if (C) nc.push(C[i]);
  }
  if (st.moved + st.removed) { N.trees = T instanceof Int16Array ? Int16Array.from(nt) : Array.isArray(T) ? nt : T.constructor.from(nt); if (C) N.crowns = C instanceof Int16Array ? Int16Array.from(nc) : Array.isArray(C) ? nc : C.constructor.from(nc); }
  return st;
}
