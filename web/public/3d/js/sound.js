// Sirens of the emergency vehicles, made in the browser (no recordings): each kind has its own signal, heard from the
// direction of the vehicle and louder as it comes closer. Sound may only start after the visitor has touched the page.
//
// An electronic siren is a tone generator swept up and down by a control voltage, played through a horn loudspeaker. So here:
// a low oscillator (the sweep, a PeriodicWave of the exact rise-and-fall shape, so the pitch moves smoothly between frames)
// drives the frequency of the tone; the tone, a rounded square wave with a second one slightly off for the two speakers,
// goes through what a horn does to it (no bass, a resonance around 1.5-2.5 kHz, a little overdrive), then through the air
// (the far away it is, the less treble) and the street (an echo off the house fronts that weighs more the farther it is).
// The Doppler shift rides on the detune of the tone, so it bends the whole sweep.
const SW = {
  // name: [low Hz, high Hz, period s, shape(t 0..1) -> 0..1]
  wail: [620, 1380, 4.2, (t) => (t < 0.42 ? Math.sin(t / 0.42 * Math.PI / 2) ** 1.4 : Math.cos((t - 0.42) / 0.58 * Math.PI / 2) ** 1.25)],
  yelp: [640, 1460, 0.34, (t) => (t < 0.8 ? Math.sin(t / 0.8 * Math.PI / 2) ** 0.9 : 1 - (t - 0.8) / 0.2)],
  wailA: [700, 1500, 3.2, (t) => (t < 0.45 ? Math.sin(t / 0.45 * Math.PI / 2) ** 1.3 : Math.cos((t - 0.45) / 0.55 * Math.PI / 2) ** 1.2)],
  yelpA: [720, 1560, 0.28, (t) => (t < 0.78 ? Math.sin(t / 0.78 * Math.PI / 2) : 1 - (t - 0.78) / 0.22)],
  hilo: [440, 588, 1.4, (t) => 0.5 + 0.5 * Math.tanh(Math.sin(2 * Math.PI * t) * 14) / Math.tanh(14)],
};
// what each kind plays far away / on a chase or close by
const KINDS = { police: ['wail', 'yelp'], ambulance: ['wailA', 'yelpA'], firetruck: ['hilo', 'hilo'] };

export class Sirens {
  constructor() {
    this.enabled = true; this.ctx = null; this.voices = new Map(); this.t = 0; this.waves = {}; this.camP = null; this.camV = [0, 0];
    const wake = () => {
      if (!this.ctx) {
        try {
          const AC = window.AudioContext || window.webkitAudioContext; const c = this.ctx = new AC();
          this.master = c.createGain(); this.master.gain.value = 0.5;
          const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
          this.master.connect(comp); comp.connect(c.destination);
          // the street: a short stereo reverb, its tail darker than its start
          const n = Math.floor(c.sampleRate * 1.7), ir = c.createBuffer(2, n, c.sampleRate);
          for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n, w = Math.random() * 2 - 1; lp += (w - lp) * (0.5 - 0.42 * t); d[i] = lp * Math.pow(1 - t, 3.2) * (i < c.sampleRate * 0.012 ? 0 : 1) * (Math.random() < 0.0015 && t < 0.25 ? 4 : 1); } }
          this.verb = c.createConvolver(); this.verb.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.55; this.verb.connect(wet); wet.connect(this.master);
        } catch { this.ctx = null; }
      } else if (this.ctx.state === 'suspended') this.ctx.resume();
    };
    window.addEventListener('pointerdown', wake, { passive: true }); window.addEventListener('keydown', wake);
  }
  // the sweep of a pattern as a periodic wave from -1 to 1 (its Fourier series, first 48 harmonics)
  wave(name) {
    if (this.waves[name]) return this.waves[name];
    const f = SW[name][3], N = 512, H = 48, re = new Float32Array(H + 1), im = new Float32Array(H + 1); let dc = 0;
    for (let i = 0; i < N; i++) dc += (f(i / N) * 2 - 1) / N;
    for (let k = 1; k <= H; k++) { let a = 0, b = 0; for (let i = 0; i < N; i++) { const t = i / N, v = f(t) * 2 - 1, w = 2 * Math.PI * k * t; a += v * Math.cos(w); b += v * Math.sin(w); } re[k] = 2 * a / N; im[k] = 2 * b / N; }
    return (this.waves[name] = { w: this.ctx.createPeriodicWave(re, im, { disableNormalization: true }), dc });   // (the wave has no constant part: dc goes on the base)
  }
  tone() {   // a square wave with its corners taken off, as a siren amplifier puts out
    if (this.toneW) return this.toneW; const H = 31, re = new Float32Array(H + 1), im = new Float32Array(H + 1);
    for (let k = 1; k <= H; k++) im[k] = (k % 2 ? 1 / k : 0.12 / k) * Math.exp(-k / 14);
    return (this.toneW = this.ctx.createPeriodicWave(re, im));
  }
  voice(kind) {
    const c = this.ctx, mk = (t, f, q, g) => { const b = c.createBiquadFilter(); b.type = t; b.frequency.value = f; if (q) b.Q.value = q; if (g !== undefined) b.gain.value = g; return b; };
    const osc = c.createOscillator(), osc2 = c.createOscillator(), lfo = c.createOscillator(), depth = c.createGain(), mix = c.createGain(), o2g = c.createGain();
    osc.setPeriodicWave(this.tone()); osc2.setPeriodicWave(this.tone()); osc2.detune.value = 9; o2g.gain.value = 0.55; mix.gain.value = 0.32;
    lfo.connect(depth); depth.connect(osc.frequency); depth.connect(osc2.frequency);
    osc.connect(mix); osc2.connect(o2g); o2g.connect(mix);
    // the horn: no bass, a throat resonance, a slight overdrive; then the air
    const hp = mk('highpass', 380, 0.8), pk1 = mk('peaking', 1650, 1.1, 7), pk2 = mk('peaking', 3100, 2.2, 3), sh = c.createWaveShaper();
    const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8); } sh.curve = curve; sh.oversample = '2x';
    const air = mk('lowpass', 6000, 0.6), gain = c.createGain(), send = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : null;
    gain.gain.value = 0; send.gain.value = 0;
    mix.connect(hp); hp.connect(pk1); pk1.connect(pk2); pk2.connect(sh); sh.connect(air); air.connect(gain);
    if (pan) { gain.connect(pan); pan.connect(this.master); } else gain.connect(this.master);
    air.connect(send); if (this.verb) send.connect(this.verb);
    osc.start(); osc2.start(); lfo.start();
    const v = { kind, osc, osc2, lfo, depth, gain, send, pan, air, seen: 0, mode: '' };
    return v;
  }
  setMode(v, name) {
    if (v.mode === name) return; v.mode = name; const [lo, hi, per] = SW[name], now = this.ctx.currentTime;
    const W = this.wave(name), f0 = (lo + hi) / 2 + W.dc * (hi - lo) / 2; v.lfo.setPeriodicWave(W.w); v.lfo.frequency.setValueAtTime(1 / per, now);
    v.osc.frequency.setValueAtTime(f0, now); v.osc2.frequency.setValueAtTime(f0, now); v.depth.gain.setValueAtTime((hi - lo) / 2, now);
  }
  // cars: the live vehicles of the traffic simulation; id(c): model name; cam: THREE camera
  update(dt, cars, id, cam, on) {
    if (!this.ctx || this.ctx.state !== 'running') return; this.t += dt; const now = this.ctx.currentTime, V = this.voices;
    // how fast the listener moves (for the Doppler shift)
    const cp = cam.position; if (this.camP && dt > 0) { const k = Math.min(1, dt * 4); this.camV[0] += ((cp.x - this.camP[0]) / dt - this.camV[0]) * k; this.camV[1] += ((cp.z - this.camP[1]) / dt - this.camV[1]) * k; } this.camP = [cp.x, cp.z];
    const near = [];
    if (this.enabled && on) for (const c of cars) { if (!c.live || !c.siren || !c.em) continue; const d = Math.hypot(c.x - cp.x, c.z - cp.z, cp.y * 0.5); if (d < 520) near.push([d, c]); }
    near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, 3);
    const e = cam.matrixWorld.elements, rx = e[0], rz = e[2];
    for (const [d, c] of near) {
      const m = id(c), kind = KINDS[m] ? m : 'police'; let v = V.get(c); if (!v || v.kind !== kind) { if (v) this.drop(v); v = this.voice(kind); V.set(c, v); }
      v.seen = this.t;
      // far off the long wail; on a chase, or close by in town, the quick yelp (with some hysteresis)
      const pat = KINDS[kind], fast = c.chase ? d < 160 : v.mode === pat[1] ? d < 70 : d < 45; this.setMode(v, pat[fast ? 1 : 0]);
      const ux = (c.x - cp.x) / (d || 1), uz = (c.z - cp.z) / (d || 1);
      const svx = c.manual ? (c.vx || 0) : Math.sin(c.yaw) * (c.v || 0), svz = c.manual ? (c.vz || 0) : Math.cos(c.yaw) * (c.v || 0);
      const toward = -(svx * ux + svz * uz), away = this.camV[0] * ux + this.camV[1] * uz, dop = 1200 * Math.log2(Math.max(0.5, (343 + Math.max(-60, Math.min(60, away))) / (343 - Math.max(-60, Math.min(60, toward)))));
      v.osc.detune.setTargetAtTime(dop, now, 0.06); v.osc2.detune.setTargetAtTime(dop + 9, now, 0.06);
      const g = 0.62 * Math.min(1, 22 / Math.max(6, d)) * Math.min(1, (520 - d) / 120);
      v.gain.gain.setTargetAtTime(g, now, 0.08); v.send.gain.setTargetAtTime(g * (0.35 + 0.9 * (1 - Math.exp(-d / 110))), now, 0.1);
      v.air.frequency.setTargetAtTime(1100 + 6400 * Math.exp(-d / 95), now, 0.1);
      if (v.pan) v.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, (ux * rx + uz * rz) * 0.85)), now, 0.08);
    }
    for (const [c, v] of V) if (v.seen !== this.t) { v.gain.gain.setTargetAtTime(0, now, 0.15); v.send.gain.setTargetAtTime(0, now, 0.3); if (this.t - v.seen > 1.6) { this.drop(v); V.delete(c); } }
  }
  // a pistol shot d m away: a hard crack with a short thump, then its echo off the houses
  shot(d = 30) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running' || d > 700) return; const c = this.ctx, now = c.currentTime;
    if (!this.noiseB) { const n = Math.floor(c.sampleRate * 0.4), b = c.createBuffer(1, n, c.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1; this.noiseB = b; }
    const g = 1.1 * Math.min(1, 14 / Math.max(4, d)), src = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), env = c.createGain(), send = c.createGain();
    src.buffer = this.noiseB; hp.type = 'highpass'; hp.frequency.value = 500; lp.type = 'lowpass'; lp.frequency.value = 900 + 7000 * Math.exp(-d / 80);
    env.gain.setValueAtTime(g, now); env.gain.exponentialRampToValueAtTime(g * 0.08, now + 0.05); env.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    src.connect(hp); hp.connect(lp); lp.connect(env); env.connect(this.master); send.gain.value = 0.9 + Math.min(1.5, d / 60); env.connect(send); if (this.verb) send.connect(this.verb);
    const o = c.createOscillator(), og = c.createGain(); o.frequency.setValueAtTime(120, now); o.frequency.exponentialRampToValueAtTime(45, now + 0.12); og.gain.setValueAtTime(g * 0.9, now); og.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.connect(og); og.connect(this.master); src.start(now); src.stop(now + 0.35); o.start(now); o.stop(now + 0.2);
  }
  drop(v) { try { v.osc.stop(); v.osc2.stop(); v.lfo.stop(); v.gain.disconnect(); v.send.disconnect(); } catch { /* already gone */ } }
  // an explosion: a deep boom with a rumble that dies away over two seconds and a crackle on top
  boom(k = 1) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.enabled) return;
    const n = Math.floor(c.sampleRate * 2.6), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / n, w = Math.random() * 2 - 1; lp += (w - lp) * 0.06; d[i] = (lp * 3.2 * Math.pow(1 - t, 1.6) + w * 0.35 * Math.pow(1 - t, 6)) * Math.min(1, i / 200); }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = Math.min(1, 0.7 * k);
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
  }
  // the far drone of a small plane's engine and propeller: level 0..1, dop the Doppler factor
  // (key: one drone per key - 'far' the plane passing over, 'own' the one you fly, louder and its pitch with the throttle)
  drone(level, dop = 1, key = 'far', max = 0.11) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (!this.drs) this.drs = {};
    this.dr = this.drs[key];
    if (!this.dr) {
      // the propeller's beat (am: 0.65 ± 0.35) comes before the level (g), so that at level 0 nothing is heard at all
      const o = c.createOscillator(), o2 = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), am = c.createGain(), lp = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth'; o2.type = 'sawtooth'; o.frequency.value = 92; o2.frequency.value = 92 * 1.012; lfo.frequency.value = 37; lg.gain.value = 0.35; am.gain.value = 0.65;
      lp.type = 'lowpass'; lp.frequency.value = 520; g.gain.value = 0;
      lfo.connect(lg); lg.connect(am.gain); o.connect(lp); o2.connect(lp); lp.connect(am); am.connect(g); g.connect(this.master);
      o.start(); o2.start(); lfo.start(); this.dr = this.drs[key] = { o, o2, lfo, g, lp };
    }
    const t = c.currentTime, v = this.enabled ? Math.min(1, level) * max : 0;
    this.dr.g.gain.setTargetAtTime(v, t, 0.4);
    this.dr.o.frequency.setTargetAtTime(92 * dop, t, 0.3); this.dr.o2.frequency.setTargetAtTime(92 * 1.012 * dop, t, 0.3); this.dr.lfo.frequency.setTargetAtTime(37 * dop, t, 0.3);
    this.dr.lp.frequency.setTargetAtTime(380 + 500 * level, t, 0.4);
  }
  // the nitro of a tuned car: a roar of the burning gas (looped noise through a band filter, rising with the boost) and a
  // bang as it lights; on 0..1
  nitro(on) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (!this.nos) {
      const n = Math.floor(c.sampleRate * 1.3), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); let lp = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; lp += (w - lp) * 0.22; d[i] = lp * 1.6 + w * 0.25; }
      const src = c.createBufferSource(), bp = c.createBiquadFilter(), lo = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; src.loop = true;
      bp.type = 'bandpass'; bp.frequency.value = 260; bp.Q.value = 0.7; lo.type = 'lowshelf'; lo.frequency.value = 160; lo.gain.value = 9; g.gain.value = 0;
      src.connect(bp); bp.connect(lo); lo.connect(g); g.connect(this.master); src.start(); this.nos = { g, bp, on: 0 };
    }
    const t = c.currentTime, v = this.enabled ? on : 0;
    if (v > 0.5 && this.nos.on <= 0.5) this.thud(5);
    this.nos.on = v; this.nos.g.gain.setTargetAtTime(v * 0.55, t, v ? 0.05 : 0.25); this.nos.bp.frequency.setTargetAtTime(v ? 420 : 200, t, 0.6);
  }
  // a car going into water: a heavy splash (k 0..1.5)
  splash(k = 1) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.enabled) return;
    const n = Math.floor(c.sampleRate * 1.4), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / n, w = Math.random() * 2 - 1; lp += (w - lp) * 0.3; d[i] = (lp * 1.4 * Math.pow(1 - t, 2.2) + w * 0.5 * Math.pow(1 - t, 5)) * Math.min(1, i / 120); }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 1800; g.gain.value = Math.min(0.9, 0.35 + k * 0.35);
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
  }
  // glass breaking: a sharp burst and tinkles (k 0..1)
  glass(k = 1) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.enabled) return;
    const n = Math.floor(c.sampleRate * 0.7), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { const t = i / c.sampleRate; d[i] = (Math.random() * 2 - 1) * (Math.exp(-t * 30) + (Math.random() < 0.004 ? 0.8 : 0) * Math.exp(-t * 4)); }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; f.type = 'highpass'; f.frequency.value = 2500; g.gain.value = 0.35 * k;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
  }
  // tyres screeching (the car one drives sliding, braking hard, spinning its wheels): k 0..1
  screech(k) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (!this.scr) {
      const n = Math.floor(c.sampleRate * 1.1), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource(), bp = c.createBiquadFilter(), bp2 = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; src.loop = true;
      bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 9; bp2.type = 'bandpass'; bp2.frequency.value = 2300; bp2.Q.value = 6; g.gain.value = 0;
      src.connect(bp); src.connect(bp2); bp.connect(g); bp2.connect(g); g.connect(this.master); src.start(); this.scr = { g, bp, bp2 };
    }
    const t = c.currentTime, v = this.enabled ? Math.min(1, k) : 0;
    this.scr.g.gain.setTargetAtTime(v * 0.5, t, v ? 0.04 : 0.12); this.scr.bp.frequency.setTargetAtTime(1300 + 500 * v + 120 * Math.sin(t * 9), t, 0.05);
  }
  // the thud of a crash: a short burst of noise through a low filter, louder for a harder blow (k: metres per second)
  thud(k) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.enabled) return;
    const n = Math.floor(c.sampleRate * 0.45), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4);
    const src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; lp.type = 'lowpass'; lp.frequency.value = 420 + Math.min(900, k * 60); g.gain.value = Math.min(0.9, 0.12 + k * 0.05);
    src.connect(lp); lp.connect(g); g.connect(this.master); src.start();
  }
}
