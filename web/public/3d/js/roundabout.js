// Nobody walks over a roundabout. The footway data has paths that cross the central island and the ring road (a path drawn
// straight through, or a crossing of the ring itself); pedestrians followed them. Here the walking network is cleaned before
// the graph is built: every footway that has a point inside a ring (the centre line of the one-way ring road, which takes in
// the island and the inner half of the carriageway) is dropped. The crossings on the arms, outside the ring, and the
// pavement round the outside stay. Ring polygons come from sim.js roundaboutRings.
// walk: the raw walking graph (data/graphs.json 'walk': nodes, edges [a, b, delta-coded points, ...]); rings: roundaboutRings(drive graph);
// dec: city.js dec (the delta decoding). Returns the cleaned graph and how many footways went.
export function walkAroundRings(walk, rings, dec) {
  const roundness = (pts) => { let a = 0, per = 0; for (let i = 0; i < pts.length; i += 2) { const j = (i + 2) % pts.length; a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1]; per += Math.hypot(pts[j] - pts[i], pts[j + 1] - pts[i + 1]); } return per > 0 ? 4 * Math.PI * (Math.abs(a) / 2) / (per * per) : 0; };
  const polys = rings.map((path) => {
    const pts = []; for (const e of path) for (let k = 0; k < e.pts.length; k += 2) pts.push(e.pts[k], e.pts[k + 1]);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k < pts.length; k += 2) { x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]); z0 = Math.min(z0, pts[k + 1]); z1 = Math.max(z1, pts[k + 1]); }
    return { pts, x0, x1, z0, z1, round: roundness(pts) };
  }).filter((P) => P.round >= 0.8);       // (only a ring that is round: a ring with a detour in it (0.61 near the Olše) is not one roundabout)
  const inside = (P, x, z) => {
    if (x < P.x0 || x > P.x1 || z < P.z0 || z > P.z1) return false;
    const p = P.pts; let c = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
    return c;
  };
  let dropped = 0; const kept = [];
  for (const e of walk.edges) {
    const p = dec(e[2]); let hit = false;
    for (let k = 0; k + 1 < p.length / 2 && !hit; k++) {
      const ax = p[2 * k], az = p[2 * k + 1], bx = p[2 * k + 2], bz = p[2 * k + 3], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L));      // (a point every metre or less)
      for (let q = 0; q <= n && !hit; q++) { const x = ax + (bx - ax) * q / n, z = az + (bz - az) * q / n; for (const P of polys) if (inside(P, x, z)) { hit = true; break; } }
    }
    if (hit) dropped++; else kept.push(e);
  }
  return { graph: dropped ? { ...walk, edges: kept } : walk, dropped, rings: polys.length };
}
