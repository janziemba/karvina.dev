// What is under a car off the street: soft ground (grass, fields, gardens, parks, woods - wheels sink in, leave ruts and
// throw mud) or a hard surface (car parks, paved squares, yards, industrial and railway land). From the land-use areas
// (process.py AREA_T codes) and the street graph: within a street's width it is the street.
import { dec } from './city.js';

// hard: industrial 5, commercial 6, railway 7, farmyard 11, playground 20, parking 21, paved 22, garages 24, track 25,
// swimming pool 26, school 27
const HARD = new Set([5, 6, 7, 11, 20, 21, 22, 24, 25, 26, 27]);
const C = 48;

export class Surface {
  constructor(A, graph) {
    this.g = graph; this.grid = new Map(); this.rings = []; this.t = [];
    for (let i = 0; i < A.rings.length; i++) {
      const t = A.t[i]; if (t === 23) continue;                       // (water: waterAt says)
      const rings = A.rings[i].map(dec), r = rings[0]; if (!r || r.length < 6) continue;
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]); x1 = Math.max(x1, r[k]); z0 = Math.min(z0, r[k + 1]); z1 = Math.max(z1, r[k + 1]); }
      if ((x1 - x0) * (z1 - z0) > 4e6) continue;                       // (a huge area says little)
      const id = this.rings.length; this.rings.push(rings); this.t.push(t);
      for (let gx = Math.floor(x0 / C); gx <= Math.floor(x1 / C); gx++) for (let gz = Math.floor(z0 / C); gz <= Math.floor(z1 / C); gz++) { const k = gx * 100003 + gz; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(id); }
    }
  }
  // 'road', 'hard' or 'soft'
  at(x, z) {
    if (this.g) for (const e of this.g.edgesNear(x, z, 14)) { const w = (e.w || 6) / 2 + 0.7, p = e.pts; for (let k = 0; k + 3 < p.length; k += 2) { if (segD2(x, z, p[k], p[k + 1], p[k + 2], p[k + 3]) < w * w) return 'road'; } }
    const l = this.grid.get(Math.floor(x / C) * 100003 + Math.floor(z / C)); let soft = false;
    if (l) for (const id of l) { const R = this.rings[id]; if (!pip(R[0], x, z)) continue; let hole = false; for (let h = 1; h < R.length; h++) if (pip(R[h], x, z)) { hole = true; break; } if (hole) continue; if (HARD.has(this.t[id])) return 'hard'; soft = true; }
    return 'soft';
  }
}
function segD2(x, z, ax, az, bx, bz) { const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1; let t = ((x - ax) * ex + (z - az) * ez) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = ax + ex * t - x, dz = az + ez * t - z; return dx * dx + dz * dz; }
function pip(r, x, z) { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
