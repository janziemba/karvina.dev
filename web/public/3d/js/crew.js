// Crews on foot (people of the crowd simulation steered from here, CrowdSim calls p.ext each frame):
//  - the city police walk the streets now and then, two together, at a patrol's pace (a pair every few minutes in the day);
//  - in the game the police get out of their cars when the player is on foot near them and run after the player, and get
//    back in when the player drives off; patrols that see a wanted player join in. An unarmed player on foot they only try
//    to catch (an officer at the player's side makes an arrest); one with a pistol in hand (or who has just fired) they
//    shoot at, and a player in a car from three stars on - the more stars the quicker and the surer; a hit costs the
//    player health (gta.js), a car takes damage;
//  - fires: a car or the airplane gone up in flames, or now and then a fire in a building somewhere in town. A fire engine
//    comes with its siren, the firefighters get out, put the fire out with their hoses (the water flies in an arc into the
//    flames, steam rises, the flames die down), go back and drive off.
//  - the rescue service: to every fire and to a hard crash of a car an ambulance comes with its siren, stops by the scene, two
//    paramedics (red, with reflective bands) get out, walk to the place, stay a while, go back and the ambulance drives off.
const R = Math.random, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Crew {
  // X: { peds, traffic, police, fx, sirens, heightAt, game: () => Game|null }
  constructor(X) {
    this.X = X; this.S = X.peds.sim; this.T = X.traffic.sim; this.police = X.police; this.fx = X.fx; this.time = 0;
    this.fires = []; this.P = null; this.grab = false; this.patrolT = 0; this.nextPatrol = 60 + R() * 120; this.bfT = 240 + R() * 360;
    this.step = (p, dt) => this.stepOne(p, dt);
    this.fmi = this.T.models.findIndex((m) => m.id === 'firetruck');
    this.ami = this.T.models.findIndex((m) => m.id === 'ambulance'); this.crashes = [];
  }
  // ---- people of the crews
  take(ids, x, z, yaw) {
    const S = this.S;
    for (const p of S.people) {
      if (p.live || !p.crew || !ids.includes(p.t.id)) continue;
      S.free(p); p.res = true; p.x = p.tx = x; p.z = p.tz = z; p.y = 0; p.yaw = yaw; p.route = null; p.buddy = null; p.walkTo = null; p.hold = false;
      p.ko = null; p.lie = 0; p.mode = 1; p.amp = 0; p.wait = 0; p.dox = p.doz = 0; p.live = true; p.keep = true; p.ext = this.step; p.cs = {};
      S.dress(p, S.lastC || { temp: 14 }); return p;
    }
    return null;
  }
  drop(p) { this.offCar(p); p.ext = null; p.cs = null; this.S.free(p); p.res = true; }
  // an officer no longer out of that car (in again, or gone): the car may go on with the chase when all are back
  offCar(p) {
    const c = p.cs && p.cs.car; if (!c || !c.crewOut) return; c.crewOut = c.crewOut.filter((q) => q !== p);
    if (!c.crewOut.length) { c.crewOut = null; c.outT = this.time + 2.5; if (c.pendingGo) { c.pendingGo = false; this.police.letGo(c); } }
  }
  go(p, tx, tz, sp, dt, stop = 0.3) {
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz); if (d <= stop) { p.mode = 1; p.amp = 0; return d; }
    let a = Math.atan2(dx, dz); const inside = this.S.shared.inside;
    if (inside) for (let t = 0; t < 7 && inside(p.x + Math.sin(a) * 1.3, p.z + Math.cos(a) * 1.3); t++) a += (t % 2 ? -1 : 1) * 0.5 * (t + 1);
    const mv = Math.min(d, sp * dt); p.x += Math.sin(a) * mv; p.z += Math.cos(a) * mv; this.face(p, a, dt, 9);
    const run = sp > 2.2; p.mode = run ? 2 : 0; p.amp = run ? 1 : Math.min(1.15, sp / 1.3); p.ph += mv * (run ? 3.1 : 4.5) / (p.scale || 1); p.y = 0;
    return d;
  }
  face(p, a, dt, k = 8) { let dy = a - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); p.yaw += dy * (1 - Math.exp(-dt * k)); }
  door(c, side) { const M = this.T.models[c.mi], hw = (M.wid || 1.8) / 2 + 0.55, fw = (M.glen || c.len) * (c.cls === 'truck' ? 0.32 : 0.12); return { x: c.x - Math.cos(c.yaw) * hw * side + Math.sin(c.yaw) * fw, z: c.z + Math.sin(c.yaw) * hw * side + Math.cos(c.yaw) * fw }; }
  wall(x0, z0, x1, z1) { const inside = this.S.shared.inside; if (!inside) return false; const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3)); for (let i = 1; i < n; i++) { const t = i / n; if (inside(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return true; } return false; }
  inView(x, z, r = 260) { const P = this.police, c = this.cam; return c ? P.inView(x, z, c, this.camera, r) : false; }
  // ---- each frame
  // P: the player as the police see it ({ x, z, vx, vz, foot, car } or null); cam: camera position; camera: the camera
  update(dt, P, cam, camera, ctx) {
    this.time += dt; this.cam = cam; this.camera = camera; this.P = P; const G = this.X.game(), pol = this.police;
    // an officer at the side of the player on foot (police.js counts it towards an arrest)
    this.grab = false; if (P && P.foot) for (const p of this.S.people) if (p.live && p.crew === 'cop' && p.ext && p.cs && p.cs.st === 'chase' && !p.ko && Math.hypot(p.x - P.x, p.z - P.z) < 1.5) { this.grab = true; break; }
    // the police out of their cars: when the player is on foot near a stopped police car of the chase
    if (G && P && P.foot && pol.stars > 0) {
      let out = 0; for (const p of this.S.people) if (p.live && p.crew === 'cop' && p.ext) out++;
      for (const c of pol.chasers) {
        if (!c.live || !c.manual || c.wreck || c.burnt || c.crewOut || this.time < (c.outT || 0) || out > 6) continue;
        const d = Math.hypot(c.x - P.x, c.z - P.z), sp = Math.hypot(c.vx || 0, c.vz || 0);
        if (d < 32 && sp < 3.5) { const men = []; for (const sd of [1, -1]) { const at = this.door(c, sd), p = this.take(sd > 0 ? ['cop'] : ['cop', 'cop2'], at.x, at.z, c.yaw - sd * Math.PI / 2); if (p) { p.cs = { st: 'chase', car: c, side: sd, aimT: 0, next: 0.6 + R() }; men.push(p); out++; } } if (men.length) c.crewOut = men; }
      }
    }
    // patrols, fires
    this.patrols(dt, P, cam, ctx);
    this.fireStep(dt, cam, ctx);
  }
  // ---- the city police on foot
  patrols(dt, P, cam, ctx) {
    const S = this.S, G = this.X.game();
    // a patrol that sees a wanted player joins the chase
    if (G && P && this.police.stars > 0) for (const p of S.people) {
      if (!p.live || p.crew !== 'cop' || p.ext || p.ko) continue; const d = Math.hypot(p.x - P.x, p.z - P.z);
      if (d < 55 && !this.wall(p.x, p.z, P.x, P.z)) { p.buddy = null; p.route = null; p.ext = this.step; p.keep = true; p.res = true; p.cs = { st: 'chase', patrol: true, aimT: 0, next: 1 + R() }; }
    }
    this.patrolT -= dt; if (this.patrolT > 0) return; this.patrolT = 3;
    let live = 0; for (const p of S.people) if (p.live && p.crew === 'cop' && p.cs && p.cs.patrol) live++;
    if (live || this.time < this.nextPatrol) return;
    const H = ctx.hours ?? 12; if (H < 6.5 || H > 22 || (ctx.rain || 0) > 0.6) { this.nextPatrol = this.time + 60; return; }
    // somewhere about, not under the camera: a route like anyone's, at a patrol's pace, the second officer at the first one's side
    const g = S.g, f = ctx.focus || cam;
    for (let k = 0; k < 6; k++) {
      const Rp = clamp(cam.y * 2.2 + 150, 170, 520), a = S.walk.randomNode(f.x, f.z, 50, Rp * 0.85); if (a < 0) continue; const x = g.nx[a], z = g.nz[a];      // (within the crowd's reach, or it is let go at once)
      if (Math.hypot(x - cam.x, z - cam.z) < 50 || (S.att && S.att(x, z) < 0.4 && R() < 0.6)) continue;
      const L = this.take(['cop'], x, z, 0); if (!L) return; L.ext = null;
      if (!S.newRoute(L, a)) { this.drop(L); continue; }
      const r = L.route; L.s = 0; L.side = R() < 0.5 ? 1 : -1; S.setOff(L, true); L.speed = 1.05 + R() * 0.1; L.mode = 0; L.wait = 0; L.lastCross = -1; L.phone = 0;
      g.sample(r[0].e, L.s, r[0].dir, S.o); L.x = S.o.x - S.o.tz * L.off; L.z = S.o.z + S.o.tx * L.off; L.y = S.o.y || 0; L.yaw = Math.atan2(S.o.tx, S.o.tz); L.cs = { patrol: true };
      const B = this.take(['cop', 'cop2'], L.x, L.z, L.yaw);
      if (B) { B.ext = null; B.buddy = L; B.slot = 0; B.bside = L.gside = R() < 0.5 ? 1 : -1; B.cs = { patrol: true }; B.mode = 0; }
      this.nextPatrol = this.time + 180 + R() * 240; return;
    }
    this.nextPatrol = this.time + 30;
  }
  // ---- one officer or firefighter
  stepOne(p, dt) {
    const s = p.cs || (p.cs = {}); s.t = (s.t || 0) + dt;
    if (p.crew === 'fire') return this.stepFire(p, s, dt);
    if (p.crew === 'medic') return this.stepMedic(p, s, dt);
    const P = this.P, G = this.X.game(), pol = this.police, stars = G ? pol.stars : 0;
    if (s.st === 'board') {                                            // back to the car, and in
      const c = s.car; if (!c || !c.live || c.wreck || c.burnt) { this.offCar(p); s.car = null; s.st = stars ? 'chase' : 'leave'; return; }
      const at = this.door(c, s.side || 1), d = this.go(p, at.x, at.z, stars ? 4.3 : 1.9, dt, 0.4);
      if (d < 0.9) this.drop(p);
      return;
    }
    if (s.st === 'leave' || !P || !stars) {                            // nothing more to do: off, out of sight
      if (s.car && s.car.live && !s.car.wreck) { s.st = 'board'; return; }
      s.st = 'leave'; if (s.lx === undefined) { const a = R() * TAU; s.lx = p.x + Math.sin(a) * 60; s.lz = p.z + Math.cos(a) * 60; }
      this.go(p, s.lx, s.lz, 1.3, dt, 1); if (s.t > 8 && !this.inView(p.x, p.z, 200)) this.drop(p); return;
    }
    const dx = P.x - p.x, dz = P.z - p.z, d = Math.hypot(dx, dz);
    // the player has driven off: back into the car (if it is near), otherwise after the car on foot as far as it makes sense
    if (!P.foot && s.car && s.car.live && !s.car.wreck && Math.hypot(s.car.x - p.x, s.car.z - p.z) < 90) { s.st = 'board'; return; }
    if (d > 150 && !this.inView(p.x, p.z, 200)) { this.drop(p); return; }
    // they shoot (standing, with a clear line to the player, from a few metres to some 35 m): at a player on foot who holds
    // a pistol (or has just fired), at one in a car from three stars on. An unarmed player on foot they run after to arrest
    const see = d < 38 && !this.wall(p.x, p.z, P.x, P.z);
    if ((P.foot ? P.gun : stars >= 3) && see && d > (P.foot ? 3.5 : 2.5) && (s.run || 0) <= 0) {
      this.face(p, Math.atan2(dx, dz), dt, 10); p.mode = 12; p.amp = 0; p.y = 0;
      s.aimT = (s.aimT || 0) + dt;
      if (s.aimT > (s.next || 1)) { this.shoot(p, P, d, stars); s.aimT = 0; s.next = (stars >= 5 ? 0.9 : stars >= 4 ? 1.2 : 1.6) + R() * 0.8; s.shots = (s.shots || 0) + 1; }
      if (P.foot && d > 14 && s.shots > 1 && R() < dt * 0.4) { s.run = 1.2 + R(); s.shots = 0; }      // now and then closer again
      return;
    }
    s.run = (s.run || 0) - dt; s.aimT = 0;
    // after the player: running, a step behind where the player will be
    const lead = Math.min(0.8, d / 10), tx = P.x + (P.vx || 0) * lead, tz = P.z + (P.vz || 0) * lead;
    this.go(p, tx, tz, P.foot ? (d < 6 ? 4.1 : 4.6) : 5, dt, P.foot ? 0.9 : 3);
  }
  shoot(p, P, d, stars) {
    const G = this.X.game(), sc = p.scale || 1, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), gx = p.x + fx * 0.62 * sc + Math.cos(p.yaw) * 0.18 * sc, gz = p.z + fz * 0.62 * sc - Math.sin(p.yaw) * 0.18 * sc, gy = 1.42 * sc;
    this.fx.add(1, gx, gy, gz, fx * 2, 0.2, fz * 2, 0.16, 0.07, 1.6, 0); this.fx.add(2, gx, gy, gz, fx * 6, 0.5, fz * 6, 0.03, 0.08, 1, 0, 1.5);
    if (this.X.sirens && this.cam) this.X.sirens.shot(Math.hypot(gx - this.cam.x, gz - this.cam.z));
    const sp = Math.hypot(P.vx || 0, P.vz || 0); let ph = 0.3 - d * 0.007; if (sp > 3) ph *= 0.62; if (sp > 9) ph *= 0.6; if (!P.foot) ph *= 0.85; if (stars >= 5) ph *= 1.35; else if (stars >= 4) ph *= 1.15;
    if (G && R() < ph) G.hit(P.foot ? 5 + R() * 6 : 2 + R() * 3, p.x, p.z);
    else {                                                                 // a miss: dust where the bullet struck
      const a = R() * TAU, r = 0.6 + R() * 1.6; this.fx.add(3, P.x + Math.cos(a) * r, 0.05, P.z + Math.sin(a) * r, 0, 0.8, 0, 0.18, 0.5, 2.2, 1.5); this.fx.add(2, P.x + Math.cos(a) * r, 0.1, P.z + Math.sin(a) * r, 0, 2, 0, 0.02, 0.15, 1, 0, 1);
    }
  }
  // ---- fires and the fire brigade
  // a fire at (x, z), flames from y m above the ground; scale: how big; hp: how much water it takes (1 ≈ 3 hoses for half a minute)
  fire(x, z, y = 0.5, scale = 1, kind = 'car', hp = 1) {
    const f = { x, z, y, scale, kind, hp, hp0: hp, t: 0, out: 0, st: 'burn', truck: null, men: [], tryT: 3 + R() * 4, nx: 0, nz: 0, amb: null, ambT: 14 + R() * 14, ambDone: false, medics: [] };
    f.em = this.fx.smoker(() => (f.st === 'gone' ? null : { x: f.x, y: f.y, z: f.z }), 1, 1); f.em.scale = scale; this.fires.push(f); return f;
  }
  fireStep(dt, cam, ctx) {
    // now and then a fire in a building in town (not too near the start, one at a time)
    this.bfT -= dt;
    if (this.bfT <= 0) { this.bfT = 420 + R() * 540; if (this.time > 120 && !this.fires.some((f) => f.kind === 'building' && f.st !== 'gone') && ctx.city !== false) this.buildingFire(ctx.focus || cam, cam); }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t += dt;
      if (f.t > (f.kind === 'building' ? 480 : 300)) f.hp -= dt * 0.01;          // burns out by itself after a while
      const e = f.em; e.fire = clamp(f.hp / Math.max(0.3, f.hp0) * 1.15, 0, 1); e.smoke = f.hp > 0 ? 1 : Math.max(0, 1 - f.out / 18);
      if (f.hp <= 0) { f.out += dt; if (f.out > 22 && !f.men.length && (!f.truck || f.st === 'gone')) f.st = 'gone'; }
      if (f.st === 'gone' && !f.men.length && !f.truck && !f.amb && !f.medics.length) { this.fires.splice(i, 1); continue; }
      this.truckStep(f, dt, cam);
      this.ambStep(f, dt, cam, f.kind === 'building' ? 8 : 6);
    }
    for (let i = this.crashes.length - 1; i >= 0; i--) {                                        // hard crashes: the ambulance alone
      const a = this.crashes[i]; a.t += dt; this.ambStep(a, dt, cam, 2.8);
      if (a.ambDone && !a.amb && !a.medics.length) this.crashes.splice(i, 1);
    }
  }
  buildingFire(focus, cam) {
    const S = this.S, g = S.g, hAt = this.X.heightAt;
    for (let k = 0; k < 24; k++) {
      const a = S.walk.randomNode(focus.x, focus.z, 110, 420); if (a < 0) continue; const x0 = g.nx[a], z0 = g.nz[a];
      for (let q = 0; q < 8; q++) {
        const ang = (q + R()) / 8 * TAU, ux = Math.sin(ang), uz = Math.cos(ang); let px = x0, pz = z0, h = 0;
        for (let r = 2; r < 26; r += 0.8) { const x = x0 + ux * r, z = z0 + uz * r, hh = hAt(x, z); if (hh > 0) { h = hh; break; } px = x; pz = z; }
        if (h < 5.5 || h > 60) continue;
        if (!this.T.router.nodesNear(px, pz, 45).some((n) => this.T.g.out[n].length)) continue;          // a street for the fire engine close by
        const floors = Math.max(1, Math.floor(h / 3) - 1), y = Math.min(h - 1.2, 1.6 + Math.floor(R() * floors) * 3);
        const f = this.fire(px - ux * 0.1, pz - uz * 0.1, y, 0.9 + R() * 0.6, 'building', 1.25 + R() * 0.4); f.nx = -ux; f.nz = -uz; f.top = h; return f;
      }
    }
    return null;
  }
  truckStep(f, dt, cam) {
    const sim = this.T; let c = f.truck;
    if (f.st === 'burn' && !c && f.hp > 0) { f.tryT -= dt; if (f.tryT <= 0) { f.tryT = 8; c = this.dispatch(f, cam); } if (!c) return; }
    if (!c) return;
    if (!c.live) { f.truck = null; c.job = null; for (const p of f.men) this.drop(p); f.men = []; return; }
    const d = Math.hypot(c.x - f.x, c.z - f.z);
    if (!c.manual) {                                                   // on the way, with the siren
      c.em = true; c.siren = true; c.chase = true; f.rT = (f.rT || 0) - dt;
      if (d < (f.best ?? 1e9) - 10) { f.best = d; f.prog = this.time; }
      if (this.time - (f.prog ?? this.time) > 18 && d > 140 && !this.inView(c.x, c.z, 320)) { this.setDown(c, f, cam); f.best = 1e9; f.prog = this.time; }
      const atEnd = c.route && c.ri >= c.route.length - 1 && c.e && c.e.L - c.s < 25;
      if (f.hp <= 0 && !f.men.length) { this.done(f); return; }
      // (stopped where it comes nearest to the fire: as soon as it starts to draw away again, near enough)
      const passing = f.lastD !== undefined && c.v > 1 && d > f.lastD + 0.4 && f.lastD < 70; if (c.v > 1 || f.lastD === undefined) f.lastD = d;
      if (d < 26 || passing || (atEnd && d < 160)) {                    // there: stop by the kerb, beacons on, everybody out
        sim.takeOver(c); c.input.t = 0; c.input.s = 0; c.input.hb = 1; c.em = true; c.siren = false; c.chase = true; c.followed = true;
        const fa = Math.atan2(f.x - c.x, f.z - c.z), R0 = 5.5 + f.scale * 2.5 + (f.kind === 'building' ? 1.5 : 0);
        for (let k = 0; k < 3; k++) {
          const sd = k % 2 ? -1 : 1, at = this.door(c, sd), p = this.take(['fireman'], at.x, at.z, c.yaw - sd * Math.PI / 2); if (!p) break;
          // a place to stand: towards the truck from the fire, spread a little, out of the building
          let tx = 0, tz = 0; for (let t = 0; t < 8; t++) { const a = fa + Math.PI + (k - 1) * 0.42 + (t % 2 ? 1 : -1) * t * 0.25, r = R0 - t * 0.3; tx = f.x + Math.sin(a) * r; tz = f.z + Math.cos(a) * r; if (!this.S.shared.inside || !this.S.shared.inside(tx, tz)) break; }
          p.cs = { st: 'go', fire: f, tx, tz, side: sd, acc: 0, delay: k * 0.7 }; f.men.push(p);
        }
        return;
      }
      if (f.rT <= 0) { f.rT = 2; sim.chaseTo(c, f.x, f.z); }
      return;
    }
    // at the fire: beacons on; when the crew is back on board, off again
    c.em = true; c.siren = false; c.input.t = 0; c.input.hb = 1;
    if (f.hp <= 0 && !f.men.length && f.out > 4) this.done(f);
  }
  dispatch(f, cam) {
    const sim = this.T; if (this.fmi < 0) return null;
    let c = null, bd = 1e9;
    for (const q of sim.cars) { if (q.mi !== this.fmi || q.job || q.manual || q.reserve) continue; const d = q.live ? Math.hypot(q.x - f.x, q.z - f.z) : 5e8; if (d < bd) { bd = d; c = q; } }
    if (!c) return null;
    if (!c.live || bd > 300) { if (!this.setDown(c, f, cam)) return null; }
    c.job = f; c.em = true; c.siren = true; c.chase = true; c.ai = true; f.truck = c; f.best = 1e9; f.prog = this.time; f.rT = 0; sim.chaseTo(c, f.x, f.z); return c;
  }
  setDown(c, f, cam) {
    const sim = this.T;
    for (let t = 0; t < 10; t++) {
      if (c.live && c.manual) sim.release(c);
      c.live = false; c.anywhere = true; sim.place(c, { x: f.x, z: f.z }, 270, 60, cam); c.anywhere = false; if (!c.live) continue;
      const d = Math.hypot(c.x - f.x, c.z - f.z); if (d < 130 || this.inView(c.x, c.z, 300)) { c.live = false; continue; }
      c.dmg = null; return true;
    }
    return false;
  }
  done(f) {
    const c = f.truck; f.truck = null; if (f.hp <= 0) f.st = f.out > 22 ? 'gone' : f.st;
    if (c) { c.job = null; c.chase = false; c.ai = false; c.em = false; c.siren = false; c.followed = false; if (c.manual && c.live) this.T.release(c); c.tripT = 0; }
  }
  // ---- the rescue service: an ambulance to a fire or a hard crash (inc: a fire f of fire(), or a crash from accident())
  accident(x, z) { if (this.crashes.some((a) => Math.hypot(a.x - x, a.z - z) < 30)) return null; const a = { x, z, t: 0, amb: null, ambT: 7 + R() * 7, ambDone: false, medics: [], kind: 'crash' }; this.crashes.push(a); return a; }
  ambStep(inc, dt, cam, r) {
    const sim = this.T; let c = inc.amb, A = inc.A;
    if (!c) {
      if (inc.ambDone || this.ami < 0) return;
      inc.ambT -= dt; if (inc.ambT > 0) return; inc.ambT = 8;
      c = this.dispatchAmb(inc, cam); if (!c) return; A = inc.A;
    }
    if (!c.live) { inc.amb = null; c.job = null; for (const p of inc.medics) this.drop(p); inc.medics = []; inc.ambDone = true; return; }
    const d = Math.hypot(c.x - inc.x, c.z - inc.z);
    A.age += dt;
    // a safety net: nobody stays for ever (5 min on the way, 2.5 min at the scene): the paramedics are let go and the ambulance drives off
    if ((c.manual ? this.time - A.arr > 150 : A.age > 300)) { for (const p of inc.medics) this.drop(p); inc.medics = []; this.ambLeave(inc); return; }
    if (!c.manual) {                                                   // on the way, with the siren
      c.em = true; c.siren = true; c.chase = true; A.rT -= dt;
      if (d < A.best - 10) { A.best = d; A.prog = this.time; }
      if (this.time - A.prog > 18 && d > 140 && !this.inView(c.x, c.z, 320)) { this.setDown(c, inc, cam); A.best = 1e9; A.prog = this.time; }
      const atEnd = c.route && c.ri >= c.route.length - 1 && c.e && c.e.L - c.s < 25;
      const passing = A.lastD !== undefined && c.v > 1 && d > A.lastD + 0.4 && A.lastD < 70; if (c.v > 1 || A.lastD === undefined) A.lastD = d;
      if (d < 24 || passing || (atEnd && d < 160)) {                   // there: stop by the kerb, beacons on, the paramedics out
        sim.takeOver(c); c.input.t = 0; c.input.s = 0; c.input.hb = 1; c.em = true; c.siren = false; c.chase = true; c.followed = true; A.arr = this.time;
        const fa = Math.atan2(inc.x - c.x, inc.z - c.z); let out = 0;
        for (let k = 0; k < 2; k++) {
          const sd = k % 2 ? -1 : 1, at = this.door(c, sd), p = this.take(k ? ['medic2', 'medic'] : ['medic', 'medic2'], at.x, at.z, c.yaw - sd * Math.PI / 2); if (!p) break;
          let tx = 0, tz = 0; for (let t = 0; t < 8; t++) { const a = fa + Math.PI + (k ? 0.5 : -0.5) + (t % 2 ? 1 : -1) * t * 0.25, rr = r - t * 0.3; tx = inc.x + Math.sin(a) * rr; tz = inc.z + Math.cos(a) * rr; if (!this.S.shared.inside || !this.S.shared.inside(tx, tz)) break; }
          p.cs = { st: 'go', inc, tx, tz, side: sd, delay: k * 0.9, wait: 20 + R() * 25 }; inc.medics.push(p); out++;
        }
        if (!out) this.ambLeave(inc);
        return;
      }
      if (A.rT <= 0) { A.rT = 2; sim.chaseTo(c, inc.x, inc.z); }
      return;
    }
    c.em = true; c.siren = false; c.input.t = 0; c.input.hb = 1;      // at the scene: beacons on; when the paramedics are back on board, off it goes
    if (!inc.medics.length && this.time - A.arr > 6) this.ambLeave(inc);
  }
  ambLeave(inc) {
    const c = inc.amb; inc.amb = null; inc.ambDone = true; if (!c) return;
    c.job = null; c.chase = false; c.ai = false; c.em = false; c.siren = false; c.followed = false; if (c.manual && c.live) this.T.release(c); c.tripT = 0;
  }
  dispatchAmb(inc, cam) {
    const sim = this.T; if (this.ami < 0) return null;
    let c = null, bd = 1e9;
    for (const q of sim.cars) { if (q.mi !== this.ami || q.job || q.manual || q.reserve) continue; const d = q.live ? Math.hypot(q.x - inc.x, q.z - inc.z) : 5e8; if (d < bd) { bd = d; c = q; } }
    if (!c) return null;
    if (!c.live || bd > 300) { if (!this.setDown(c, inc, cam)) return null; }
    c.job = inc; c.em = true; c.siren = true; c.chase = true; c.ai = true; inc.amb = c; inc.A = { rT: 0, best: 1e9, prog: this.time, lastD: undefined, arr: this.time, age: 0 }; sim.chaseTo(c, inc.x, inc.z); return c;
  }
  stepMedic(p, s, dt) {
    const inc = s.inc; if (!inc) { this.drop(p); return; }
    const c = inc.amb;
    if (s.st === 'go') {
      if (s.delay > 0) { s.delay -= dt; p.mode = 1; p.amp = 0; return; }
      const d = this.go(p, s.tx, s.tz, 2.6, dt, 0.4); if (d < 0.6) { s.st = 'tend'; s.tt = 0; } return;
    }
    if (s.st === 'tend') {                                             // stands by the scene, turned to it
      this.face(p, Math.atan2(inc.x - p.x, inc.z - p.z), dt, 5); p.mode = 1; p.amp = 0; p.y = 0; s.tt += dt;
      if (s.tt > s.wait) s.st = 'back'; return;
    }
    if (!c || !c.live) { s.st = 'leave'; if (s.t > 10 && !this.inView(p.x, p.z, 200)) { inc.medics = inc.medics.filter((q) => q !== p); this.drop(p); } else this.go(p, p.x + 30, p.z, 1.3, dt); return; }
    const at = this.door(c, s.side || 1), d = this.go(p, at.x, at.z, 2.2, dt, 0.4);
    if (d < 0.9) { inc.medics = inc.medics.filter((q) => q !== p); this.drop(p); }
  }
  stepFire(p, s, dt) {
    const f = s.fire; if (!f) { this.drop(p); return; }
    const c = f.truck;
    if (s.st === 'go') {
      if (s.delay > 0) { s.delay -= dt; p.mode = 1; p.amp = 0; return; }
      const d = this.go(p, s.tx, s.tz, 3.3, dt, 0.35); if (d < 0.5) s.st = f.hp > 0 ? 'spray' : 'back'; return;
    }
    if (s.st === 'spray') {
      const ty = f.y + 0.4, dx = f.x - p.x, dz = f.z - p.z, dh = Math.hypot(dx, dz);
      this.face(p, Math.atan2(dx, dz), dt, 6); p.mode = 13; p.amp = 0; p.y = 0;
      // the jet: drops thrown from the branch pipe on a curve that comes down in the flames; a little steam where it lands
      const sc = p.scale || 1, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), nx = p.x + fx * 0.85 * sc + Math.cos(p.yaw) * 0.12, nz = p.z + fz * 0.85 * sc - Math.sin(p.yaw) * 0.12, ny = 1.18 * sc;
      s.acc += dt * 46;
      while (s.acc > 1) {
        s.acc -= 1; const jx = (R() - 0.5) * f.scale * 1.2, jz = (R() - 0.5) * f.scale * 1.2, ex = f.x + jx - nx, ez = f.z + jz - nz, eh = Math.hypot(ex, ez), T = Math.max(0.35, eh / 13), vy = (ty - ny + 0.5 * 9.81 * T * T) / T;
        this.fx.add(5, nx, ny, nz, ex / T + (R() - 0.5) * 0.4, vy + (R() - 0.5) * 0.4, ez / T + (R() - 0.5) * 0.4, 0.09 + R() * 0.07, T, 3.6, 0);
      }
      if (f.hp > 0) { f.hp -= dt * 0.012 * (2.2 / (1.2 + f.scale)); if (R() < dt * 5) this.fx.add(0, f.x + (R() - 0.5) * f.scale, f.y + 0.4, f.z + (R() - 0.5) * f.scale, 0.2, 1.6 + R(), 0, 0.5 + R() * 0.4, 2.6, 3.5, 0.5); }
      if (f.hp <= 0 && f.out > 5 + (p.i % 3)) s.st = 'back';
      if (dh > 26) s.st = 'go';
      return;
    }
    // back to the truck, and in
    if (!c || !c.live) { s.st = 'leave'; if (s.t > 10 && !this.inView(p.x, p.z, 200)) { f.men = f.men.filter((q) => q !== p); this.drop(p); } else this.go(p, p.x + 30, p.z, 1.3, dt); return; }
    const at = this.door(c, s.side || 1), d = this.go(p, at.x, at.z, 1.9, dt, 0.4);
    if (d < 0.9) { f.men = f.men.filter((q) => q !== p); this.drop(p); }
  }
}
