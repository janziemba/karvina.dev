// Road closures and restrictions in Karviná. They come from the national traffic information centre (NDIC, ŘSD), as the city's
// map portal shows them, through live/closures (a small JSON made by the karvina.dev site, web/app/3d/live/closures/route.ts).
// A missing or failing answer simply means "no closures": the page never depends on it.
//
// Shown: a striped tape along the closed street, barriers with a "no entry" sign at the ends of a closure (a restriction gets only
// the tape, in orange), a label above, and a list in the corner (click: fly there). A closure counts at the simulated time
// (the clock of the page), so that the time machine shows what was or will be closed. Texts from the feed are put in with
// textContent only.
import * as THREE from 'three';
import { ORDER } from './city.js';

const LAT0 = 49.85415, LON0 = 18.5414, RE = 6378137, KZ = RE * Math.PI / 180, KX = KZ * Math.cos(LAT0 * Math.PI / 180);
const RED = '#d62a24', ORANGE = '#f08a00', TAPE_STEP = 2.5, LABEL_RANGE = 1200, UPCOMING_DAYS = 30;
const STATE_TEXT = { closed: 'Uzavřeno', works: 'Omezení' };
const fmt = (ms, withYear) => new Date(ms).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'Europe/Prague' });
const range = (a, b) => fmt(a, false) + ' – ' + fmt(b, true);

function tex(draw, size = 64) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const stripes = (color) => tex((g, s) => {            // diagonal tape, 2 bands to the tile
  g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, s, s); g.fillStyle = color;
  for (let k = -1; k < 3; k++) { g.beginPath(); g.moveTo(k * s / 2, 0); g.lineTo(k * s / 2 + s / 4, 0); g.lineTo(k * s / 2 + s / 4 + s, s); g.lineTo(k * s / 2 + s, s); g.closePath(); g.fill(); }
});
const noEntry = () => tex((g, s) => {                  // B 1, "zákaz vjezdu"
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 1, 0, 7); g.fill();
  g.fillStyle = '#c8201c'; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 5, 0, 7); g.fill();
  g.fillStyle = '#ffffff'; g.fillRect(s * 0.2, s * 0.43, s * 0.6, s * 0.14);
}, 128);

export class Closures {
  // scene, ground(x, z) = height of the ground in the scene, now() = the page's clock (ms), labelsEl, box = { chip, list } (elements), onFly(item)
  constructor({ scene, ground, now, labelsEl, box, onFly }) {
    Object.assign(this, { scene, ground, now, labelsEl, box, onFly });
    this.group = new THREE.Group(); this.group.name = 'closures'; scene.add(this.group);
    this.items = []; this.enabled = true; this.t = 0; this.ok = null; this.v = new THREE.Vector3(); this.graph = null; this.marked = []; this.stats = { closedEdges: 0 };
    this.mat = {
      tape: { closed: this.tapeMat(RED, 4.0), works: this.tapeMat(ORANGE, 2.4) },
      board: new THREE.MeshStandardMaterial({ map: stripes(RED), roughness: 0.6 }), leg: new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.5, metalness: 0.4 }),
      sign: new THREE.MeshStandardMaterial({ map: noEntry(), roughness: 0.45 }),
    };
    this.mat.board.map.repeat.set(3, 1);
    this.geo = { board: new THREE.BoxGeometry(3.2, 0.28, 0.05), leg: new THREE.BoxGeometry(0.07, 1.0, 0.07), pole: new THREE.BoxGeometry(0.06, 2.3, 0.06), disc: new THREE.CircleGeometry(0.34, 20) };
    if (box && box.chip) box.chip.onclick = () => { const open = box.list.hidden; box.list.hidden = !open; box.chip.classList.toggle('open', open); };
    this.timer = setInterval(() => { if (!document.hidden) this.load(this.url); }, 15 * 60 * 1000);
  }
  tapeMat(color, width) {
    const m = new THREE.MeshStandardMaterial({ map: stripes(color), roughness: 0.9, metalness: 0, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false });
    m.defines = { GROUND_LAYER: 1 }; m.userData.width = width; return m;       // (a flat ground layer, as the markings: terrain.js)
  }

  async load(url = 'live/closures') {
    this.url = url;
    try {
      const r = await fetch(url); if (!r.ok) throw new Error('answered ' + r.status);
      const d = await r.json(); if (!d || !Array.isArray(d.closures)) throw new Error('no list');
      this.ok = d.ok !== false; this.build(d.closures);
    } catch (e) { this.ok = false; this.err = String(e.message || e); if (!this.items.length) this.render(); }
    return this.ok;
  }

  clear() {
    for (const it of this.items) { it.group.traverse((o) => { if (o.geometry && !Object.values(this.geo).includes(o.geometry)) o.geometry.dispose(); }); this.group.remove(it.group); it.label.remove(); }
    this.items = [];
  }

  build(list) {
    this.clear();
    for (const c of list) {
      const from = Date.parse(c.from), to = Date.parse(c.to); if (!Number.isFinite(from) || !Number.isFinite(to) || !Array.isArray(c.lines)) continue;
      const lines = c.lines.map((l) => l.map(([lon, lat]) => [(lon - LON0) * KX, -(lat - LAT0) * KZ])).filter((l) => l.length >= 2 && l.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z)));
      if (!lines.length) continue;
      const state = c.state === 'closed' ? 'closed' : 'works', it = { c, state, from, to, lines, group: new THREE.Group(), on: false };
      it.group.add(this.tape(lines, this.mat.tape[state]));
      if (state === 'closed') for (const l of lines) { it.group.add(this.barrier(l, true)); it.group.add(this.barrier(l, false)); }
      // the label sits on the longest line's middle
      let best = lines[0], bl = 0; for (const l of lines) { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); if (s > bl) { bl = s; best = l; } }
      const m = best[best.length >> 1]; it.x = m[0]; it.z = m[1];
      it.label = document.createElement('div'); it.label.className = 'lbl closure ' + state; it.label.textContent = STATE_TEXT[state] + ' · ' + String(c.title || 'komunikace'); it.label.style.display = 'none';
      this.labelsEl.appendChild(it.label);
      it.group.visible = false; this.group.add(it.group); this.items.push(it);
    }
    this.t = 0; this.activity(); this.render();
  }

  // a strip along the line, a vertex every 2.5 m so that it follows the relief (the ground layers are lifted onto it in the shader)
  tape(lines, mat) {
    const P = [], U = [], I = []; const hw = mat.userData.width / 2; let s = 0;
    for (const l of lines) {
      const pts = [l[0]]; for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [bx, bz] = l[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / TAPE_STEP)); for (let k = 1; k <= n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
      const base = P.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        P.push(pts[i][0] - tz * hw, 0.03, pts[i][1] + tx * hw, pts[i][0] + tz * hw, 0.03, pts[i][1] - tx * hw); U.push(s / 4, 0, s / 4, 1);
        if (i) { const q = base + (i - 1) * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
      s += 8;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    const nrm = g.attributes.normal.array; for (let k = 0; k < nrm.length; k += 3) { nrm[k] = 0; nrm[k + 1] = 1; nrm[k + 2] = 0; }
    const m = new THREE.Mesh(g, mat); m.renderOrder = ORDER.roads + 0.8; m.frustumCulled = false; return m;
  }

  // a barrier across the street at one end of a line, a "no entry" sign beside it facing the traffic that comes up to it
  barrier(l, atStart) {
    const [p, q] = atStart ? [l[0], l[1]] : [l[l.length - 1], l[l.length - 2]];
    let tx = p[0] - q[0], tz = p[1] - q[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;      // pointing away from the closure
    const g = new THREE.Group(); g.position.set(p[0], 0, p[1]); g.rotation.y = Math.atan2(tx, tz);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.renderOrder = ORDER.world; g.add(m); return m; };
    add(this.geo.board, this.mat.board, 0, 0.95, 0); add(this.geo.leg, this.mat.leg, -1.4, 0.5, 0); add(this.geo.leg, this.mat.leg, 1.4, 0.5, 0);
    add(this.geo.pole, this.mat.leg, 2.1, 1.15, 0); add(this.geo.disc, this.mat.sign, 2.1, 2.1, 0.04);
    return g;
  }

  setEnabled(on) { this.enabled = !!on; this.group.visible = this.enabled; this.markEdges(); if (!on) for (const it of this.items) it.label.style.display = 'none'; if (this.box && this.box.root) this.box.root.style.display = on && this.items.length ? '' : 'none'; }

  // which closures hold at the page's time (a closure of the future is not shown yet)
  activity() {
    const t = this.now(); let changed = false;
    for (const it of this.items) { const on = t >= it.from && t <= it.to; if (on !== it.on) { it.on = on; it.group.visible = on; changed = true; } }
    if (changed) this.markEdges();
    return changed;
  }

  // The traffic simulation avoids the streets of the closures that are on (sim.js: e.closed). A street of the road graph counts as
  // closed when at least half of it lies within 7 m of a closed line, so that a closure of a part of a long street, or a cycle path
  // beside a road, does not shut that road. Nothing is touched while the graph is not attached or the closures are switched off.
  attachGraph(g) { this.graph = g; this.markEdges(); }
  markEdges() {
    for (const e of this.marked) e.closed = false; this.marked = [];
    const g = this.graph; if (!g || !this.enabled) { this.stats.closedEdges = 0; return; }
    const near = (x, z, l) => { let best = 1e9; for (let i = 1; i < l.length; i++) { const ax = l[i - 1][0], az = l[i - 1][1], bx = l[i][0] - ax, bz = l[i][1] - az, l2 = bx * bx + bz * bz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2)); best = Math.min(best, Math.hypot(x - ax - bx * t, z - az - bz * t)); } return best; };
    for (const it of this.items) {
      if (!it.on || it.state !== 'closed') continue;
      for (const l of it.lines) {
        const cand = new Set(); for (const [x, z] of l) for (const e of g.edgesNear(x, z, 25)) cand.add(e);
        for (const e of cand) {
          if (e.closed) continue;
          const n = Math.max(2, Math.ceil(e.L / 4)); let hit = 0;
          for (let k = 0; k <= n; k++) { const s = e.L * k / n; let i = 1; while (i < e.cum.length - 1 && e.cum[i] < s) i++; const a = e.cum[i] - e.cum[i - 1] || 1, f = (s - e.cum[i - 1]) / a, x = e.pts[2 * i - 2] + (e.pts[2 * i] - e.pts[2 * i - 2]) * f, z = e.pts[2 * i - 1] + (e.pts[2 * i + 1] - e.pts[2 * i - 1]) * f; if (near(x, z, l) < 7) hit++; }
          if (hit / (n + 1) >= 0.5) { e.closed = true; this.marked.push(e); }
        }
      }
    }
    this.stats.closedEdges = this.marked.length;
  }

  render() {
    const b = this.box; if (!b) return;
    const t = this.now(), act = this.items.filter((i) => i.on), soon = this.items.filter((i) => !i.on && i.from > t && i.from < t + UPCOMING_DAYS * 864e5);
    if (b.root) b.root.style.display = this.enabled && (this.items.length) ? '' : 'none';
    b.chip.textContent = act.length ? `Uzavírky komunikací: ${act.length}` : 'Uzavírky komunikací: žádné';
    b.chip.classList.toggle('on', act.length > 0);
    b.list.replaceChildren();
    const row = (it, upcoming) => {
      const r = document.createElement('button'); r.className = 'crow ' + it.state + (upcoming ? ' soon' : ''); r.type = 'button'; r.title = it.c.text || '';
      const a = document.createElement('b'); a.textContent = (upcoming ? 'Chystá se · ' : STATE_TEXT[it.state] + ' · ') + String(it.c.title || 'komunikace');
      const d = document.createElement('span'); d.textContent = range(it.from, it.to) + (it.c.why ? ' · ' + it.c.why : '');
      r.append(a, d); r.onclick = () => this.onFly && this.onFly(it); return r;
    };
    for (const it of act) b.list.appendChild(row(it, false));
    for (const it of soon) b.list.appendChild(row(it, true));
    if (!act.length && !soon.length) { const e = document.createElement('div'); e.className = 'cnone'; e.textContent = this.ok === false ? 'Uzavírky se nepodařilo načíst.' : 'V tuto dobu nejsou v Karviné hlášené žádné uzavírky.'; b.list.appendChild(e); }
    const src = document.createElement('div'); src.className = 'cnone'; src.textContent = 'Zdroj: NDIC (ŘSD) podle mapového portálu města Karviné'; b.list.appendChild(src);
  }

  // every frame: the labels; once a second: which closures hold
  update(camera, dt, width, height) {
    this.t -= dt;
    if (this.t <= 0) { this.t = 1; if (this.activity()) this.render(); }
    if (!this.enabled) return;
    for (const it of this.items) {
      let show = false;
      if (it.on) {
        const d = Math.hypot(camera.position.x - it.x, camera.position.z - it.z);
        if (d < LABEL_RANGE) {
          this.v.set(it.x, this.ground(it.x, it.z) + 9, it.z); this.v.project(camera);
          if (this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1) { show = true; it.label.style.transform = `translate(${(this.v.x * 0.5 + 0.5) * width}px, ${(-this.v.y * 0.5 + 0.5) * height}px) translate(-50%, -100%)`; }
        }
      }
      const disp = show ? '' : 'none'; if (it.label.style.display !== disp) it.label.style.display = disp;
    }
  }
}
