// The game (view 'Hra'): one player in the town, as in the GTA games. Start on foot, in a car or in the airplane at a chosen
// place; get into any car (a driver is thrown out, a parked car is just taken), get out, land the plane and walk away;
// run, jump, swim, sit (on a bench or the ground), lie down; box (punches, kicks - some people hit back) and shoot a
// pistol; knock people over with a fist, a kick, a shot or a car. Crimes raise the
// heat and the police come (police.js), from three stars on shooting (crew.js): a hit costs health, at none left the
// player comes to in the hospital. Nobody is hurt for real: people fall, lie a while, get up and run off.
import * as THREE from 'three';
import { terrainU } from './terrain.js';
import { nitroTxt } from './nitro.js';
import { punch, kick, aim } from './moves.js';
import { PICK } from './sim.js';

const KEYS_FOOT = 'WASD chůze · Shift běh · mezerník skok · F nastoupit (i do autobusu) · G úder · V kop · Q pistole · C sednout · X lehnout · Esc menu';
const KEYS_GUN = 'WASD chůze · míříte kurzorem myši (tažením otáčíte pohled) · klik nebo G výstřel · R přebít · V kop · Q schovat pistoli · F nastoupit · Esc menu';
const MAG = 12, R = Math.random;
// a move's reach: 0 .. 1 by its peak (hit), held a moment, back to 0 at its end
const env = (t, hit, hold, end) => t < hit ? (1 - Math.cos(Math.PI * t / hit)) / 2 : t < hold ? 1 : t < end ? (1 + Math.cos(Math.PI * (t - hold) / (end - hold))) / 2 : 0;
export const HOSPITAL = { x: 652, z: 742 };          // Moravskoslezská nemocnice Karviná-Ráj: where the player comes to
export const STATION = { x: -687, z: -1505 };       // Policie ČR, obvodní oddělení Karviná 1 (U Svobodáren 1298/5): where an arrest ends
const KEYS_CAR = 'W plyn · S brzda/couvání · A D volant · mezerník ruční brzda · F vystoupit · Esc menu';
const KEYS_TUNED = 'W plyn · S brzda/couvání · A D volant · mezerník ruční brzda · Shift NITRO · F vystoupit · Esc menu';
const KEYS_PLANE = 'W nahoru · S dolů · A D náklon · E Q plyn · mezerník brzdy · F vystoupit (na zemi) nebo seskok padákem (ve vzduchu) · Esc menu';
const tmp = new THREE.Vector3();
const C_shake = (X, k) => { X.controls.shake = Math.max(X.controls.shake || 0, k); };

export class Game {
  // X: { controls, traffic, peds, plane, police, fx, sirens, camera, heightAt, waterAt, benches, places, followPos, onQuit }
  constructor(X) {
    this.X = X; this.state = 'off'; this.car = null; this.t = 0; this.hp = 100; this.hitT = -1e9; this.downT = 0; this.jy = 0; this.jv = 0; this.sit = 0; this.lie = 0; this.ko = 0; this.atk = null; this.gun = false; this.mag = MAG; this.reloadT = 0; this.combo = 0; this.lastAtk = -9; this.shotT = -9; this.fighters = new Set(); this.shotCars = new Set(); this.fightStep = (p, dt) => this.fight(p, dt); this.burnT = 0; this.left = new Set();
    this.menu = document.createElement('div');
    this.menu.className = 'glass'; this.menu.hidden = true;
    this.menu.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:40;padding:18px 22px;border-radius:16px;width:min(560px,94vw);max-height:94vh;overflow:auto;font:15px/1.4 system-ui,sans-serif;color:var(--ink,#eee)';
    // the models the player can start in: those the catalogue has (the imported cars, or the drawn ones without them)
    const cat = X.traffic ? X.traffic.models : [], has = (id) => cat.some((m) => m.id === id), imp = has('p_hatchback');
    this.picks = PICK.filter(([id]) => has(id) && (imp ? !['hatch', 'estate', 'suv', 'liftback'].includes(id) : true));
    const carOpt = `<option value="">Nejbližší auto na ulici</option>` + this.picks.map(([id, n]) => `<option value="${id}">${n}</option>`).join('');
    const opt = (X.places || []).map((p, i) => `<option value="${i}">${p.n}</option>`).join('');
    this.menu.innerHTML = `<div style="font-weight:800;font-size:22px;margin-bottom:10px">Hra · Karviná</div>
      <div style="margin:6px 0 4px">Začít</div>
      <div class="chips" id="gStart"><button class="chip" data-s="foot" aria-pressed="true">Pěšky</button><button class="chip" data-s="car" aria-pressed="false">V autě</button><button class="chip" data-s="plane" aria-pressed="false">V letadle</button></div>
      <div id="gCarRow" hidden><div style="margin:12px 0 4px">Auto</div><select id="gCar" style="width:100%;padding:6px;border-radius:8px;font:inherit">${carOpt}</select></div>
      <div style="margin:12px 0 4px">Kde <span style="opacity:.7;font-size:12.5px">· klepněte do mapy, tažením ji posunete, kolečkem nebo + − přiblížíte</span></div>
      <div id="gMap" style="position:relative;height:min(300px,42vh);border-radius:10px;overflow:hidden;touch-action:none;cursor:crosshair;background:#dfe3dc;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)">
        <div id="gMapIn" style="position:absolute;left:0;top:0;transform-origin:0 0"></div>
        <div id="gMe" title="Kde jste teď" style="position:absolute;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:#2f7bf6;box-shadow:0 0 0 2px #fff,0 1px 4px rgba(0,0,0,.5);pointer-events:none"></div>
        <div id="gPin" style="position:absolute;width:22px;height:30px;margin:-30px 0 0 -11px;pointer-events:none;filter:drop-shadow(0 2px 2px rgba(0,0,0,.5))"><svg viewBox="0 0 22 30" width="22" height="30"><path d="M11 29C11 29 2 17 2 10.5A9 9 0 0 1 20 10.5C20 17 11 29 11 29Z" fill="#e0403a" stroke="#fff" stroke-width="1.6"/><circle cx="11" cy="10.5" r="3.4" fill="#fff"/></svg></div>
        <div style="position:absolute;right:8px;top:8px;display:flex;flex-direction:column;gap:6px"><button class="chip" id="gZin" aria-pressed="false" style="width:34px;padding:2px 0;font-size:18px">+</button><button class="chip" id="gZout" aria-pressed="false" style="width:34px;padding:2px 0;font-size:18px">−</button></div>
        <div id="gMapWait" style="position:absolute;inset:0;display:grid;place-items:center;font-size:13px;color:#444">Kreslím mapu…</div>
      </div>
      <select id="gWhere" style="width:100%;padding:6px;border-radius:8px;font:inherit;margin-top:8px"><option value="-1">Rychlá volba místa…</option>${opt}</select>
      <div style="margin-top:12px;font-size:12.5px;opacity:.8">Pěšky: ${KEYS_FOOT}<br>Autem: ${KEYS_CAR}</div>
      <div style="display:flex;gap:10px;margin-top:16px"><button class="chip" id="gGo" aria-pressed="true" style="flex:1">Hrát</button><button class="chip" id="gQuit" aria-pressed="false">Konec hry</button></div>`;
    document.body.append(this.menu);
    this.hpEl = document.createElement('div'); this.hpEl.id = 'hpbar'; this.hpEl.style.cssText = 'position:fixed;top:52px;right:90px;z-index:30;width:132px;height:9px;border-radius:5px;background:rgba(0,0,0,.45);box-shadow:0 0 0 1px rgba(255,255,255,.35);pointer-events:none;display:none;overflow:hidden';
    this.hpBar = document.createElement('div'); this.hpBar.style.cssText = 'height:100%;width:100%;background:linear-gradient(90deg,#e0403a,#f07a3a);transition:width .25s'; this.hpEl.append(this.hpBar);
    this.flash = document.createElement('div'); this.flash.style.cssText = 'position:fixed;inset:0;z-index:29;pointer-events:none;opacity:0;transition:opacity .35s;background:radial-gradient(ellipse at center,rgba(160,0,0,0) 45%,rgba(170,0,0,.55) 100%)';
    // the crosshair (the pistol out): the shot goes where the middle of the view is
    this.cross = document.createElement('div'); this.cross.style.cssText = 'position:fixed;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;z-index:29;pointer-events:none;display:none;border-radius:50%;box-shadow:0 0 0 1.5px rgba(255,255,255,.9),0 0 3px 2px rgba(0,0,0,.45);background:radial-gradient(circle,#fff 0 1.6px,transparent 2.2px)';
    document.body.append(this.hpEl, this.flash, this.cross);
    // with the pistol out a click (not a drag, which looks round) shoots
    { const cv = X.canvas; let d0 = null;
      if (cv) { cv.addEventListener('pointerdown', (e) => { d0 = e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
        cv.addEventListener('pointerup', (e) => { const d = d0; d0 = null; if (d && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6 && performance.now() - d.t < 400 && this.state === 'foot' && this.gun && this.menu.hidden) this.attack('punch'); });
        // aiming with the mouse: the crosshair follows the cursor, the shot goes through it (a mouse only; on a touch screen the
        // middle of the view)
        this.mouse = { on: false, x: 0, y: 0, px: 0, py: 0 };
        cv.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') { this.mouse.on = false; return; } const r = cv.getBoundingClientRect(); Object.assign(this.mouse, { on: true, px: e.clientX, py: e.clientY, x: (e.clientX - r.left) / r.width * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }); });
        cv.addEventListener('pointerleave', () => { this.mouse.on = false; }); } }
    this.startKind = 'foot';
    // the water round a swimmer: drawn after the figure at the water's surface, it hides what is under it
    this.cover = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...terrainU, uC: { value: new THREE.Vector3() }, uT: { value: 0 }, uAmb: X.U ? X.U.uAmb : { value: 1 } },
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nuniform vec3 uC; varying vec2 vQ; void main(){ vQ = position.xz; vec4 w = vec4(uC.x + position.x, uC.y + terrainH(uC.xz) - terrainLift(), uC.z + position.z, 1.); gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: '#include <logdepthbuf_pars_fragment>\nuniform float uT, uAmb; varying vec2 vQ; void main(){\n#include <logdepthbuf_fragment>\nfloat r = length(vQ) / 2.4; float rip = 0.5 + 0.5 * sin(r * 26. - uT * 5.); vec3 c = mix(vec3(0.03, 0.075, 0.08), vec3(0.16, 0.22, 0.23), rip * 0.14 * (1. - r)) * (0.35 + 0.65 * uAmb); gl_FragColor = vec4(c, 0.88 * (1. - smoothstep(0.45, 1., r))); }' }));
    this.cover.frustumCulled = false; this.cover.renderOrder = 12; this.cover.visible = false; if (X.scene) X.scene.add(this.cover);
    this.menu.querySelectorAll('#gStart .chip').forEach((b) => (b.onclick = () => { this.startKind = b.dataset.s; this.menu.querySelectorAll('#gStart .chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b))); this.menu.querySelector('#gCarRow').hidden = this.startKind !== 'car'; }));
    this.menu.querySelector('#gWhere').onchange = (e) => { const p = (X.places || [])[+e.target.value]; if (p) { this.pin = { x: p.x, z: p.z }; this.mv.cx = p.x; this.mv.cz = p.z; this.mapView(); } };
    this.menu.querySelector('#gGo').onclick = () => { const at = this.pin || (X.places || [])[0] || { x: 0, z: 0 }; this.start(this.startKind, { x: at.x, z: at.z }, this.startKind === 'car' ? this.menu.querySelector('#gCar').value : ''); };
    this.mapInit();
    this.menu.querySelector('#gQuit').onclick = () => { this.showMenu(false); if (X.onQuit) X.onQuit(); };
    window.addEventListener('keydown', (e) => { if (this.state === 'off') return; if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return; if (e.key === 'Escape') { this.showMenu(this.menu.hidden); e.stopPropagation(); } else if (!this.menu.hidden) return; else this.key(e.code); }, true);
  }
  showMenu(on) { this.menu.hidden = !on; if (on) this.mapShow(); }
  open() { this.state = this.state === 'off' ? 'idle' : this.state; this.showMenu(true); }
  // the start place in the menu (the pin and the middle of its map); Masarykovo náměstí is the origin
  setStart(x, z) { this.pin = { x, z }; if (this.mv) { this.mv.cx = x; this.mv.cz = z; } const w = this.menu.querySelector('#gWhere'); if (w) w.value = '-1'; try { if (this.mapImg) this.mapView(); } catch (e) { /* the map is drawn later */ } }
  // ---- the map in the menu: where to start (the pin); drawn the first time the menu opens (minimap.js, via main.js)
  mapInit() {
    const box = this.menu.querySelector('#gMap'), inn = this.menu.querySelector('#gMapIn');
    this.mv = { cx: 0, cz: 0, k: 0.28 }; this.pin = null; this.mapImg = null;
    const P = new Map(); let drag = null, pinch = null;
    const toWorld = (px, py) => { const r = box.getBoundingClientRect(), v = this.mv; return { x: v.cx + (px - r.left - r.width / 2) / v.k, z: v.cz + (py - r.top - r.height / 2) / v.k }; };
    const zoomAt = (f, px, py) => { const v = this.mv, a = toWorld(px, py); v.k = Math.max(0.05, Math.min(4, v.k * f)); const b = toWorld(px, py); v.cx += a.x - b.x; v.cz += a.z - b.z; this.mapView(); };
    box.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; try { box.setPointerCapture(e.pointerId); } catch (_) {} P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (P.size === 1) drag = { x: e.clientX, y: e.clientY, cx: this.mv.cx, cz: this.mv.cz, moved: false };
      else if (P.size === 2) { const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: this.mv.k }; drag = null; } });
    box.addEventListener('pointermove', (e) => { if (!P.has(e.pointerId)) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y); const f = pinch.k * d / Math.max(1, pinch.d) / this.mv.k; zoomAt(f, (a.x + b.x) / 2, (a.y + b.y) / 2); return; }
      if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 5) drag.moved = true; if (drag.moved) { this.mv.cx = drag.cx - dx / this.mv.k; this.mv.cz = drag.cz - dy / this.mv.k; this.mapView(); } } });
    const up = (e) => { if (!P.has(e.pointerId)) return; P.delete(e.pointerId);
      if (drag && !drag.moved && P.size === 0) { const w = toWorld(e.clientX, e.clientY); this.pin = w; this.menu.querySelector('#gWhere').value = '-1'; this.mapView(); }
      if (P.size < 2) pinch = null; if (P.size === 0) drag = null; };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    box.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    const bz = (f) => { const r = box.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); };
    this.menu.querySelector('#gZin').onclick = () => bz(1.6); this.menu.querySelector('#gZout').onclick = () => bz(1 / 1.6);
    this.mapInner = inn;
  }
  mapShow() {
    const X = this.X;
    // where the viewer is now: the pin starts there the first time
    const W = X.controls.walk, me = this.state === 'car' && this.car ? { x: this.car.x, z: this.car.z } : X.controls.mode === 'walk' ? { x: W.x, z: W.z } : { x: X.camera.position.x, z: X.camera.position.z };
    this.me = me; if (!this.pin) { this.pin = { x: me.x, z: me.z }; this.mv.cx = me.x; this.mv.cz = me.z; }
    if (!this.mapImg && X.minimap) {
      // (drawn once, a moment after the menu shows: it takes a fraction of a second)
      setTimeout(() => { try { this.mapImg = X.minimap(); const cv = this.mapImg.canvas; cv.style.display = 'block'; this.mapInner.append(cv); this.menu.querySelector('#gMapWait').remove(); } catch (err) { console.error('minimap failed', err); } this.mapView(); }, 30);
    }
    this.mapView();
  }
  mapView() {
    const box = this.menu.querySelector('#gMap'), r = box.getBoundingClientRect(), v = this.mv, M = this.mapImg, w2 = r.width / 2, h2 = r.height / 2;
    if (M) { const f = v.k / M.s; this.mapInner.style.transform = `translate(${w2 - (v.cx - M.x0) * v.k}px,${h2 - (v.cz - M.z0) * v.k}px) scale(${f})`; }
    const put = (el, p) => { if (!p) { el.style.display = 'none'; return; } el.style.display = ''; el.style.left = (w2 + (p.x - v.cx) * v.k) + 'px'; el.style.top = (h2 + (p.z - v.cz) * v.k) + 'px'; };
    put(this.menu.querySelector('#gPin'), this.pin); put(this.menu.querySelector('#gMe'), this.me);
  }
  // leaving the view: the car is left where it is, the police forget
  stop() {
    const X = this.X; this.showMenu(false);
    if (this.car) { this.car.input.t = 0; this.car.input.s = 0; this.car.input.hb = 1; this.car = null; }
    X.traffic.sim.shared.hitPeds = false; X.police.clear(); for (const p of [...this.fighters]) this.endFight(p, true); this.gun = false; if (X.chute) X.chute.stop(); if ((!X.plane.ground || X.plane.crashed) && !X.plane.pilotless) X.plane.goHome(); this.state = 'off'; this.resetFoot(); this.hp = 100; this.hpEl.style.display = 'none';
  }
  resetFoot() { if (this.cover) this.cover.visible = false; const W = this.X.controls.walk; W.act = null; W.gun = false; W.aimK = 0; this.atk = null; if (this.cross) this.cross.style.display = 'none'; if (this.X.canvas) this.X.canvas.style.cursor = ''; W.lock = false; W.speedK = 1; W.camDy = 0; W.pose = undefined; W.tilt = 0; W.y = 0; W.swim = false; W.lieK = undefined; this.lieK = 0; this.sit = 0; this.lie = 0; this.jy = 0; this.jv = 0; this.ko = 0; }
  start(kind, at, pick = '') {
    const X = this.X; this.showMenu(false); X.police.clear(); X.traffic.sim.shared.hitPeds = true;
    if (this.car) { this.car.input.hb = 1; this.car.input.t = 0; this.car = null; }
    if (X.chute) X.chute.stop(); if ((!X.plane.ground || X.plane.crashed) && !X.plane.pilotless) X.plane.goHome(); X.plane.group.visible = true; this.resetFoot(); this.hp = 100; this.downT = 0;
    // a little way off the exact point, on open ground
    let x = at.x, z = at.z; for (let r = 0; r < 160 && X.heightAt(x, z) > 0; r += 4) { x = at.x + Math.cos(r) * r; z = at.z + Math.sin(r) * r; }
    if (kind === 'car') {
      // the model picked in the menu, on the street nearest the pin; else whatever car is nearest
      const c = (pick && X.traffic.sim.spawnPick(pick, at.x, at.z)) || X.traffic.sim.carNear(x, z, null); if (c) { this.enterCar(c, true); return; }
    }
    if (kind === 'plane') {
      X.plane.reset(x, z + 400, Math.PI); X.plane.group.visible = true; this.state = 'plane';
      X.controls.follow = { drive: true, get: () => ({ pos: X.followPos.set(X.plane.x, X.plane.y + 0.6, X.plane.z), yaw: X.plane.yaw, stiff: 5 }) };
      X.controls.setMode('follow'); X.controls.fDist = 24; X.controls.fEl = 0.2; return;
    }
    this.toFoot(x, z, 0);
  }
  // out of the plane in the air, with a parachute; the plane flies on by itself (main.js) until it comes down
  bail() {
    const X = this.X, P = X.plane, ch = X.chute, s = Math.cos(P.pitch) * P.v;
    ch.start(P.x - Math.cos(P.yaw) * 2.2, P.y - 1.2, P.z + Math.sin(P.yaw) * 2.2, Math.sin(P.yaw) * s * 0.9, -1, Math.cos(P.yaw) * s * 0.9, P.yaw);
    P.pilotless = true; P.lostT = 0; this.state = 'para';
    X.controls.follow = { drive: true, get: () => ({ pos: X.followPos.set(ch.x, ch.y + (ch.phase === 'free' ? 0.6 : 3.5), ch.z), yaw: ch.yaw, stiff: 3 }) }; X.controls.setMode('follow'); X.controls.fDist = 14; X.controls.fEl = 0.18;
  }
  toFoot(x, z, yaw, roof = 0) {
    const X = this.X, C = X.controls; C.walk.roof = roof; C.walk.rv = 0; X.camera.position.set(x, 1.7 + roof, z); C.yaw = yaw + Math.PI; C.setMode('walk'); C.wp.set(x, 0, z); C.wYaw = yaw; C.wDist = 4.6; this.state = 'foot'; this.resetFoot();
  }
  enterCar(c, quiet = false) {
    const X = this.X, sim = X.traffic.sim;
    if (!quiet && !c.manual && c.live) {
      // the driver is thrown out on the left and runs off
      const lx = -Math.cos(c.yaw), lz = Math.sin(c.yaw), M = sim.models[c.mi], hw = (M.wid || 1.8) / 2, p = X.peds.sim.spawnAt(c.x + lx * (hw + 0.6), c.z + lz * (hw + 0.6), c.yaw - Math.PI / 2);
      if (p) X.peds.sim.knock(p, lx, lz, 0.5);
      sim.offence('steal', 3, c.x, c.z);
    }
    if (X.police.chasers.has(c)) { X.police.chasers.delete(c); sim.offence('police', 8, c.x, c.z); }
    if (c.plan || c.tti) { if (c.tti && c.tti.car === c) c.tti.car = null; c.plan = null; c.tti = null; c.ttPark = c.ttSide = c.ttWill = c.ttBehind = false; c.ttTurn = 0; c.ttEnd = false; c.sc = 1; }   // a bus off its timetable
    if (c.garage && !c.mine) { sim.offence('steal', 2, c.x, c.z); c.mine = true; }        // the tuned car from between the garages
    c.ai = false; c.chase = false; c.em = false; c.siren = false; c.followed = true;
    if (!c.manual) sim.takeOver(c); c.wreck = 0; c.input.t = 0; c.input.s = 0; c.input.hb = 0; this.left.delete(c);
    this.car = c; this.state = 'car'; this.resetFoot(); this.burnT = 0;
    X.controls.follow = { drive: true, get: () => c.live ? { pos: X.followPos.set(c.x, (c.y || 0) + 0.6, c.z), yaw: c.yaw, stiff: 9 } : null };
    const big = c.cls === 'bus' || c.cls === 'truck'; X.controls.setMode('follow'); X.controls.fDist = big ? 19 : 11; X.controls.fEl = big ? 0.26 : 0.2;
  }
  exitCar() {
    const X = this.X, c = this.car; if (!c) return; const M = X.traffic.sim.models[c.mi], hw = (M.wid || 1.8) / 2;
    c.input.t = 0; c.input.s = 0; c.input.hb = 1; this.left.add(c); this.car = null;
    let x = c.x - Math.cos(c.yaw) * (hw + 0.8), z = c.z + Math.sin(c.yaw) * (hw + 0.8);
    if (X.heightAt(x, z) > 0) { x = c.x + Math.cos(c.yaw) * (hw + 0.8); z = c.z - Math.sin(c.yaw) * (hw + 0.8); }
    if (c.sunk) { x = c.x - Math.cos(c.yaw) * 0.6; z = c.z + Math.sin(c.yaw) * 0.6; }        // (out of a sunk car: up through the water, swimming)
    this.toFoot(x, z, c.yaw);
  }
  // F on foot: the nearest car, a parked car, or the airplane standing on the ground
  tryEnter() {
    const X = this.X, sim = X.traffic.sim, W = X.controls.walk; let best = null, bd = 4.6;
    for (const c of sim.cars) { if (!c.live || c.burnt || (c.y || 0) > 2.5 || Math.abs(c.x - W.x) + Math.abs(c.z - W.z) > 30) continue; const M = sim.models[c.mi], hx = Math.sin(c.yaw), hz = Math.cos(c.yaw), dx = W.x - c.x, dz = W.z - c.z, lf = Math.abs(dx * hx + dz * hz) - (M.glen || c.len) / 2, ls = Math.abs(dx * hz - dz * hx) - (M.wid || 1.8) / 2, d = Math.hypot(Math.max(0, lf), Math.max(0, ls)) + 1.8; if (d < bd) { bd = d; best = c; } }
    const P = X.plane; if (P.group.visible && P.ground && P.v < 2 && !P.crashed && Math.hypot(P.x - W.x, P.z - W.z) < 8) { if (P.parked && !P.mine) sim.offence('steal', 2, P.x, P.z); P.mine = true; P.parked = false; P.startEngine(); this.state = 'plane'; X.controls.follow = { drive: true, get: () => ({ pos: X.followPos.set(P.x, P.y + 0.6, P.z), yaw: P.yaw, stiff: 5 }) }; X.controls.setMode('follow'); X.controls.fDist = 24; X.controls.fEl = 0.2; this.resetFoot(); return; }
    if (best) { this.enterCar(best); return; }
    const i = sim.bayNear(W.x, W.z, 4.2); if (i >= 0) { const c = sim.fromBay(i); if (c) { sim.offence('steal', 1, c.x, c.z); this.enterCar(c, true); } }
  }
  // ---- boxing and the pistol
  // G (or a click with the pistol out): a punch - left and right in turn when quick - or a shot; V: a kick. The player turns
  // to whoever is nearest in front, within reach.
  attack(kind, quiet = false) {
    const X = this.X, W = X.controls.walk; if (this.ko > 0 || W.swim || (!quiet && this.state !== 'foot')) return;
    if (this.gun && !quiet && kind === 'punch') { this.fire(); return; }
    if (this.atk && this.atk.t < this.atk.dur * 0.7) return;
    this.combo = this.t - this.lastAtk < 0.8 ? this.combo + 1 : 0; this.lastAtk = this.t;
    const fx = Math.sin(W.yaw), fz = Math.cos(W.yaw); let best = null, bd = kind === 'kick' ? 2.7 : 2.4;
    for (const p of X.peds.sim.people) { if (!p.live || (p.ko && p.ko.ph < 3)) continue; const dx = p.x - W.x, dz = p.z - W.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) / (d || 1) > 0.1) { bd = d; best = p; } }
    const yaw = best ? Math.atan2(best.x - W.x, best.z - W.z) : W.yaw; if (best) X.controls.wYaw = yaw;
    this.atk = kind === 'kick' ? { kind, t: 0, dur: 0.62, hit: 0.3, hold: 0.38, yaw, done: false, quiet } : { kind, t: 0, dur: 0.36, hit: 0.13, hold: 0.19, yaw, side: this.combo % 2 ? 'L' : 'R', done: false, quiet };
  }
  // each frame on foot: the move under way (drawn by moves.js over the figure's clip), or the pistol held out
  melee(dt, down, quiet = false) {
    const X = this.X, W = X.controls.walk, C = X.controls, gun = this.gun && !quiet; this.reloadT = Math.max(0, this.reloadT - dt); if (this.reloadT === 0 && this.reloading) { this.reloading = false; this.mag = MAG; }
    const a = this.atk;
    if (down || W.swim || this.sit || this.lie) { this.atk = null; W.act = null; }
    else if (a) {
      a.t += dt; const e = env(a.t, a.hit, a.hold, a.dur);
      W.act = { fn: a.kind === 'kick' ? (rd, yw) => kick(rd, yw, e) : (rd, yw) => punch(rd, yw, a.side, e), yaw: a.yaw, still: true };
      if (!a.done && a.t >= a.hit) { a.done = true; this.strike(a); }
      if (a.t >= a.dur) this.atk = null;
    } else if (gun) {
      // the figure points the pistol at what is under the crosshair (or 40 m out along it)
      const o = X.camera.position, d = this.aimDir(this._ad || (this._ad = new THREE.Vector3())), h = this.trace(o, d, this.tMinOf(o, d)), G = X.groundY || (() => 0);
      const ax = h.kind ? h.x : o.x + d.x * 40, az = h.kind ? h.z : o.z + d.z * 40, ay = h.kind ? h.y + G(h.x, h.z) : o.y + d.y * 40, hd = Math.hypot(ax - W.x, az - W.z);
      const yaw = Math.atan2(ax - W.x, az - W.z), pitch = Math.max(-0.8, Math.min(0.8, Math.atan2(ay - (1.45 + G(W.x, W.z)), Math.max(1.5, hd)))); C.wYaw = yaw;
      this.kick = Math.max(0, (this.kick || 0) - dt * 6);
      this.scareT = (this.scareT || 0) - dt; if (this.scareT <= 0) { this.scareT = 1.2; X.peds.sim.scare(W.x, W.z, 22); }      // a gun out: people near take fright and run
      W.act = { fn: (rd, yw) => aim(rd, yw, pitch + 0.25 * this.kick), yaw, still: W.v < 0.2 };
      this.onTarget = h.kind === 'person';
    } else W.act = null;
    W.gun = gun; if (gun) W.speedK = (W.speedK ?? 1) * 0.7;
    this.cross.style.display = gun && this.state === 'foot' && !down ? 'block' : 'none';
    if (gun) { const m = this.mouse, on = m && m.on; this.cross.style.left = on ? m.px + 'px' : '50%'; this.cross.style.top = on ? m.py + 'px' : '50%';
      this.cross.style.boxShadow = this.onTarget ? '0 0 0 2px rgba(255,70,60,.95),0 0 4px 2px rgba(0,0,0,.5)' : '0 0 0 1.5px rgba(255,255,255,.9),0 0 3px 2px rgba(0,0,0,.45)'; }
    X.canvas && (X.canvas.style.cursor = gun && this.state === 'foot' ? 'none' : '');
    W.aimK = gun ? 1 : 0;
  }
  // the blow lands (or not): a punch staggers, two or three - or a kick - knock down; some hit back
  strike(a) {
    const X = this.X, W = X.controls.walk, S = X.peds.sim, fx = Math.sin(a.yaw), fz = Math.cos(a.yaw), isKick = a.kind === 'kick';
    let p = null, bd = isKick ? 1.75 : 1.5;
    for (const q of S.people) { if (!q.live || (q.ko && q.ko.ph < 3)) continue; const dx = q.x - W.x, dz = q.z - W.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) / (d || 1) > 0.3) { bd = d; p = q; } }
    if (!p) return;
    const dmg = isKick ? 55 + R() * 25 : 24 + R() * 14 + (this.combo >= 2 ? 12 : 0);
    p.hp = (p.hp ?? 100) - dmg; X.sirens.thud(isKick ? 4.2 : 2.8); C_shake(X, isKick ? 0.09 : 0.05);
    if (!a.quiet) X.traffic.sim.offence(p.crew === 'cop' ? 'police' : 'attack', isKick ? 5 : 3, p.x, p.z);
    if (p.hp <= 0 || p.t.kid || p.crew === 'fire' || (isKick && R() < 0.5)) {
      if (p.fight) this.endFight(p, false);
      S.knock(p, fx, fz, isKick ? 1.0 : 0.62); p.hp = 100; S.scare(p.x, p.z, 16, p); return;
    }
    this.shove(p, fx * (isKick ? 0.75 : 0.35), fz * (isKick ? 0.75 : 0.35)); p.flinch = isKick ? 0.45 : 0.28; p.strike = null;
    if (p.fight || p.crew) return;
    const tough = !p.t.old && !p.t.mode && !p.t.prop && !p.dog && R() < (p.t.opt && p.t.opt.sex === 'm' ? 0.6 : 0.25);
    if (tough && this.hp > 0 && !a.quiet) this.startFight(p);
    else { S.detach(p); p.ko = { ph: 3, t: -0.25, lie: 0, run: 7 + R() * 5, ax: W.x, az: W.z }; }
  }
  // pushed back a little (not into a wall)
  shove(p, dx, dz) { const inside = this.X.peds.sim.shared.inside, nx = p.x + dx, nz = p.z + dz; if (!inside || !inside(nx, nz)) { p.x = nx; p.z = nz; } }
  // somebody who hits back: comes at the player and throws punches until knocked down, or the player gets away (or is down)
  startFight(p) {
    const S = this.X.peds.sim; S.detach(p); p.ko = null; p.lie = 0; p.fight = { t: 0, cd: 0.5 + R() * 0.5 }; p.ext = this.fightStep; p.keep = true; p.res = true; p.mode = 1; p.amp = 0; this.fighters.add(p);
  }
  endFight(p, flee) {
    const W = this.X.controls.walk; p.ext = null; p.fight = null; p.strike = null; p.keep = false; p.res = false; this.fighters.delete(p);
    if (flee && p.live) { this.X.peds.sim.detach(p); p.ko = { ph: 3, t: -0.5, lie: 0, run: 8 + R() * 5, ax: W.x, az: W.z }; }
  }
  fight(p, dt) {
    const X = this.X, W = X.controls.walk, f = p.fight; if (!f) { this.endFight(p, true); return; } f.t += dt;
    const dx = W.x - p.x, dz = W.z - p.z, d = Math.hypot(dx, dz) || 0.01;
    if (this.state !== 'foot' || this.downT > 0 || f.t > 50 || d > 28) { this.endFight(p, true); return; }
    { let dy = Math.atan2(dx, dz) - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); p.yaw += dy * (1 - Math.exp(-dt * 10)); }
    p.y = 0; if (p.flinch > 0) p.flinch -= dt;
    const st = p.strike;
    if (st) {
      st.t += dt; st.e = env(st.t, 0.15, 0.21, 0.42); p.mode = 1; p.amp = 0;
      if (!st.done && st.t >= 0.15) { st.done = true; if (d < 1.5 && this.ko <= 0) this.takeHit(p, dx / d, dz / d); }
      if (st.t >= 0.42) p.strike = null; return;
    }
    if (p.flinch > 0 || this.ko > 0) { p.mode = 1; p.amp = 0; if (this.ko > 0) f.cd = 0.6; return; }
    const inside = X.peds.sim.shared.inside;
    if (d > 1.2) {
      const run = d > 3.5, sp = run ? 3.6 : 1.5, mv = Math.min(d - 1.0, sp * dt), a = Math.atan2(dx, dz), nx = p.x + Math.sin(a) * mv, nz = p.z + Math.cos(a) * mv;
      if (!inside || !inside(nx, nz)) { p.x = nx; p.z = nz; }
      p.mode = run ? 2 : 0; p.amp = run ? 1 : 1; p.ph += mv * (run ? 3.1 : 4.5) / (p.scale || 1);
    } else {
      if (d < 0.8) { const nx = p.x - dx / d * dt * 1.2, nz = p.z - dz / d * dt * 1.2; if (!inside || !inside(nx, nz)) { p.x = nx; p.z = nz; } }
      p.mode = 1; p.amp = 0; f.cd -= dt;
      if (f.cd <= 0) { p.strike = { t: 0, e: 0, side: R() < 0.5 ? 'L' : 'R', done: false }; f.cd = 0.75 + R() * 0.75; }
    }
  }
  // a fist from somebody: health off, and now and then the player goes down
  takeHit(p, nx, nz) {
    const X = this.X; this.hit(6 + R() * 6, p.x, p.z); X.sirens.thud(2.6); this.atk = null;
    if (this.hp > 0 && (R() < 0.16 || this.hp < 22)) { this.ko = 2.2 + R(); this.koV = [nx * 3, nz * 3]; this.sit = 0; this.lie = 0; }
  }
  reload() { if (this.reloading) return; this.reloading = true; this.reloadT = 1.4; this.X.sirens.thud(0.5); }
  // a shot from the pistol: along the middle of the view, from the gun on; the first person, car, wall or ground it meets
  // the direction of the aim: through the mouse cursor (where it is over the picture), else through the middle of the view
  aimDir(out) {
    const X = this.X, cam = X.camera; if (!this.mouse || !this.mouse.on) return cam.getWorldDirection(out);
    return out.set(this.mouse.x, this.mouse.y, 0.5).unproject(cam).sub(cam.position).normalize();
  }
  // what a shot from o along d meets first, from tMin on: a person, a car, a wall or the ground (or nothing within 150 m)
  trace(o, d, tMin) {
    const X = this.X, S = X.peds.sim, sim = X.traffic.sim, G = X.groundY || (() => 0);
    let best = null, bt = 150, kind = '', car = null;
    const hl = Math.hypot(d.x, d.z) || 1e-6;
    for (const p of S.people) {
      if (!p.live) continue; const px = p.x - o.x, pz = p.z - o.z, t = (px * d.x + pz * d.z) / (hl * hl);
      if (t < tMin || t > bt) continue; const ex = o.x + d.x * t - p.x, ez = o.z + d.z * t - p.z, lying = p.ko && p.ko.ph < 3, r = lying ? 0.7 : 0.42 * (p.scale || 1);
      if (ex * ex + ez * ez > r * r) continue; const y = o.y + d.y * t - G(p.x, p.z) - (p.y || 0); if (y < 0 || y > (lying ? 0.45 : 1.8 * (p.scale || 1))) continue;
      best = p; bt = t; kind = 'person';
    }
    for (const c of sim.cars) {
      if (!c.live || Math.abs(c.x - o.x) + Math.abs(c.z - o.z) > 160) continue; const M = sim.models[c.mi], hL = (M.glen || c.len) / 2, hw = (M.wid || 1.8) / 2, hx = Math.sin(c.yaw), hz = Math.cos(c.yaw);
      const lx = (o.x - c.x) * hx + (o.z - c.z) * hz, lz = (o.x - c.x) * hz - (o.z - c.z) * hx, dl = d.x * hx + d.z * hz, ds = d.x * hz - d.z * hx;
      let t0 = tMin, t1 = bt; for (const [q, v, h] of [[lx, dl, hL], [lz, ds, hw]]) { if (Math.abs(v) < 1e-6) { if (Math.abs(q) > h) { t0 = 1e9; break; } continue; } let a = (-h - q) / v, b = (h - q) / v; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
      if (t0 > t1) continue; const y = o.y + d.y * t0 - G(o.x + d.x * t0, o.z + d.z * t0) - (c.y || 0); if (y < 0.15 || y > (c.cls === 'car' ? 1.5 : 3)) continue;
      car = c; bt = t0; kind = 'car'; best = null;
    }
    const H = X.heightAt;
    for (let t = tMin; t < bt; t += 0.35) { const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t - G(x, z); if (y < 0 || (H && H(x, z) > y)) {
      kind = y < 0 ? 'ground' : 'wall'; best = null; car = null;
      let a = Math.max(tMin, t - 0.35), b = t; for (let it = 0; it < 6; it++) { const m = (a + b) / 2, mx = o.x + d.x * m, mz = o.z + d.z * m, my = o.y + d.y * m - G(mx, mz); if (my < 0 || (H && H(mx, mz) > my)) b = m; else a = m; }      // (the face itself)
      bt = b; break; } }
    const hx = o.x + d.x * bt, hz = o.z + d.z * bt;
    return { kind, t: bt, p: best, car, x: hx, z: hz, y: Math.max(0.05, o.y + d.y * bt - G(hx, hz)) };
  }
  // where the shot starts to count: past the player (the camera is behind the shoulder)
  tMinOf(o, d) {
    const X = this.X, W = X.controls.walk, G = X.groundY || (() => 0), m = X.peds.me && X.peds.me.muzzle;
    const gx = m ? m.x : W.x, gy = m ? m.y : 1.45, gz = m ? m.z : W.z;
    return Math.max(0.5, (gx - o.x) * d.x + (gz - o.z) * d.z + (gy + G(gx, gz) - o.y) * d.y);
  }
  // a shot from the pistol: along the aim (cursor or middle of the view), from the gun on
  fire() {
    const X = this.X, W = X.controls.walk, S = X.peds.sim, sim = X.traffic.sim;
    if (this.reloading) return; if (this.mag <= 0) { this.reload(); return; } if (this.t - this.shotT < 0.24) return;
    this.shotT = this.t; this.mag--; if (this.mag === 0) setTimeout(() => this.reload(), 350);
    const cam = X.camera, o = cam.position, d = this.aimDir(new THREE.Vector3());
    const mv = W.v > 0.3 ? 0.01 : 0.003; d.x += (R() - 0.5) * mv; d.y += (R() - 0.5) * mv; d.z += (R() - 0.5) * mv; d.normalize();
    const m = X.peds.me && X.peds.me.muzzle, gx = m ? m.x : W.x + Math.sin(W.yaw) * 0.6, gy = m ? m.y : 1.45, gz = m ? m.z : W.z + Math.cos(W.yaw) * 0.6;
    const h = this.trace(o, d, this.tMinOf(o, d)), tx = h.x - gx, ty = h.y - gy, tz = h.z - gz, tl = Math.hypot(tx, ty, tz) || 1;      // (the tracer from the gun to the hit)
    X.fx.add(1, gx, gy, gz, tx / tl * 2, 0.2, tz / tl * 2, 0.12, 0.06, 1.8, 0); X.fx.add(2, gx, gy, gz, tx / tl * 7, 0.6 + ty / tl * 7, tz / tl * 7, 0.025, 0.07, 1, 0, 1.4);
    X.fx.add(2, gx, gy, gz, tx / tl * 60, ty / tl * 60, tz / tl * 60, 0.012, Math.min(0.12, tl / 600), 1, 0, 1.6);
    X.sirens.shot(2); C_shake(X, 0.05); this.kick = 1;
    S.scare(W.x, W.z, 38);
    if (h.kind === 'person') {
      // shot: down, and stays down (taken away only when nobody is looking, after a while)
      const p = h.p; if (p.fight) this.endFight(p, false); S.knock(p, d.x, d.z, 1.6, 1.2); p.hp = 100;          // (a bullet barely pushes: 1.2 m/s, not the 6.3 of a hard blow; the ragdoll is of the kind 'shot')
      if (p.ko) { p.ko.kind = 'shot'; p.ko.rest = 1e9; p.ko.dead = true; }
      sim.offence(p.crew === 'cop' ? 'cop' : 'person', 9, p.x, p.z);
    } else {
      if (h.kind === 'car') this.shotCar(h);
      else if (h.kind === 'wall') this.shotWall(h, d);
      else if (h.kind) { X.fx.add(3, h.x, h.y, h.z, 0, 0.8, 0, 0.16, 0.45, 2.2, 1.5); X.fx.add(2, h.x, h.y, h.z, 0, 2, 0, 0.02, 0.15, 1, 0, 1); }
      sim.offence('shot', 4, W.x, W.z);
    }
  }
  // a car hit: the side it was hit on takes damage (cracked glass, broken lamps, dents - vehicles.js), its driver runs; enough
  // hits and it catches fire and goes up (burn)
  shotCar(h) {
    const X = this.X, sim = X.traffic.sim, c = h.car, M = sim.models[c.mi], hx = Math.sin(c.yaw), hz = Math.cos(c.yaw), lx = h.x - c.x, lz = h.z - c.z, lf = lx * hx + lz * hz, ls = lx * hz - lz * hx, hl = (M.glen || c.len) / 2, hw = (M.wid || 1.8) / 2;
    const zi = Math.abs(lf) / hl > Math.abs(ls) / hw * 0.85 ? (lf > 0 ? 0 : 1) : (ls > 0 ? 3 : 2), dm = c.dmg || (c.dmg = [0, 0, 0, 0]);
    if (M.id === 'police' && X.police) X.police.shotAt();         // (shooting at a police car: they may run the shooter down)
    // a shot low by a wheel: the tyre goes flat (sim.js: the car pulls to that side, steers and runs worse, leans)
    const wf = lf > 0, wr = ls > 0, wx = wr ? hw : -hw, wz = (wf ? 1 : -1) * (c.wb || 2.6) / 2;
    if (h.y < 0.75 && Math.hypot(ls - wx, lf - wz) < 0.75) {
      const F = c.flat || (c.flat = [0, 0, 0, 0]), wi = (wf ? 0 : 2) + (wr ? 1 : 0);
      if (!F[wi]) { F[wi] = 1; X.sirens.thud(3); X.fx.debris(h.x, 0.4, h.z, 4, 2, [0x151515, 0x222222], 0.08); for (let i = 0; i < 6; i++) X.fx.add(3, h.x, 0.3, h.z, (R() - 0.5) * 2, 0.6, (R() - 0.5) * 2, 0.25, 0.8, 2, 1.2); }
      c.shotHits = (c.shotHits || 0) + 1; c.dmgT = this.t; this.shotCars.add(c); return;
    }
    dm[zi] = Math.min(1, dm[zi] + 0.13); c.shotHits = (c.shotHits || 0) + 1; c.dmgT = this.t;
    X.fx.sparks(h.x, h.y, h.z, 3);
    if (h.y > 0.85) { X.fx.debris(h.x, h.y, h.z, 3, 2.5, [0xcfe3ea, 0xe8f2f6, 0xb8cfd8], 0.05); X.sirens.glass && X.sirens.glass(0.6); }
    if (!c.manual && c.live && c !== this.car && c.cls !== 'tram') {              // the driver stops and runs for it
      sim.knock(c, 1); c.abandoned = true;
      const p = X.peds.sim.spawnAt(c.x - hz * (hw + 0.7), c.z + hx * (hw + 0.7), c.yaw - Math.PI / 2); if (p) { p.ko.t = -0.3; p.ko.ax = h.x; p.ko.az = h.z; }
    }
    this.shotCars.add(c);
  }
  // a building hit: a hole in the wall, or cracked glass where a window is (with a shower of glass)
  shotWall(h, d) {
    const X = this.X, inside = X.traffic.sim.shared.inside, G = X.groundY || (() => 0);
    let nx = 0, nz = 0; if (inside) for (let k = 0; k < 8; k++) { const a = k * 0.7854, ux = Math.cos(a), uz = Math.sin(a); if (inside(h.x + ux * 0.5, h.z + uz * 0.5)) { nx -= ux; nz -= uz; } }
    let l = Math.hypot(nx, nz); if (l < 0.5) { nx = -d.x; nz = -d.z; l = Math.hypot(nx, nz) || 1; } nx /= l; nz /= l;
    const ya = h.y + (X.ground ? X.ground(h.x, h.z) : 0), f3 = X.f3d && X.f3d(), win = f3 && f3.openingAt ? f3.openingAt(h.x, ya, h.z) : null;
    if (X.marks) X.marks.add(win ? 1 : 0, h.x, ya, h.z, nx, nz, win ? 0.55 : 0.13);
    if (win) { X.fx.debris(h.x + nx * 0.2, h.y, h.z + nz * 0.2, 6, 2.2, [0xcfe3ea, 0xe8f2f6, 0x9fb8c4], 0.06); X.sirens.glass && X.sirens.glass(1); }
    else { X.fx.add(3, h.x + nx * 0.1, h.y, h.z + nz * 0.1, nx * 0.6, 0.6, nz * 0.6, 0.14, 0.5, 2.2, 1.5); X.fx.add(2, h.x + nx * 0.1, h.y, h.z + nz * 0.1, nx * 2, 1.5, nz * 2, 0.02, 0.15, 1, 0, 1); }
  }
  key(code) {
    const X = this.X;
    if (this.state === 'foot') {
      if (this.ko > 0) return;
      if (code === 'KeyF') this.tryEnter();
      else if (code === 'KeyG') { this.sit = 0; this.lie = 0; this.attack('punch'); }
      else if (code === 'KeyV') { this.sit = 0; this.lie = 0; this.attack('kick'); }
      else if (code === 'KeyQ') { this.gun = !this.gun; this.atk = null; if (!this.gun) this.reloadT = 0; else { const W = this.X.controls.walk; this.X.peds.sim.scare(W.x, W.z, 26); this.scareT = 1.2; } this.X.sirens.thud(0.6); }
      else if (code === 'KeyR' && this.gun && this.mag < MAG) this.reload();
      else if (code === 'Space' && !this.jy && !X.controls.walk.swim && !this.sit && !this.lie) this.jv = 4.4;
      else if (code === 'KeyC') { this.lie = 0; if (this.sit) this.sit = 0; else { this.sit = 1; this.benchSnap(); } }
      else if (code === 'KeyX') { this.sit = 0; this.lie = this.lie ? 0 : 1; }
    } else if (this.state === 'car' && code === 'KeyF') this.exitCar();
    else if (this.state === 'plane' && code === 'KeyF' && !X.plane.ground && !X.plane.crashed && X.plane.y > 25 && X.chute) this.bail();
    else if (this.state === 'plane' && code === 'KeyF') { const P = X.plane; if ((P.ground && P.v < 5) || P.crashed) { P.v = 0; P.thr = 0; P.parked = true; const x = P.x - Math.cos(P.yaw) * 4, z = P.z + Math.sin(P.yaw) * 4; this.toFoot(x, z, P.yaw); } }
  }
  benchSnap() {
    const X = this.X, B = X.benches, W = X.controls.walk; if (!B) return; let bi = -1, bd = 1.6;
    for (let i = 0; i < B.length; i += 3) { const d = Math.hypot(B[i] / 10 - W.x, B[i + 1] / 10 - W.z); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0) { this.sit = 1; return; }
    const yw = B[bi + 2] / 1000; X.controls.wp.set(B[bi] / 10 - Math.sin(yw) * 0.12, 0, B[bi + 1] / 10 - Math.cos(yw) * 0.12); X.controls.wYaw = yw; this.sit = 2;
  }
  update(dt) {
    const X = this.X; if (this.state === 'off' || this.state === 'idle') return; this.t += dt;
    if (this.t - this.hitT > 6 && this.hp < 100 && this.hp > 0) this.hp = Math.min(100, this.hp + dt * 3.5);       // it heals, slowly, out of the fire
    this.hpEl.style.display = this.hp < 100 || X.police.stars > 0 ? 'block' : 'none'; this.hpBar.style.width = Math.max(0, this.hp) + '%';
    if (this.downT > 0) { this.downT -= dt; if (this.downT <= 0) this.toHospital(); }
    if (this.bustT > 0) { this.bustT -= dt; if (this.bustT <= 0 && this.state !== 'off') this.toStation(); }
    const K = X.controls.keys, on = (...c) => c.some((k) => K.has(k));
    if (this.state === 'car') {
      const c = this.car; if (!c || !c.live) { this.state = 'foot'; this.toFoot(X.controls.walk.x || 0, X.controls.walk.z || 0, 0); return; }
      const T = X.controls.touch, st = T && T.on;                          // keys, or the on-screen stick (touch.js)
      c.input.t = Math.max(-1, Math.min(1, (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) - (st ? T.y : 0))); c.input.s = Math.max(-1, Math.min(1, (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + (st ? T.x : 0))); { const tu = X.traffic.sim.models[c.mi].tuned; c.input.hb = on('Space') ? 1 : 0; c.input.nos = !!tu && on('ShiftLeft', 'ShiftRight'); }      // (a tuned car: nitro on Shift)
      this.burn(c, dt);
    } else if (this.state === 'para') {
      // under the parachute (jumped out of the plane): down onto open ground beside wherever it comes down
      const ch = X.chute, r = ch.update(dt, { turn: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0), fwd: (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0), open: on('Space') }, X.heightAt);
      if (r === 'landed') { let x = ch.x, z = ch.z; const roof = ch.landedOn === 'střecha' ? X.controls.supportAt(x, z) : 0; if (roof <= 0.5) for (let k = 0; k < 200 && X.heightAt(x, z) > 0; k += 3) { x = ch.x + Math.cos(k) * k; z = ch.z + Math.sin(k) * k; } const yaw = ch.yaw; ch.stop(); this.toFoot(x, z, yaw, roof > 0.5 ? roof : 0); }
    } else if (this.state === 'plane') {
      const P = X.plane; P.update(dt, { thr: (on('KeyE', 'Equal', 'NumpadAdd') ? 1 : 0) - (on('KeyQ', 'Minus', 'NumpadSubtract') ? 1 : 0), pitch: (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) - (X.controls.touch && X.controls.touch.on ? X.controls.touch.y : 0), roll: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + (X.controls.touch && X.controls.touch.on ? X.controls.touch.x : 0), brake: on('Space') }, X.heightAt);
      if (P.bang) { const hard = P.bang > 7 || P.why === 'budova'; X.controls.shake = Math.min(0.9, P.bang * 0.03 + (hard ? 0.4 : 0)); X.sirens.thud(P.bang); if (hard) { X.fx.explosion(P.x, P.y + 0.5, P.z, 1.25, X.crew ? 0 : 75, [0x1e1e1e, 0x3a3a3a, 0xf1f0ea, 0xf1f0ea, 0x9a9da0]); X.sirens.boom(1.2); if (X.crew && P.y < 8) X.crew.fire(P.x, P.z, Math.max(0.4, P.y + 0.3), 1.4, 'plane', 1.1); X.traffic.sim.offence('wall', 9, P.x, P.z); } P.bang = 0; }
      if (P.crashed && !this.thrown) { this.thrown = true; setTimeout(() => { if (this.state === 'plane' && P.crashed) { const x = P.x - Math.cos(P.yaw) * 6, z = P.z + Math.sin(P.yaw) * 6; this.toFoot(x, z, P.yaw); this.ko = 4; } }, 1800); }
      if (!P.crashed) this.thrown = false;
    } else if (this.state === 'foot') this.foot(dt);
    // the cars the player left: they burn out when they are wrecks
    for (const c of this.left) { if (!c.live) { this.left.delete(c); continue; } this.burn(c, dt, true); }
    for (const c of this.shotCars) { if (!c.live || c.burnt) { this.shotCars.delete(c); continue; } if (!this.left.has(c) && c !== this.car) this.burn(c, dt, true); }
  }
  // a car beaten too hard catches fire and, a few seconds later, goes up
  burn(c, dt, away = false) {
    const d = c.dmg; if (!d) { c.accCalled = false; return; } if (c.burnt) return; const tot = d[0] + d[1] + d[2] + d[3];
    if (tot >= 1.5 && !c.accCalled && this.X.crew) { c.accCalled = true; this.X.crew.accident(c.x, c.z); }       // a hard crash: the ambulance comes
    if (tot < 2.9 && !(c.shotHits >= 12)) { c.fireT = 0; return; }       // (or shot through a dozen times)
    if (!c.fireT) { c.fireT = 0.001; c.fireE = this.X.fx.smoker(() => (c.live && !c.burnt ? { x: c.x + Math.sin(c.yaw) * 1.4, y: (c.y || 0) + 0.9, z: c.z + Math.cos(c.yaw) * 1.4 } : null), 2, 0.8); }
    c.fireT += dt;
    if (c.fireT > 7) {
      c.burnt = true; c.fireE = null; this.X.fx.explosion(c.x, (c.y || 0) + 0.5, c.z, 0.8, this.X.crew ? 0 : 45, [0x1b1d20, 0x2b2e33, 0x6b6e72]); this.X.sirens.boom(0.8); c.input.t = 0; c.input.hb = 1;
      if (this.X.crew) this.X.crew.fire(c.x, c.z, (c.y || 0) + 0.6, 0.85, 'car', 0.75);
      this.X.peds.sim.scare(c.x, c.z, 40);
      if (!away && this.car === c) { this.exitCar(); this.ko = 4; this.X.controls.shake = 0.8; }
    }
  }
  foot(dt) {
    const X = this.X, W = X.controls.walk, C = X.controls;
    // in water: swimming (slowly, low in the water); a jump; knocked over; sitting or lying
    const wa = X.waterAt ? X.waterAt(W.x, W.z) : undefined, wet = wa !== undefined && !this.sit && !this.lie, lvl = wet ? wa - (X.ground ? X.ground(W.x, W.z) : 0) : 0;      // the water's surface over the ground here
    if (this.jv || this.jy > 0) { this.jy += this.jv * dt; this.jv -= 9.81 * dt; if (this.jy <= 0) { this.jy = 0; this.jv = 0; } }
    if (this.ko > 0) this.ko -= dt;
    // a car that runs into the player knocks the player down (the police cars on a chase do it on purpose)
    if (this.ko <= 0 && !W.swim) {
      const sim = X.traffic.sim;
      for (const c of sim.cars) {
        if (!c.live || Math.abs(c.x - W.x) + Math.abs(c.z - W.z) > 8 || Math.abs(c.y || 0) > 2) continue;
        const M = sim.models[c.mi], hl = (M.glen || c.len) / 2 + 0.3, hw = (M.wid || 1.8) / 2 + 0.3, hx = Math.sin(c.yaw), hz = Math.cos(c.yaw), dx = W.x - c.x, dz = W.z - c.z, lf = dx * hx + dz * hz, ls = dx * hz - dz * hx;
        const vx = c.vx !== undefined && c.manual ? c.vx : hx * c.v, vz = c.vz !== undefined && c.manual ? c.vz : hz * c.v, sp = Math.hypot(vx, vz);
        if (Math.abs(lf) < hl && Math.abs(ls) < hw && sp > 2.5 && !(c.chase && X.police && !X.police.ramming() && sp < 7)) {
          this.ko = 2.5 + Math.min(4, sp / 4); this.koV = [vx * 0.9, vz * 0.9]; this.sit = 0; this.lie = 0; const push = Math.min(4, 0.6 + sp * 0.25), np = C.wp.clone().add(tmp.set(vx / sp * push + hz * Math.sign(ls || 1) * 0.6, 0, vz / sp * push - hx * Math.sign(ls || 1) * 0.6));
          if (X.heightAt(np.x, np.z) <= 0) C.wp.copy(np); C.shake = Math.min(0.6, sp * 0.05); X.sirens.thud(Math.min(6, sp)); break;
        }
      }
    }
    const down = this.ko > 0;
    // lying down: the figure sits down and lies back on the ground (moves.js lieDown, over its standing frame; actors.js),
    // and gets up the same way backwards. Knocked down it is a ragdoll
    this.lieK = down ? 0 : this.lie ? Math.min(1, (this.lieK || 0) + dt / 1.7) : Math.max(0, (this.lieK || 0) - dt / 1.4);
    const lying = !down && (this.lie || this.lieK > 0);
    W.lieK = lying ? this.lieK : undefined;
    W.ko = down; W.koLeft = this.ko; W.koV = this.koV;      // (actors.js: the figure falls as a ragdoll)
    W.sitGround = this.sit === 1;
    W.swim = wet && !down; W.speedK = W.swim ? 0.42 : 1; W.lock = !!(this.sit || lying || down);
    if (this.bustT > 0) W.lock = true;                                  // (arrested: held until taken to the station)
    W.camDy = W.swim ? lvl + 0.75 - 1.62 : this.sit ? -0.55 : down ? -1.2 : lying ? -1.2 * this.lieK : this.jy;
    W.y = W.swim ? lvl - 0.32 : this.sit === 2 ? -0.44 : this.sit ? -0.82 : this.jy;
    W.tilt = W.swim ? -0.9 : down ? 1 : lying ? 1.5 * this.lieK : 0;
    this.melee(dt, down);
    if (this.atk) W.lock = true;
    if (this.sit) { W.pose = 4; W.poseAmp = 0; }
    else if (lying || down) { W.pose = 1; W.poseAmp = 0; }
    else if (this.jy > 0.05) { W.pose = 2; W.poseAmp = 0.4; }
    else W.pose = undefined;
    W.show = C.wDist > 0.6 || W.show;
    this.cover.visible = W.swim; if (W.swim) { this.cover.material.uniforms.uC.value.set(W.x, lvl, W.z); this.cover.material.uniforms.uT.value = this.t; }
  }
  // where the police look for the player
  target() {
    const X = this.X;
    if (this.state === 'car' && this.car && this.car.live) return { x: this.car.x, z: this.car.z, vx: this.car.vx || 0, vz: this.car.vz || 0, car: this.car, foot: false };
    if (this.state === 'plane') { const P = X.plane; if (!P.ground && !P.crashed) return null; return { x: P.x, z: P.z, vx: Math.sin(P.yaw) * P.v, vz: Math.cos(P.yaw) * P.v, foot: false }; }
    if (this.state === 'foot') { const W = X.controls.walk, v = X.controls.vel; return { x: W.x, z: W.z, vx: v.x, vz: v.z, foot: true, gun: this.gun || this.t - this.shotT < 4 }; }
    return null;
  }
  // a bullet (crew.js): dmg points of health, from (fx, fz); in a car the car takes some of it
  hit(dmg, fx, fz) {
    if (this.state === 'off' || this.state === 'idle' || this.downT > 0) return; const X = this.X;
    if (this.state === 'car' && this.car) { const c = this.car, d = c.dmg || (c.dmg = [0, 0, 0, 0]); d[Math.floor(Math.random() * 4)] = Math.min(1, d[Math.floor(Math.random() * 4)] + 0.06); }
    this.hp -= dmg; this.hitT = this.t; X.controls.shake = Math.max(X.controls.shake || 0, 0.12 + dmg * 0.01);
    this.flash.style.transition = 'none'; this.flash.style.opacity = String(Math.min(1, 0.35 + dmg / 30)); requestAnimationFrame(() => { this.flash.style.transition = 'opacity .6s'; this.flash.style.opacity = '0'; });
    if (this.hp <= 0) this.down();
  }
  // out of health: down where one stands, then awake in the hospital, the police off
  down() {
    const X = this.X; this.hp = 0; if (this.state === 'car') this.exitCar(); if (this.state === 'plane') { const P = X.plane; this.toFoot(P.x - Math.cos(P.yaw) * 4, P.z + Math.sin(P.yaw) * 4, P.yaw); }
    this.ko = 4.5; this.koV = [(Math.random() - 0.5) * 2.5, (Math.random() - 0.5) * 2.5]; this.lie = 0; this.sit = 0; this.downT = 4; X.police.say('ZRANĚN', 3.5); X.police.clear();
  }
  toHospital() {
    for (const p of [...this.fighters]) this.endFight(p, true);
    const X = this.X; this.hp = 100; this.ko = 0; this.toFoot(HOSPITAL.x, HOSPITAL.z, Math.PI); X.police.clear(); X.police.say('Nemocnice Karviná-Ráj', 3);
  }
  busted() { for (const p of [...this.fighters]) this.endFight(p, true); if (this.state === 'car') this.exitCar(); this.ko = 0; this.sit = 0; this.lie = 0; this.gun = false; this.bustT = 2.2; }
  // after an arrest: let go in front of the police station
  toStation() {
    const X = this.X; let x = STATION.x, z = STATION.z;
    for (let r = 2; r < 60 && X.heightAt(x, z) > 0; r += 1.5) { const a = r * 2.4; x = STATION.x + Math.cos(a) * r; z = STATION.z + Math.sin(a) * r; }
    this.toFoot(x, z, 0); X.police.clear(); X.police.say('Policejní stanice Karviná – propuštěn', 3);
  }
  hint() { if (this.downT > 0) return 'Zraněn…'; if (this.state === 'para') return this.X.chute.phase === 'free' ? 'Volný pád · mezerník otevře padák' : 'Padák · A D zatáčení · W rychleji dolů · S brzda (nad zemí podrovnat)'; return this.state === 'car' ? (this.car && this.X.traffic.sim.models[this.car.mi].tuned ? KEYS_TUNED : KEYS_CAR) : this.state === 'plane' ? (this.X.plane.engStart > 0 ? 'Startujete motor…' : KEYS_PLANE) : this.state === 'foot' ? (this.ko > 0 ? 'Jste na zemi…' : this.gun ? KEYS_GUN : KEYS_FOOT) : 'Esc · menu hry'; }
  speed() {
    if (this.state === 'car' && this.car) return { txt: String(Math.round(Math.hypot(this.car.vx || 0, this.car.vz || 0) * 3.6)), extra: this.car.burnt ? 'vrak' : this.car.fireT ? 'HOŘÍ!' : this.X.traffic.sim.models[this.car.mi].tuned ? nitroTxt(this.car) : '' };
    if (this.state === 'foot' && this.gun) return { txt: '', extra: this.reloading ? 'pistole · přebíjím…' : `pistole ${this.mag}/${MAG}` };
    if (this.state === 'plane') { const P = this.X.plane; return { txt: String(Math.round(P.v * 3.6)), extra: `výška ${Math.round(P.y)} m · plyn ${Math.round(P.thr * 100)} %` }; }
    return null;
  }
}
