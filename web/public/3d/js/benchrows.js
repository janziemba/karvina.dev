// Benches stand in rows. The bench data gives every bench a random direction (a quarter of them with their backs to the path, no two
// neighbours alike), so a promenade looked like a scatter of furniture. Here, before the street furniture is built (and before the
// crowd picks seats on it), each bench is turned along the nearest path or street with its seat towards it; benches that stand
// together along the same path are put at one distance from it, in a row, and kept apart far enough not to overlap.
// F.benches: x, z (dm), yaw (1/1000 rad) per bench, changed in place. A bench is 1.8 m long along (cos a, -sin a) and looks towards
// (sin a, cos a). graphs: [walking graph, drive graph]; inside(x, z): true inside a building. Returns counts.
const TAU = Math.PI * 2, REACH = 25, ROW_GAP = 14, MIN_GAP = 2.3, MAX_MOVE = 3, MAX_ALONG = 2, FROM_EDGE = 0.9, PATH_R = 10;

function nearest(g, x, z) {
  let best = null, bd = REACH;
  for (const e of g.edgesNear(x, z, REACH)) {
    const p = e.pts;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2] - ax, bz = p[i + 3] - az, l2 = bx * bx + bz * bz; if (l2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2)), cx = ax + bx * t, cz = az + bz * t, d = Math.hypot(x - cx, z - cz);
      if (d < bd) { const l = Math.sqrt(l2); bd = d; best = { e, d, cx, cz, tx: bx / l, tz: bz / l, s: (e.cum[i / 2] || 0) + t * l, w: e.w || 2 }; }
    }
  }
  return best;
}

export function alignBenches(F, graphs, inside) {
  const B = F.benches; if (!B || !B.length) return { n: 0, turned: 0, rows: 0, moved: 0 };
  const [gw, gd] = graphs, items = [];
  for (let i = 0; i < B.length; i += 3) {
    const x = B[i] / 10, z = B[i + 1] / 10, w = nearest(gw, x, z), d = nearest(gd, x, z), n = w && (!d || w.d <= d.d + 3) ? w : d;
    if (!n) continue;
    const a0 = B[i + 2] / 1000, px = -n.tz, pz = n.tx;                              // a perpendicular of the path
    let sgn = px * (n.cx - x) + pz * (n.cz - z);                                     // + : that perpendicular points to the path
    if (Math.abs(sgn) < 0.3) sgn = px * Math.sin(a0) + pz * Math.cos(a0);            // on the path itself: keep the side it faced
    const fx = (sgn >= 0 ? 1 : -1) * px, fz = (sgn >= 0 ? 1 : -1) * pz;             // the direction the bench looks (towards the path)
    items.push({ i, x, z, n, fx, fz, side: sgn >= 0 ? 1 : -1, key: '' });
  }
  // the graph an edge belongs to is part of its identity (the two graphs number their edges alike)
  for (const it of items) it.key = (gw.edges[it.n.e.i] === it.n.e ? 'w' : 'd') + it.n.e.i + ':' + it.side;
  // turn every bench
  let turned = 0; for (const it of items) { const a = ((Math.atan2(it.fx, it.fz) % TAU) + TAU) % TAU; if (Math.abs(a - B[it.i + 2] / 1000) > 0.02) turned++; B[it.i + 2] = Math.round(a * 1000); }
  // rows: benches by the same path on the same side, close together along it
  const groups = new Map(); for (const it of items) if (it.n.d <= PATH_R) { let l = groups.get(it.key); if (!l) groups.set(it.key, l = []); l.push(it); }
  let rows = 0, moved = 0;
  for (const list of groups.values()) {
    list.sort((p, q) => p.n.s - q.n.s);
    let from = 0;
    for (let k = 1; k <= list.length; k++) {
      if (k < list.length && list[k].n.s - list[k - 1].n.s <= ROW_GAP) continue;
      const row = list.slice(from, k); from = k; if (row.length < 2) continue; rows++;
      const ds = row.map((r) => r.n.d).sort((p, q) => p - q), med = ds[row.length >> 1], dRow = Math.max(med, (row[0].n.w || 2) / 2 + FROM_EDGE);
      let sPrev = -1e9;
      for (const r of row) {
        let along = 0; const s = Math.max(r.n.s, sPrev + MIN_GAP); if (s - r.n.s <= MAX_ALONG) along = s - r.n.s; sPrev = r.n.s + along;
        if (Math.abs(dRow - r.n.d) > MAX_MOVE) continue;
        const nx = r.n.cx - r.fx * dRow + r.n.tx * along, nz = r.n.cz - r.fz * dRow + r.n.tz * along;     // (the bench is on the far side from where it looks)
        if (inside && inside(nx, nz)) continue;
        B[r.i] = Math.round(nx * 10); B[r.i + 1] = Math.round(nz * 10); moved++;
      }
    }
  }
  return { n: B.length / 3, aligned: items.length, turned, rows, moved };
}
