// The game's minimap (a round radar at the corner, as in the GTA games): the town's plain map (minimap.js) turned so that
// the way the camera looks is up, the player an arrow in the middle, the hospitals (H) and the police station (P) as
// badges - at the rim when they are off the map, so they show the way - the police cars on the chase as flashing dots, and
// S at the rim where north is (sever). Drawn on a small 2D canvas some thirty times a second.
import { mapTile } from './minimap.js';
const TAU = Math.PI * 2;
// tiles of the map: close (256 m at 1.6 px a metre) and wide (1024 m at 0.4), drawn as they are first needed (one a frame)
const LEVELS = [{ size: 256, s: 1.6 }, { size: 1024, s: 0.4 }], KEEP = 48;

export class Radar {
  // getData: () => the map's features (minimap.js mapData), asked for the first time the radar shows
  // marks: [{ x, z, kind: 'hospital' | 'police', name }]
  constructor(getData, marks) {
    this.getData = getData; this.marks = marks; this.F = null; this.tiles = new Map(); this.t = 0; this.acc = 1; this.on = false; this.k = 0.8;
    const coarse = matchMedia('(pointer: coarse)').matches;
    const css = document.createElement('style');
    css.textContent = `#radar{position:fixed;left:14px;bottom:14px;z-index:7;width:170px;height:170px;border-radius:50%;pointer-events:none;display:none;
        box-shadow:0 0 0 3px rgba(18,22,26,.85),0 3px 14px rgba(0,0,0,.45)}
      #radar canvas{width:100%;height:100%;border-radius:50%;display:block}
      body.radarOn #liveBox{left:200px}
      #radar.touch{width:112px;height:112px;left:calc(16px + env(safe-area-inset-left));bottom:auto;top:calc(236px + env(safe-area-inset-top))}
      @media (orientation:landscape){#radar.touch{top:auto;bottom:calc(22px + env(safe-area-inset-bottom));left:calc(170px + env(safe-area-inset-left));width:104px;height:104px}
        body.radarOn #liveBox{left:290px}}`;
    document.head.appendChild(css);
    this.el = document.createElement('div'); this.el.id = 'radar'; if (coarse) this.el.classList.add('touch');
    this.el.title = 'Mapa okolí: šipka jste vy, H nemocnice, P policie, S sever';
    this.cv = document.createElement('canvas'); this.el.appendChild(this.cv); document.body.appendChild(this.el);
    this.ctx = this.cv.getContext('2d');
  }
  show(on) {
    if (on === this.on) return; this.on = on; this.el.style.display = on ? 'block' : 'none'; document.body.classList.toggle('radarOn', on);
    if (on && !this.F) { try { this.F = this.getData(); } catch (e) { console.error('radar map', e); } }
  }
  // me: { x, z, yaw (the way the player faces: forward = (sin, cos)), speed m/s, alt m above the ground };
  // look: the camera's forward direction (x, z); chasers: police cars on the chase
  update(dt, me, look, chasers) {
    if (!this.on || !me) return;
    this.t += dt; this.acc += dt; if (this.acc < 1 / 30) return; this.acc = 0;
    const el = this.el, D = Math.round(el.clientWidth * Math.min(2, devicePixelRatio || 1)); if (!D) return;
    if (this.cv.width !== D) { this.cv.width = D; this.cv.height = D; }
    const c = this.ctx, R = D / 2, px = D / 170;                         // (px: one pixel of the 170 px radar)
    // the scale: close on foot, wider the faster (and the higher) the player goes
    const want = (me.alt > 30 ? 0.16 : me.speed > 14 ? 0.32 : me.speed > 6 ? 0.48 : 0.75) * px;
    this.k += (want - this.k) * Math.min(1, dt * 3 + 0.05); const k = this.k;
    // the turn: the camera's way up
    const th = -Math.PI / 2 - Math.atan2(look.z, look.x), cs = Math.cos(th), sn = Math.sin(th);
    const toScr = (x, z) => { const dx = (x - me.x) * k, dz = (z - me.z) * k; return [R + dx * cs - dz * sn, R + dx * sn + dz * cs]; };
    c.save(); c.clearRect(0, 0, D, D);
    c.beginPath(); c.arc(R, R, R, 0, TAU); c.clip();
    c.fillStyle = '#e4e7df'; c.fillRect(0, 0, D, D);
    if (this.F) {
      // the tiles under the circle, in world metres (turned and scaled about the player); a close tile not drawn yet: the
      // wide one under it meanwhile
      const r = R / k + 2, hi = k / px > 0.4; let made = 0;
      c.save(); c.translate(R, R); c.rotate(th); c.scale(k, k); c.translate(-me.x, -me.z); c.imageSmoothingEnabled = true;
      for (const lv of hi ? [1, 0] : [1]) { const L = LEVELS[lv];
        for (let tx = Math.floor((me.x - r) / L.size); tx <= Math.floor((me.x + r) / L.size); tx++) for (let tz = Math.floor((me.z - r) / L.size); tz <= Math.floor((me.z + r) / L.size); tz++) {
          const key = lv + ':' + tx + ':' + tz; let t = this.tiles.get(key);
          if (!t && made < 1) { t = mapTile(this.F, tx, tz, L.size, L.s); made++; this.tiles.set(key, t); if (this.tiles.size > KEEP) this.tiles.delete(this.tiles.keys().next().value); }
          else if (t) { this.tiles.delete(key); this.tiles.set(key, t); }        // (most recently used last)
          if (t) c.drawImage(t, tx * L.size, tz * L.size, L.size + 0.5 / k, L.size + 0.5 / k);
        } }
      c.restore();
    }
    // a soft dark rim
    const g = c.createRadialGradient(R, R, R * 0.72, R, R, R); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.22)'); c.fillStyle = g; c.fillRect(0, 0, D, D);
    // the police cars on the chase: flashing red and blue
    if (chasers) { const fl = Math.floor(this.t * 4) % 2;
      for (const q of chasers) { if (!q.live) continue; const [x, y] = toScr(q.x, q.z), d = Math.hypot(x - R, y - R); if (d > R - 4 * px) continue;
        c.beginPath(); c.arc(x, y, 4 * px, 0, TAU); c.fillStyle = fl ? '#e5322d' : '#2d6be5'; c.fill(); c.lineWidth = 1.5 * px; c.strokeStyle = '#fff'; c.stroke(); } }
    // places: inside the map where they are, else on the rim in their direction
    for (const m of this.marks) {
      let [x, y] = toScr(m.x, m.z); const dx = x - R, dy = y - R, d = Math.hypot(dx, dy), rim = R - 12 * px, out = d > rim;
      if (out) { x = R + dx / d * rim; y = R + dy / d * rim; }
      this.badge(x, y, m.kind, out ? 0.8 : 1, px);
    }
    // the player: an arrow, its way relative to the camera's
    { const a = Math.atan2(Math.cos(me.yaw), Math.sin(me.yaw)) + th;
      c.save(); c.translate(R, R); c.rotate(a + Math.PI / 2); const s = 7 * px;
      c.beginPath(); c.moveTo(0, -s * 1.35); c.lineTo(s, s); c.lineTo(0, s * 0.45); c.lineTo(-s, s); c.closePath();
      c.fillStyle = '#ffffff'; c.strokeStyle = 'rgba(20,24,28,.9)'; c.lineWidth = 2.2 * px; c.stroke(); c.fill(); c.restore(); }
    c.restore();
    // north (sever) on the rim
    { const nx = sn, ny = -cs, x = R + nx * (R - 11 * px), y = R + ny * (R - 11 * px);       // (north, (0, -1) on the map, turned)
      c.beginPath(); c.arc(x, y, 9 * px, 0, TAU); c.fillStyle = '#c8322d'; c.fill(); c.lineWidth = 1.5 * px; c.strokeStyle = '#fff'; c.stroke();
      c.fillStyle = '#fff'; c.font = `700 ${Math.round(11 * px)}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('S', x, y + 0.5 * px); }
  }
  badge(x, y, kind, sc, px) {
    const c = this.ctx, r = 8.5 * px * sc;
    c.beginPath(); c.arc(x, y, r, 0, TAU);
    c.fillStyle = kind === 'hospital' ? '#ffffff' : '#1f4fb4'; c.fill(); c.lineWidth = 1.6 * px; c.strokeStyle = kind === 'hospital' ? '#d33a2f' : '#ffffff'; c.stroke();
    c.fillStyle = kind === 'hospital' ? '#d33a2f' : '#ffffff'; c.font = `800 ${Math.round(11 * px * sc)}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(kind === 'hospital' ? 'H' : 'P', x, y + 0.5 * px);
  }
}
