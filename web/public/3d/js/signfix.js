// The register of the traffic signs (data/city/signs.json) puts a sign where its post was surveyed and turns its plate the way the register says. Not every
// one of them stands where a driver meets it: some plates face away from the traffic they are for, some stand on the left of the road for the traffic they face, some
// posts were put inside the carriageway of the road model (it is a little wider than the real one). A sign is meant to stand on the right of the road, turned to the
// driver who comes towards it on that side, with exceptions (the left of a one-way street, a refuge, a wall), so:
//   - a plate that fits no road in reach (no road within 16 m whose traffic, driving towards the post, sees the plate face on and has the post on its right) is turned
//     half a round when that turn fits one; a plate that fits neither way (it faces a side street, it is a parking sign, nobody can say) is left as it is;
//   - a post that stands in the carriageway of the road it serves (a pole of its own, not a lamp pole or a wall) is moved out to the edge, on the right of that traffic.
// Only data is changed, once, before the signs are built (main.js). signs.js draws what it gets.
const CELL = 32, REACH = 16, FACE = 0.85;            // a plate must face the oncoming driver within about 32 degrees

export function fixSigns(data, graph) {
  const posts = data.posts, nP = posts.length / 4, edges = graph.edges, grid = new Map(), segs = [];
  const key = (i, j) => i * 100003 + j;
  for (const e of edges) {
    const p = e.pts, half = (e.w || 6) / 2;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], L = Math.hypot(bx - ax, bz - az); if (L < 0.01) continue;
      const s = { e, half, ax, az, dx: bx - ax, dz: bz - az, L, tx: (bx - ax) / L, tz: (bz - az) / L }, si = segs.length; segs.push(s);
      for (let a = Math.floor((Math.min(ax, bx) - REACH) / CELL); a <= Math.floor((Math.max(ax, bx) + REACH) / CELL); a++)
        for (let b = Math.floor((Math.min(az, bz) - REACH) / CELL); b <= Math.floor((Math.max(az, bz) + REACH) / CELL); b++) { const k = key(a, b); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(si); }
    }
  }
  const near = (x, z) => {                                   // the road segments within reach: { seg, d, px, pz }
    const out = [], l = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return out;
    for (const si of l) {
      const s = segs[si]; let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / (s.L * s.L); t = Math.max(0, Math.min(1, t));
      const px = s.ax + s.dx * t, pz = s.az + s.dz * t, d = Math.hypot(x - px, z - pz); if (d <= REACH) out.push({ s, d, px, pz });
    }
    return out;
  };
  // the road whose traffic sees a plate that faces (nx, nz) from (x, z) and has the post on its right; the nearest one
  const serves = (cands, x, z, nx, nz) => {
    let best = null;
    for (const c of cands) for (const sg of c.s.e.oneway ? [1] : [1, -1]) {
      const dx = sg * c.s.tx, dz = sg * c.s.tz;                     // the heading of the driver
      if (-(dx * nx + dz * nz) < FACE) continue;                     // he must be looking at the front of the plate
      const lat = (x - c.px) * -dz + (z - c.pz) * dx;                // (the right of heading (dx, dz) is (-dz, dx); positive: the post is on his right)
      if (!c.s.e.oneway && lat < 0.3) continue;
      if (!best || c.d < best.c.d) best = { c, dx, dz, lat };
    }
    return best;
  };
  const st = { posts: nP, ok: 0, turned: 0, moved: 0, left: 0, noRoad: 0 };
  for (let pi = 0; pi < nP; pi++) {
    let x = posts[4 * pi] / 10, z = posts[4 * pi + 1] / 10, yaw = posts[4 * pi + 2] / 1000; const mount = posts[4 * pi + 3];
    const cands = near(x, z); if (!cands.length) { st.noRoad++; continue; }
    let nx = Math.sin(yaw), nz = Math.cos(yaw), hit = serves(cands, x, z, nx, nz);
    if (hit) st.ok++;
    else {
      const flip = serves(cands, x, z, -nx, -nz);
      if (flip) { yaw += Math.PI; if (yaw > Math.PI) yaw -= 2 * Math.PI; nx = -nx; nz = -nz; hit = flip; posts[4 * pi + 2] = Math.round(yaw * 1000); st.turned++; }
      else st.left++;
    }
    // a pole of its own that stands in the carriageway it serves: out to the edge, on the right of its traffic
    if (hit && mount === 0) {
      const half = hit.c.s.half, lat = hit.lat;
      if (Math.abs(lat) < half - 0.3 && hit.c.d < half) {
        const want = half + 0.7, mv = want - lat;
        if (Math.abs(mv) <= 8) { x += -hit.dz * mv; z += hit.dx * mv; posts[4 * pi] = Math.round(x * 10); posts[4 * pi + 1] = Math.round(z * 10); st.moved++; }
      }
    }
  }
  return st;
}
