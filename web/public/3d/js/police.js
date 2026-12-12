// The police come for whoever drives (or later walks) the way nobody should: like in the GTA games, every crash into a car,
// a parked car, a police car, a wall or a person raises the heat; the heat sets the stars (1-5) and the stars the number of
// police cars on the chase. Far off they come along the streets with sirens (TrafficSim.chaseTo, re-planned every couple
// of seconds); close by they leave the road and drive at the player as loose bodies (TrafficSim.driveStep with their own
// inputs), to box the car in. The player on foot they do not drive at: they pull up some metres short and the crew gets out
// (crew.js) - unless the player has shot at a police car, then for half a minute they may run them down. Standing still
// with a police car at the door for three seconds: arrested. Out of their sight long enough, a star goes.
const STARS = [1, 3, 6, 10, 15];
// police cars on the chase for 0-5 stars
const CARS = [0, 1, 2, 4, 6, 8];
const HEAT = { car: 1.0, parked: 0.5, police: 2.5, wall: 0.35, person: 3, attack: 2, steal: 1.5, prop: 0.3, cop: 4.5, shot: 1.2 };

export class Police {
  constructor(traffic, opts = {}) {
    this.T = traffic; this.sim = traffic.sim; this.heat = 0; this.stars = 0; this.seenT = 0; this.time = 0; this.bustT = 0; this.chasers = new Set(); this.on = true;
    this.mi = this.sim.models.findIndex((m) => m.id === 'police'); this.opts = opts; this.replan = 0; this.msgT = 0; this.busted = 0;
    this.el = document.createElement('div'); this.el.id = 'wanted';
    this.el.style.cssText = 'position:fixed;top:16px;right:88px;z-index:30;font:700 28px/1 system-ui,sans-serif;letter-spacing:2px;color:#ffd34a;text-shadow:0 0 3px #000,0 1px 6px #000;pointer-events:none;display:none';
    this.toast = document.createElement('div');
    this.toast.style.cssText = 'position:fixed;top:22%;left:50%;transform:translateX(-50%);z-index:30;font:800 40px/1.1 system-ui,sans-serif;color:#fff;text-shadow:0 0 4px #000,0 2px 12px #000;pointer-events:none;opacity:0;transition:opacity .4s;text-align:center';
    document.body.append(this.el, this.toast);
  }
  // shot at by the player on foot: for a while they may drive at the player (otherwise they stop short and get out)
  shotAt() { this.rage = this.time; }
  ramming() { return this.time - (this.rage ?? -1e9) < 30; }
  say(text, sec = 3) { this.toast.textContent = text; this.toast.style.opacity = 1; this.msgT = sec; }
  clear() { this.heat = 0; this.setStars(0); }
  setStars(n) {
    if (n === this.stars) return; const up = n > this.stars; this.stars = n;
    this.el.style.display = n ? 'block' : 'none'; this.el.textContent = '★'.repeat(n) + '☆'.repeat(5 - n);
    if (!n) { for (const c of this.chasers) this.letGo(c); this.chasers.clear(); }
    else if (up && n === 1) this.say('Policie po vás jde');
  }
  hunt(c, P) { c.chase = true; c.em = true; c.siren = true; c.ai = true; c.chBest = Math.hypot(c.x - P.x, c.z - P.z); c.chT = this.time; this.sim.chaseTo(c, P.x, P.z); }
  // is (x, z) in the picture and nearer than r?
  inView(x, z, cam, camera, r) {
    const dx = x - cam.x, dz = z - cam.z, d = Math.hypot(dx, dz); if (d > r) return false; if (d < 25) return true; if (!camera) return d < r * 0.6;
    const e = camera.matrixWorld.elements, fx = -e[8], fz = -e[10], fl = Math.hypot(fx, fz) || 1;
    return (dx * fx + dz * fz) / (d * fl) > Math.cos(Math.min(1.4, (camera.fov || 60) * Math.PI / 180 * 0.5 * Math.max(1, camera.aspect || 1) + 0.25));
  }
  // a police car out of the pool set down on a street 70-180 m from the player, where the camera does not see it
  setDown(c, P, cam, camera) {
    for (let t = 0; t < 8; t++) {
      if (c.live && c.manual) this.sim.release(c);
      c.live = false; this.sim.place(c, { x: P.x, z: P.z }, 180, 60, cam); if (!c.live) continue;
      const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < 70 || this.inView(c.x, c.z, cam, camera, 300)) { c.live = false; continue; }
      c.dmg = null; return true;
    }
    return false;
  }
  letGo(c) {
    if (c.crewOut && c.crewOut.length) { c.pendingGo = true; c.siren = false; return; }       // its crew is out on foot: it waits for them (crew.js)
    c.chBest = undefined; c.chT = undefined; c.chase = false; c.ai = false; c.em = false; c.siren = false; c.aiT = 0; if (c.manual && c.live) this.sim.release(c); c.tripT = 0; }
  // P: the player { x, z, vx, vz, car (a car of the traffic or null), alive }; cam: camera position
  // camera (optional): the THREE camera, so that new police cars turn up where the player does not look
  update(dt, P, cam, camera = null) {
    this.time += dt; const sim = this.sim;
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.toast.style.opacity = 0; }
    const E = sim.shared.events; if (E && E.length) { if (this.on && P) for (const e of E) this.add(e.kind, e.k, e.x, e.z); E.length = 0; }
    if (!this.on || !P || this.mi < 0) return;
    // stars from the heat; the heat cools only when nobody sees
    let st = 0; for (let i = 0; i < 5; i++) if (this.heat >= STARS[i]) st = i + 1;
    if (st > this.stars) this.setStars(st);
    if (!this.stars) return;
    let near = 1e9; for (const c of this.chasers) if (c.live) near = Math.min(near, Math.hypot(c.x - P.x, c.z - P.z));
    if (near < 120) this.seenT = this.time;
    if (this.time - this.seenT > 9 + this.stars * 5) {
      this.seenT = this.time; const s = this.stars - 1; this.heat = s ? STARS[s - 1] + 0.01 : 0; this.setStars(s);
      if (!s) this.say('Policie vás ztratila');
      return;
    }
    // as many police cars as the stars say: the nearest free patrol cars, or new ones set down out of sight 70-180 m away
    const want = CARS[this.stars];
    for (const c of this.chasers) if (!c.live) this.chasers.delete(c);
    if (this.chasers.size > want + 1) { let far = null, fd = -1; for (const c of this.chasers) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d > fd) { fd = d; far = c; } } this.chasers.delete(far); this.letGo(far); }
    if (this.chasers.size < want && this.time > (this.addT || 0)) {
      this.addT = this.time + 0.4; let best = null, bd = 320;
      for (const c of sim.cars) { if (c.mi !== this.mi || this.chasers.has(c) || !c.live || c.manual || c.man || c.plan) continue; const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } }
      if (!best) for (const c of sim.cars) { if (c.mi !== this.mi || c.live || this.chasers.has(c)) continue; if (this.setDown(c, P, cam, camera)) best = c; break; }
      if (best) { this.hunt(best, P); this.chasers.add(best); }
    }
    // each one: along the streets while far, straight at the car when close
    this.replan -= dt; const plan = this.replan <= 0; if (plan) this.replan = 1.8;
    const inside = sim.shared.inside; let atDoor = false;
    for (const c of this.chasers) {
      const dx = P.x - c.x, dz = P.z - c.z, d = Math.hypot(dx, dz);
      if (!c.manual) {
        c.em = true; c.siren = true; c.chase = true;
        // one that makes no headway (stuck in a queue, the wrong side of the river) is set down again closer, out of sight
        if (d < (c.chBest ?? 1e9) - 12) { c.chBest = d; c.chT = this.time; }
        const stall = this.time - (c.chT ?? this.time), atEnd = c.route && c.ri >= c.route.length - 1 && c.e && c.e.L - c.s < 20;
        if ((d > 230 || (stall > 7 && d > 150)) && !this.inView(c.x, c.z, cam, camera, 320)) { if (this.setDown(c, P, cam, camera)) { this.hunt(c, P); continue; } }
        if ((d < 80 || (d < 160 && (atEnd || stall > 3))) && (!inside || !this.wallBetween(c.x, c.z, P.x, P.z, inside))) { sim.takeOver(c); c.ai = true; c.em = true; c.siren = true; c.aiT = 0; c.rev = 0; }
        else if (plan) sim.chaseTo(c, P.x, P.z);
        continue;
      }
      if (c.crewOut) { c.input.t = 0; c.input.s = 0; c.input.hb = 1; c.em = true; continue; }      // its crew out on foot (crew.js): it stands
      if (d > 130 || c.wreck) { c.chBest = d; c.chT = this.time; c.ai = true; sim.release(c); c.em = true; c.siren = true; sim.chaseTo(c, P.x, P.z); continue; }
      // steering: at where the player will be in a moment, away from walls; backing out when stuck. The player on foot
      // (unless they have shot at a police car): not at them but to a stop some metres short, passing them at the side, so
      // that the crew gets out (crew.js) to arrest them - or to shoot, if the player holds a pistol
      const soft = P.foot && !this.ramming(), vf = (c.vx || 0) * Math.sin(c.yaw) + (c.vz || 0) * Math.cos(c.yaw);
      let tx, tz;
      if (soft) { const px = -dz / (d || 1), pz = dx / (d || 1), sd = (c.x - P.x) * px + (c.z - P.z) * pz >= 0 ? 1 : -1, off = d < 25 ? 5 : 0; tx = P.x + px * sd * off; tz = P.z + pz * sd * off; }
      else { const lead = Math.min(1.1, d / 22); tx = P.x + (P.vx || 0) * lead; tz = P.z + (P.vz || 0) * lead; }
      let diff = Math.atan2(tx - c.x, tz - c.z) - c.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      let s = Math.max(-1, Math.min(1, -diff * 2.4)), t = d > 9 ? 1 : (Math.hypot(P.vx || 0, P.vz || 0) > 2.5 ? 0.9 : 0.35);
      if (soft) { const vt = Math.max(0, Math.min(15, (d - 10) * 0.75)); t = vf > vt + 0.8 ? -1 : vf < vt - 0.5 ? 1 : 0.1; }
      if (inside) for (const sd of [-1, 1]) { const a = c.yaw + sd * 0.42, px = c.x + Math.sin(a) * 7, pz = c.z + Math.cos(a) * 7; if (inside(px, pz)) s += sd * 0.9; }
      const sp = Math.hypot(c.vx || 0, c.vz || 0);
      if (c.rev > 0) { c.rev -= dt; t = -1; s = -s; }
      else { c.aiT = sp < 0.7 && t > 0.3 ? (c.aiT || 0) + dt : 0; if (c.aiT > 1.4) { c.rev = 1.3; c.aiT = 0; } }
      if (Math.abs(diff) > 2.2 && d < 14 && sp < 3 && !soft) { t = -0.8; s = -s; }
      // the player on foot close by: they pull up (crew.js then gets them out to go on on foot)
      let hb = 0; if (P.foot && d < (soft ? 18 : 16) && !(c.rev > 0)) { t = vf > 0.6 ? -1 : 0; hb = vf <= 0.6 ? 1 : 0; }
      c.input.t = t; c.input.s = Math.max(-1, Math.min(1, s)); c.input.hb = hb;
      if (d < 7.5) atDoor = true;
    }
    // arrest: the player stands still with a police car at the door
    const ps = Math.hypot(P.vx || 0, P.vz || 0);
    const grab = this.crew && this.crew.grab;                         // an officer on foot at the player's side
    this.bustT = (atDoor && ps < 1.3) || (grab && ps < 3.4) ? this.bustT + dt * (grab ? 1.7 : 1) : Math.max(0, this.bustT - dt * 2);
    if (this.bustT > 3) { this.bustT = 0; this.busted++; this.heat = 0; this.setStars(0); this.say('ZATČEN!', 4); if (this.opts.onBusted) this.opts.onBusted(); }
  }
  add(kind, k, x, z) { const h = (HEAT[kind] || 0.5) * (kind === 'wall' || kind === 'parked' ? 1 : Math.min(2, 0.6 + k / 10)); this.heat += h; this.seenT = this.time; }
  wallBetween(x0, z0, x1, z1, inside) { const n = 8; for (let i = 1; i < n; i++) { const t = i / n; if (inside(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return true; } return false; }
}
