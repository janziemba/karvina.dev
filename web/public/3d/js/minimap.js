// A plain map of the town, drawn from the model's own data (no photographs, no tiles from anywhere): land use, water,
// railways, roads and buildings. mapData() decodes the features once (with their bounding boxes); drawRegion() draws the
// part of the town in a box at a scale onto a 2D canvas. Used for the whole town in the game menu (where to start:
// drawMinimap) and in tiles, sharper, for the radar in the corner (radar.js: mapTile).
import { dec } from './city.js';

// land-use colours by the area codes of process.py (AREA_T)
const LAND = {
  0: '#e9e4dc', 1: '#e6e3c4', 2: '#d6e4bb', 3: '#cfe3b6', 4: '#9fc48f', 5: '#ddd6dd', 6: '#eedbd8', 7: '#ddd8d0', 8: '#bcd6b0', 9: '#dbe6c4',
  10: '#cfe1b0', 11: '#e8dcc8', 12: '#e2dccf', 13: '#d8d2c4', 14: '#c6dcb0', 15: '#c4dcd4', 16: '#efe6c8', 17: '#c2e0ac', 18: '#d4e6c0', 19: '#b8dcaa',
  20: '#e6e0c8', 21: '#e6e3e6', 22: '#e8e6e2', 23: '#a9cbe6', 24: '#ddd9d4', 25: '#e2c9b0', 26: '#a9d3ea', 27: '#efe2c6',
};
const WATER = (t) => t === 23 || t === 26;

// one feature: its decoded rings (or lines) and their box
function feat(rings, extra) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const r of rings) for (let i = 0; i < r.length; i += 2) { const x = r[i], z = r[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return { rings, x0, z0, x1, z1, ...extra };
}
export function mapData(B, R, A) {
  const land = [], water = [], rivers = [], rails = [], roads = [], bld = [];
  if (A) for (let i = 0; i < A.t.length; i++) { const t = A.t[i]; if (!LAND[t]) continue; (WATER(t) ? water : land).push(feat(A.rings[i].map(dec), { col: LAND[t] })); }
  if (R && R.water) for (let i = 0; i < R.water.pts.length; i++) rivers.push(feat([dec(R.water.pts[i])], { w: (R.water.w[i] || 30) / 10 }));
  if (R && R.rails) for (const p of R.rails.pts) rails.push(feat([dec(p)]));
  if (R && R.roads) { const RD = R.roads; for (let i = 0; i < RD.pts.length; i++) roads.push(feat([dec(RD.pts[i])], { t: RD.type[i], w: (RD.w[i] || 40) / 10 })); roads.sort((a, b) => b.t - a.t); }
  if (B) for (const rs of B.rings) bld.push(feat([dec(rs[0])]));
  return { land, water, rivers, rails, roads, bld };
}

// the box x0..x0 + w / s, z0..z0 + h / s at s pixels a metre, onto c (a 2D context; its own transform is kept)
export function drawRegion(c, F, x0, z0, s, w, h) {
  const X1 = x0 + w / s, Z1 = z0 + h / s, m = 30;
  const vis = (f) => f.x1 >= x0 - m && f.x0 <= X1 + m && f.z1 >= z0 - m && f.z0 <= Z1 + m;
  const path = (r) => { c.moveTo((r[0] - x0) * s, (r[1] - z0) * s); for (let i = 2; i < r.length; i += 2) c.lineTo((r[i] - x0) * s, (r[i + 1] - z0) * s); };
  c.fillStyle = '#eef0e8'; c.fillRect(0, 0, w, h);
  for (const L of [F.land, F.water]) for (const f of L) { if (!vis(f)) continue; c.beginPath(); for (const r of f.rings) path(r); c.fillStyle = f.col; c.fill('evenodd'); }
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = LAND[23]; for (const f of F.rivers) { if (!vis(f)) continue; c.lineWidth = Math.max(1, f.w * s); c.beginPath(); path(f.rings[0]); c.stroke(); }
  c.strokeStyle = '#9a9a9a'; c.lineWidth = Math.max(1, 1.8 * s); c.setLineDash([Math.max(2, 6 * s), Math.max(2, 4 * s)]);
  for (const f of F.rails) { if (!vis(f)) continue; c.beginPath(); path(f.rings[0]); c.stroke(); } c.setLineDash([]);
  // roads: a casing, then the fill; paths thin, streets white, main roads yellow and widest
  for (const pass of [0, 1]) for (const f of F.roads) {
    const t = f.t; if (!vis(f) || (t >= 11 && pass === 0)) continue;
    const w0 = Math.max(t >= 11 ? 1.2 : 3, f.w);
    c.beginPath(); path(f.rings[0]);
    if (pass === 0) { c.strokeStyle = t <= 4 ? '#c9a54a' : '#b9b4aa'; c.lineWidth = w0 * s + Math.max(1.6, 1.2 * s); }
    else { c.strokeStyle = t >= 11 ? 'rgba(255,255,255,.8)' : t <= 4 ? '#f7d774' : '#ffffff'; c.lineWidth = Math.max(t >= 11 ? 0.8 : 1.4, w0 * s); }
    c.stroke();
  }
  c.fillStyle = '#c7bfb4'; c.strokeStyle = '#a99f93'; c.lineWidth = Math.max(0.6, 0.5 * s); c.beginPath(); let n = 0;
  for (const f of F.bld) { if (!vis(f)) continue; path(f.rings[0]); c.closePath(); n++; }
  if (n) { c.fill(); c.stroke(); }
}

// the whole town (the game menu's map); returns the canvas and how it lies: a world point (x, z) is at pixel
// ((x - x0) * s, (z - z0) * s)
export function drawMinimap(F, bounds, s = 0.2) {
  const [bx0, bz0, bx1, bz1] = bounds || [-7000, -5000, 5000, 9000];
  const x0 = bx0 - 200, z0 = bz0 - 200, W = Math.ceil((bx1 - bx0 + 400) * s), H = Math.ceil((bz1 - bz0 + 400) * s);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  drawRegion(cv.getContext('2d'), F, x0, z0, s, W, H);
  return { canvas: cv, x0, z0, s, w: W, h: H };
}

// a square tile of the town, `size` metres a side, at s pixels a metre, its corner at (tx * size, tz * size)
export function mapTile(F, tx, tz, size, s) {
  const px = Math.round(size * s), cv = document.createElement('canvas'); cv.width = px; cv.height = px;
  drawRegion(cv.getContext('2d'), F, tx * size, tz * size, s, px, px);
  return cv;
}
