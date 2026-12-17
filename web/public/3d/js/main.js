import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
// The last step of the picture, the way games finish theirs: a little sharpening, a gentle S-curve on the brightness, more
// colour in the dull colours (not in the bright ones), shade a touch cool and light a touch warm, a faint vignette.
// It works on the finished, display-ready picture (after OutputPass).
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 760) }, uAmt: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */`uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uAmt; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 b = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.)).rgb + texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.)).rgb + texture2D(tDiffuse, vUv + vec2(0., uTexel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0., uTexel.y)).rgb;
      c = max(c + (c - b * 0.25) * 0.3 * uAmt, 0.);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float l2 = mix(l, l * l * (3. - 2. * l), 0.2 * uAmt); c *= l2 / max(l, 1e-4);
      float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); c = mix(vec3(l2), c, 1. + 0.16 * uAmt * (1. - clamp(sat * 2., 0., 1.)));
      c *= mix(vec3(1.), mix(vec3(0.975, 0.99, 1.03), vec3(1.03, 1.0, 0.965), smoothstep(0.15, 0.75, l2)), uAmt);
      vec2 d = vUv - 0.5; c *= 1. - 0.16 * uAmt * smoothstep(0.25, 0.9, dot(d, d) * 2.2);
      gl_FragColor = vec4(c, 1.);
    }`,
};
import { AOPass } from './ao.js';
import { buildBuildings, buildBuildingMesh, buildAreas, buildRoads, buildRails, buildTrees, buildLamps, buildStructures, buildBayLines, dec, AREA_COUNT, ORDER } from './city.js';
import { loadCityData, applyCityData } from './citydata.js';
import { Closures } from './closures.js';
import { ContainerMarks } from './containermarks.js';
import { buildSigns, priorityPoints } from './signs.js';
import { fixSigns } from './signfix.js';
import { clearRoadTrees } from './roadtrees.js';
import { buildParkPads } from './parkpads.js';
import { buildLampProps } from './lampprops.js';
import { Environment, WEATHER, climateWeather, temperatureAt, applySeason } from './env.js';
import { RealWeather } from './realweather.js';
import { utcToPrague, pragueToUtc, dayOfYear } from './astro.js';
import { Graph, Birds, Trains } from './life.js';
import { Traffic, Parked, People, LiveBuses, DepotBuses, Plane, Overflight } from './actors.js';
import { LiveTransit } from './live.js';
import { activity, signalPlan, roundaboutRings, crossingAxes, estateZones, treeGrid, Props } from './sim.js';
import { walkAroundRings } from './roundabout.js';
import { alignBenches } from './benchrows.js';
import { buildFenceProps } from './fenceprops.js';
import { Controls } from './controls.js';
import { Ortho } from './ortho.js';
import { foliageTexture, needleTexture, detailTexture } from './textures.js';
import { buildFurniture } from './furniture.js';
import { buildPhotoFacades } from './photos.js';
import { VEHICLE_MATS, loadCarPack } from './vehicles.js';
import { drawMinimap, mapData } from './minimap.js';
import { Radar } from './radar.js';
import { buildDetails, buildFences, buildEaves } from './details.js';
import { buildGrass } from './grass.js';
import { buildGallery } from './gallery.js';
import { WaterLife } from './waterlife.js';
import { Wildlife } from './wildlife.js';
import { Sirens } from './sound.js';
import { FX } from './fx.js';
import { Police } from './police.js';
import { Game, HOSPITAL, STATION } from './gta.js';
import { Crew } from './crew.js';
import { TouchUI, touchDevice } from './touch.js';
import { Humans } from './humans.js';
import { Timetable } from './transit.js';
import { buildBoundaries } from './boundary.js';
import { loadPanels } from './panels.js';
import { Facade3D } from './facade3d.js';
import { Chute } from './parachute.js';
import { NitroFX, nitroTxt } from './nitro.js';
import { SkidMarks } from './skid.js';
import { Surface } from './surface.js';
import { BulletMarks } from './holes.js';
import { initTerrain, T, G as GY, setLift, setCloud, tessellate, terrainInfo, deckAt } from './terrain.js';
import { loadPBR, loadWalls, wallUniforms, LAYERS } from './pbr.js';

const $ = (id) => document.getElementById(id);
const ldBar = $('ldBar'), ldStep = $('ldStep');
const step = (t, p) => { ldStep.textContent = t; if (p != null) ldBar.style.width = (p * 100).toFixed(1) + '%'; };
const frame = () => new Promise(r => requestAnimationFrame(() => r()));

// ---------------------------------------------------------------- persistent prefs (best effort)
const store = {
  get(k, d) { try { const v = localStorage.getItem('karvina3d.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('karvina3d.' + k, JSON.stringify(v)); } catch { } },
};

// ---------------------------------------------------------------- renderer / scene
const canvas = $('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
} catch (e) {
  $('ldErr').textContent = 'V tomto prohlížeči není dostupné WebGL, takže 3D město nelze zobrazit.';
  throw e;
}
// a neutral curve keeps the aerial photo's own colours; the filmic one washed everything out to pastel
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 32000);
camera.position.set(-260, 260, 520);

const U = {
  uTime: { value: 0 }, uSnow: { value: 0 }, uWet: { value: 0 }, uNight: { value: 0 }, uLit: { value: 0 }, uLampOn: { value: 0 }, uShopOpen: { value: 1 },
  uPool: { value: 0 }, uGreen: { value: 1 }, uDetail: { value: null }, uLeaf: { value: 1 },
  uTexD: { value: (() => { const t = new THREE.DataArrayTexture(new Uint8Array(4 * 12).fill(128), 1, 1, 12); t.needsUpdate = true; return t; })() },
  uTexN: { value: (() => { const t = new THREE.DataArrayTexture(new Uint8Array(4 * 12).fill(128), 1, 1, 12); t.needsUpdate = true; return t; })() },
  uTexAvg: { value: Array.from({ length: 12 }, () => new THREE.Color(0.2, 0.2, 0.2)) }, uTexOn: { value: 0 }, uAutumn: { value: 0 }, uLeafCol: { value: new THREE.Color('#4e7a2c') }, uBloom: { value: 0 }, uWind: { value: 0.2 },
  uPal: { value: Array.from({ length: AREA_COUNT }, () => new THREE.Color()) }, uSeason: { value: 0 }, uMaskPass: { value: 0 },
  uIce: { value: 0 }, uRain: { value: 0 }, uSunVis: { value: 1 }, uAmb: { value: 1 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uSkyZen: { value: new THREE.Color() }, uSkyHor: { value: new THREE.Color() },
};

// ---------------------------------------------------------------- quality
const QUALITY = {
  low: { win3d: 40, pr: 1, shadow: 0, bloom: false, treeNear: 300, treeFar: 2600, treeFrac: 0.55, cars: 0.6, peds: 0.5 },
  medium: { win3d: 70, pr: 1.5, shadow: 2048, bloom: true, ao: true, treeNear: 550, treeFar: 4500, treeFrac: 0.85, cars: 0.85, peds: 0.8 },
  high: { win3d: 100, pr: 2, shadow: 4096, bloom: true, ao: true, treeNear: 850, treeFar: 7000, treeFrac: 1, cars: 1, peds: 1 },
};
const isMobile = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
const S = {
  quality: (q => QUALITY[q] ? q : (isMobile ? 'low' : 'high'))(store.get('quality2', isMobile ? 'low' : 'high')),
  timeScale: 1, paused: false,
  simUtc: Date.now(),
  weatherMode: 'auto', snowMode: 'auto', snowManual: 0,
  cars: store.get('cars', 1), peds: store.get('peds', 1), birds: store.get('birds', 1),
  trains: true, labels: false,       // (no names of places, buildings or parts of the town over the map: the user's wish)
  cityLine: store.get('cityLine', true), closures: store.get('closures', true), binMarks: store.get('binMarks', false), parts: store.get('parts', false), vlabels: store.get('vlabels', false), stats: false, live: store.get('live', true), realtime: true,
};

let composer, bloomPass, aoPass, gradePass;
// A mesh that covers the whole town costs its every triangle in every frame, wherever one looks. Cut into squares (only
// its index: the squares share the vertices), the parts outside the view are not drawn at all. The mesh itself stays
// in place (its geometry is still used for the grass masks) but is taken out of all layers, so only the squares draw.
const farParts = [];       // squares that are not worth drawing far away: { mesh, x0, z0, x1, z1, d }
function chunkMesh(mesh, cell = 900, farD = 0) {
  const g = mesh && mesh.geometry; if (!g || !g.attributes.position || mesh.isInstancedMesh) return 0;
  const P = g.attributes.position.array, idx = g.index ? g.index.array : null, T = Math.floor((idx ? idx.length : g.attributes.position.count) / 3); if (T < 60000) return 0;
  const key = new Int32Array(T), cells = new Map();
  for (let t = 0; t < T; t++) { const a = idx ? idx[3 * t] : 3 * t, b = idx ? idx[3 * t + 1] : 3 * t + 1, c = idx ? idx[3 * t + 2] : 3 * t + 2;
    const k = (Math.floor((P[3 * a] + P[3 * b] + P[3 * c]) / 3 / cell) + 512) * 1024 + Math.floor((P[3 * a + 2] + P[3 * b + 2] + P[3 * c + 2]) / 3 / cell) + 512; key[t] = k; const C = cells.get(k); if (C) C.n += 3; else cells.set(k, { n: 3, arr: null, w: 0, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 }); }
  for (const C of cells.values()) C.arr = new Uint32Array(C.n);
  for (let t = 0; t < T; t++) { const C = cells.get(key[t]); for (let j = 0; j < 3; j++) { const v = idx ? idx[3 * t + j] : 3 * t + j; C.arr[C.w++] = v; const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2]; if (x < C.x0) C.x0 = x; if (x > C.x1) C.x1 = x; if (y < C.y0) C.y0 = y; if (y > C.y1) C.y1 = y; if (z < C.z0) C.z0 = z; if (z > C.z1) C.z1 = z; } }
  for (const C of cells.values()) {
    const cg = new THREE.BufferGeometry(); for (const name in g.attributes) cg.setAttribute(name, g.attributes[name]); cg.setIndex(new THREE.BufferAttribute(C.arr, 1));
    // (heights are over the ground, which the shader adds: room for the relief above and below)
    cg.boundingSphere = new THREE.Sphere(new THREE.Vector3((C.x0 + C.x1) / 2, (C.y0 + C.y1) / 2, (C.z0 + C.z1) / 2), Math.hypot((C.x1 - C.x0) / 2, (C.z1 - C.z0) / 2, (C.y1 - C.y0) / 2 + 130));
    const part = new THREE.Mesh(cg, mesh.material); part.renderOrder = mesh.renderOrder; part.receiveShadow = mesh.receiveShadow; part.castShadow = mesh.castShadow; if (mesh.customDepthMaterial) part.customDepthMaterial = mesh.customDepthMaterial; part.userData.part = true; mesh.add(part);
    if (farD) farParts.push({ mesh: part, x0: C.x0, z0: C.z0, x1: C.x1, z1: C.z1, d: farD });
  }
  mesh.layers.disableAll();
  return cells.size;
}
// The same for a town-wide InstancedMesh (lamps, their pools of light): one mesh per square, each culled on its own.
// (farD: drawn only nearer than that; with inv, only farther - the plain stand-in for the detailed one)
function chunkInstanced(mesh, cell = 700, lift = 140, farD = 0, inv = false, shadowD = 0) {
  if (!mesh || !mesh.isInstancedMesh || mesh.count < (farD ? 1 : 2000)) return 0;
  const n = mesh.count, M = mesh.instanceMatrix.array, cells = new Map();
  const slotPart = (mesh.userData.part = new Array(n)), slotAt = (mesh.userData.at = new Int32Array(n));        // (original instance -> its square's mesh and place in it: a lamp that is knocked over is changed there)
  for (let i = 0; i < n; i++) { const k = (Math.floor(M[16 * i + 12] / cell) + 512) * 1024 + Math.floor(M[16 * i + 14] / cell) + 512; let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(i); }
  const grp = new THREE.Group(); grp.name = (mesh.material && mesh.material.name || 'inst') + '-squares'; grp.renderOrder = mesh.renderOrder;
  for (const ids of cells.values()) {
    const part = new THREE.InstancedMesh(mesh.geometry, mesh.material, ids.length); part.renderOrder = mesh.renderOrder; part.castShadow = mesh.castShadow; part.receiveShadow = mesh.receiveShadow;
    ids.forEach((i, j) => { slotPart[i] = part; slotAt[i] = j; part.instanceMatrix.array.set(M.subarray(16 * i, 16 * i + 16), 16 * j); if (mesh.instanceColor) part.instanceColor = part.instanceColor || new THREE.InstancedBufferAttribute(new Float32Array(ids.length * 3), 3); if (mesh.instanceColor) part.instanceColor.array.set(mesh.instanceColor.array.subarray(3 * i, 3 * i + 3), 3 * j); });
    part.computeBoundingSphere(); part.boundingSphere.radius += lift;          // (the shader sets them down on the ground)
    part.frustumCulled = true; grp.add(part);
    if (farD) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const i of ids) { const x = M[16 * i + 12], z = M[16 * i + 14]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } farParts.push({ mesh: part, x0, z0, x1, z1, d: farD, inv, shadowD }); }
  }
  mesh.add(grp); mesh.layers.disableAll(); mesh.frustumCulled = false; return cells.size;
}
function farCull(cam) {
  for (const p of farParts) { const dx = Math.max(p.x0 - cam.x, 0, cam.x - p.x1), dz = Math.max(p.z0 - cam.z, 0, cam.z - p.z1), dd = Math.hypot(dx, dz, cam.y * 0.7), near = dd < p.d; p.mesh.visible = p.inv ? !near : near; if (p.shadowD) p.mesh.castShadow = dd < Math.min(p.shadowD, ((env && env.shadowRange) || 1e9) + 50); }      // (no further than the shadows reach)
}
// How built-up the ground is, in cells of 25 m over the town, read off the building list: R the share of the ground covered by
// family houses (and sheds), G by blocks of flats, B by everything else (shops, offices, churches, works), within some 60 m. The ground without an aerial photo uses it to
// tell gardens from housing estates and from the paved heart of the town (city.js, grass.js).
U.uLandDens = { value: null }; U.uLandBox = { value: new THREE.Vector4(0, 0, 1, 1) };
function landDensity(B, bounds) {
  const C = 25, b = bounds || [-7000, -5000, 5200, 9000], x0 = b[0] - 200, z0 = b[1] - 200, w = Math.ceil((b[2] - b[0] + 400) / C), h = Math.ceil((b[3] - b[1] + 400) / C);
  const H = new Float32Array(w * h), F = new Float32Array(w * h), O = new Float32Array(w * h);
  for (let i = 0; i < B.kind.length; i++) { const o = B.obb[i], gx = Math.floor((o[0] / 10 - x0) / C), gz = Math.floor((o[1] / 10 - z0) / C); if (gx < 0 || gz < 0 || gx >= w || gz >= h) continue; const a = 4 * (o[2] / 10) * (o[3] / 10), k = B.kind[i]; ((k === 0 || k === 4) ? H : k === 1 ? F : O)[gz * w + gx] += a; }
  const data = new Uint8Array(w * h * 4), R = 2, win = (2 * R + 1) ** 2 * C * C;
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) { let sh = 0, sf = 0, so = 0; for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= w || zz >= h) continue; const q = zz * w + xx; sh += H[q]; sf += F[q]; so += O[q]; }
    const k = 4 * (z * w + x); data[k] = Math.min(255, Math.round(sh / win * 4 * 255)); data[k + 1] = Math.min(255, Math.round(sf / win * 2 * 255)); data[k + 2] = Math.min(255, Math.round(so / win * 2 * 255)); data[k + 3] = 255; }
  const t = new THREE.DataTexture(data, w, h); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  U.uLandDens.value = t; U.uLandBox.value.set(x0, z0, w * C, h * C);
}
// ---- Frame rate first. When frames come slowly the picture is drawn with fewer pixels, step by step, and with more
// again when there is room. (dynScale: share of the resolution the chosen quality asks for.)
let dynScale = 1, dynT = 0, dynN = 0, dynSlow = 0, dynFast = 0, dynLowRun = 0, dynHighRun = 0, dynHold = 6, dynUpAt = -1e9, dynUpBlock = 0, dynBlockFor = 60;
function basePixelRatio() { return Math.min(window.devicePixelRatio || 1, QUALITY[S.quality].pr); }
function applyPixelRatio() {
  const pr = basePixelRatio() * dynScale; renderer.setPixelRatio(pr);
  // (on a dense screen two samples per pixel smooth the edges as well as four do on a coarse one)
  if (composer) { const s = pr >= 1.75 ? 2 : 4; for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt && rt.samples !== s) { rt.samples = s; rt.dispose(); } }
  resize();
}
function dynRes(real, now) {
  if (real > 2 || document.hidden) { dynT = 0; dynN = 0; dynSlow = 0; dynFast = 0; return; }            // (a pause, another tab: no measure)
  // by the share of slow and of fast frames in a second and a half, so that one long frame (a texture, a shader) does not count
  dynT += real; dynN++; if (real > 1 / 42) dynSlow++; else if (real < 1 / 57) dynFast++; dynHold -= real; if (dynT < 1.5) return;
  const low = dynSlow > dynN * 0.6, high = dynFast > dynN * 0.9; dynT = 0; dynN = 0; dynSlow = 0; dynFast = 0;
  dynLowRun = low ? dynLowRun + 1 : 0; dynHighRun = high ? dynHighRun + 1 : 0; if (dynHold > 0) return;
  const floor = basePixelRatio() >= 1.5 ? 0.5 : 0.75;                           // (never coarser than about one pixel per screen point; on a coarse screen three quarters of that)
  if (dynLowRun >= 2 && dynScale > floor + 0.01) {
    dynScale = Math.max(floor, dynScale * 0.85); dynHold = 2; dynLowRun = 0; applyPixelRatio();
    if (now - dynUpAt < 15000) { dynUpBlock = now + dynBlockFor * 1000; dynBlockFor = Math.min(600, dynBlockFor * 2); }      // it had just gone up and could not hold it: leave it be for a while
  } else if (dynHighRun >= 3 && dynScale < 1 && now > dynUpBlock) { dynScale = Math.min(1, dynScale / 0.85); dynHold = 3; dynHighRun = 0; dynUpAt = now; applyPixelRatio(); }
}
const _pv = new THREE.Matrix4();
// how far from the camera the windows are real geometry (facade3d.js)
function facadeRadius() { return Math.min(QUALITY[S.quality].win3d || 0, touchDevice() ? 40 : 1e9); }
function applyQuality() {
  const q = QUALITY[S.quality];
  if (city && city.f3d) city.f3d.setRadius(facadeRadius());
  dynScale = 1; dynHold = 6; dynUpBlock = 0; dynBlockFor = 60; renderer.setPixelRatio(basePixelRatio());
  if (env) {
    env.shadowsOn = q.shadow > 0;
    if (q.shadow) { env.sun.shadow.mapSize.set(q.shadow, q.shadow); if (env.sun.shadow.map) { env.sun.shadow.map.dispose(); env.sun.shadow.map = null; } }
  }
  renderer.shadowMap.enabled = q.shadow > 0;
  scene.traverse(o => { if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach(x => x.needsUpdate = true); } });
  applyPixelRatio();
  document.querySelectorAll('#quality .chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.q === S.quality)));
  store.set('quality2', S.quality);
  if (ortho && AERIAL) ortho.setQuality(S.quality);
  if (aoPass) aoPass.enabled = !!q.ao;
  if (gradePass) gradePass.enabled = S.quality !== 'low';
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  if (gradePass) { const pr = renderer.getPixelRatio(); gradePass.uniforms.uTexel.value.set(1 / (w * pr), 1 / (h * pr)); gradePass.uniforms.uAmt.value = pr > 1.5 ? 0.8 : 1; }
}
window.addEventListener('resize', resize);

// ---------------------------------------------------------------- data loading
// binary data shipped inside a lossless greyscale PNG (bin2png.py): parse chunks, inflate, drop row filters
async function unwrapPng(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf); let p = 8, W = 0, H = 0; const idat = [];
  while (p < u8.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...u8.subarray(p + 4, p + 8));
    if (type === 'IHDR') { W = dv.getUint32(p + 8); H = dv.getUint32(p + 12); }
    else if (type === 'IDAT') idat.push(u8.subarray(p + 8, p + 8 + len));
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const out = new Uint8Array(W * H);
  for (let r = 0; r < H; r++) out.set(raw.subarray(r * (W + 1) + 1, (r + 1) * (W + 1)), r * W);
  const n = new DataView(out.buffer).getUint32(0, true);
  return out.slice(4, 4 + n).buffer;
}
async function loadJSON(name, onBytes) {
  const res = await fetch('data/' + name);
  if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
  if (!res.body || !res.body.getReader) return res.json();
  const reader = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onBytes(value.length); }
  const all = new Uint8Array(got); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(all));
}

const AERIAL = false;
let env, city = {}, traffic, peds, birds, trains, controls, meta, bIndex, bGrid, ortho, orthoOK = false;
const files = { 'meta.json': 0.02, 'buildings.json': 1.3, 'roads.json': 0.35, 'areas.json': 0.4, 'nature.json': 2.7, 'graphs.json': 0.65, 'furniture.json': 0.13 };
const totalMB = Object.values(files).reduce((a, b) => a + b, 0);

async function init() {
  resize();
  let loaded = 0;
  const onBytes = (n) => { loaded += n; step('Načítám mapová data', Math.min(0.45, loaded / (totalMB * 1e6) * 0.45)); };
  const tex = { foliage: foliageTexture(), needles: needleTexture(), detail: detailTexture() };
  U.uDetail.value = tex.detail;
  ortho = new Ortho(renderer, U, S.quality);
  // No aerial photograph: the ground, the roofs and the grass are drawn from the map's land use with textures of our own
  // (city.js). The photo layer stays loadable for comparison (AERIAL), but it is not fetched.
  const orthoReady = AERIAL ? ortho.init() : Promise.resolve(false);
  const pbrReady = loadPBR(U, S.quality === 'low' ? 512 : 1024);
  wallUniforms(U); const wallsReady = S.quality === 'low' ? null : loadWalls(U);
  const panels = loadPanels(U, Math.min(8, renderer.capabilities.getMaxAnisotropy()));          // photographed façades for the blocks of flats
  const placesReady = fetch('data/places.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const transitReady = fetch('data/transit.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const boundsReady = fetch('data/boundaries.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const cityReady = loadCityData();                 // the city's own data (lamps, parking places, container stands): optional
  const carsReady = loadCarPack(S.quality === 'low' || touchDevice());          // (the imported cars: before any traffic or parked car is made)
  try { const r = await fetch('data/terrain.png'); initTerrain(r.ok ? await unwrapPng(await r.arrayBuffer()) : null); } catch { initTerrain(null); }
  const [m, B, R, A, N, G, F] = await Promise.all(Object.keys(files).map(f => loadJSON(f, onBytes)));
  meta = m; const places = await placesReady;
  const gDrive = new Graph(G.drive, 'drive');       // (made here: the trees and the signs are put right by the roads before they are built)
  const cityInfo = applyCityData(await cityReady, N, F); if (cityInfo) { console.info('city data', cityInfo); $('cityCredit').hidden = false; }
  step('Načítám letecké snímky', 0.46);
  orthoOK = await orthoReady;
  step('Připravuji textury povrchů', 0.465);
  city.pbr = await pbrReady;
  city.tex = tex;
  step('Rozkládám plochy a vodu', 0.47); await frame();
  landDensity(B, m.bounds);
  city.areas = buildAreas(A, U, R.water, m.bounds);
  scene.add(city.areas.ground, city.areas.landMesh, city.areas.waterMesh);
  step('Dláždím ulice', 0.52); await frame();
  city.roads = buildRoads(R.roads, U);
  scene.add(city.roads.flatMesh, city.roads.bridgeMesh, city.roads.structMesh, city.roads.kerbMesh);
  city.rails = buildRails(R.rails, R.water, U);
  scene.add(city.rails.mesh, city.rails.bmesh, city.rails.smesh, city.rails.wmesh);
  step(`Stavím ${B.h.length.toLocaleString('cs')} budov`, 0.58); await frame();
  try {
    const r = await fetch('data/bmesh.png'); if (!r.ok) throw 0;
    city.b = buildBuildingMesh(await unwrapPng(await r.arrayBuffer()), U, B, A);
  } catch (err) { console.error('measured buildings failed', err); city.b = buildBuildings(B, U, p => ldBar.style.width = ((0.58 + p * 0.17) * 100) + '%'); }
  scene.add(city.b.group);
  bIndex = city.b.index; buildGrid();
  buildPhotoFacades(bIndex, city.b.group, U, (x, z) => T(x, z)).then((g) => { if (g) { city.photos = g; scene.add(g); } });
  await panels.meta;                // the balconies go by the photographed façades
  if (city.b.walls) { try { const t0 = performance.now(); city.eaves = buildEaves(city.b.roofEdges, city.b.roofAt, city.b.material, city.b.roofCol); city.b.roofEdges = null; scene.add(city.eaves); city.eaves.userData.ms = Math.round(performance.now() - t0); } catch (err) { console.error('eaves failed', err); } }
  if (city.b.walls) { const t0 = performance.now(); city.details = buildDetails(city.b.walls, city.b.roofAt, (x, z) => heightAt(x, z) > 0); scene.add(city.details); city.details.userData.ms = Math.round(performance.now() - t0); city.b.walls = null; }
  try { const t0 = performance.now(); city.f3d = new Facade3D(scene, city.b.group, U, { radius: facadeRadius(), groundAt: (x, z) => T(x, z) }); city.f3d.stats.init = Math.round(performance.now() - t0); } catch (e) { console.warn('3-D windows failed', e); city.f3d = null; }
  step(`Sázím ${(N.trees.length / 4).toLocaleString('cs')} stromů`, 0.77); await frame();
  try { console.info('trees on roads ' + JSON.stringify(clearRoadTrees(N, gDrive))); } catch (err) { console.error('road trees failed', err); }      // (roadtrees.js)
  city.trees = buildTrees(N.trees, U, city.tex, N.crowns);
  scene.add(city.trees.group);
  step('Rozsvěcuji pouliční lampy', 0.84); await frame();
  city.lamps = buildLamps(N.lamps, U, N.lampMeta);
  scene.add(city.lamps.mesh, city.lamps.lo, city.lamps.lantern, city.lamps.pools);
  // lamps in squares: in full up to 300 m (with shadows to 200 m), the plain shape beyond (both from the same squares, so they swap cleanly)
  try { city.lampSquares = chunkInstanced(city.lamps.mesh, 400, 140, 300, false, 200) + chunkInstanced(city.lamps.lo, 400, 140, 300, true) + chunkInstanced(city.lamps.lantern, 400, 140, 900, false, 200) + chunkInstanced(city.lamps.pools); } catch (err) { console.error('lamp squares failed', err); }
  city.structures = buildStructures(N.structures, R.power, U);
  scene.add(city.structures);
  const shared = { inside: (x, z) => heightAt(x, z) > 0, ground: GY, deck: (x, z, rel) => { const g = T(x, z), d = deckAt(x, z, g + rel); return d === undefined ? undefined : d - g; }, places: places || undefined, bounds: m.bounds };
  shared.plan = signalPlan(gDrive, F);
  const wr = walkAroundRings(G.walk, roundaboutRings(gDrive), dec); console.info('roundabouts', wr.rings, 'footways dropped', wr.dropped);      // (nobody walks over a roundabout: roundabout.js)
  const gWalk = new Graph(wr.graph, 'walk');
  console.info('benches', alignBenches(F, [gWalk, gDrive], shared.inside));      // (benches along the paths, in rows: benchrows.js; before anything reads F.benches)
  // the register's signs: the plates that face away from their traffic are turned, the posts that stand in the carriageway are moved to its edge (signfix.js)
  if (F.citySigns) { try { console.info('signs fixed ' + JSON.stringify(fixSigns(F.citySigns, gDrive))); F.cityPriority = priorityPoints(F.citySigns); } catch (err) { console.error('sign fix failed', err); } }
  city.furniture = buildFurniture(F, U, shared.plan, places, shared.inside, gDrive, crossingAxes(F, gWalk), B); scene.add(city.furniture);
  // the city's traffic signs on their posts (data/city/signs.json)
  if (F.citySigns) { try { city.signs = buildSigns(F.citySigns, { texts: !touchDevice() }); scene.add(city.signs); for (const p of city.signs.userData.parts) farParts.push(p); console.info('signs ' + JSON.stringify(city.signs.userData.counts)); } catch (err) { console.error('signs failed', err); } }
  for (const o of city.furniture.children) if (o.userData.farD && o.userData.box) { const b = o.userData.box; farParts.push({ mesh: o, x0: b.center.x - b.radius, z0: b.center.z - b.radius, x1: b.center.x + b.radius, z1: b.center.z + b.radius, d: o.userData.farD }); }
  // what the driven car can run into: tree trunks (they stop it), signs, lights and bins (they fall)
  try { shared.trees = treeGrid(N.trees); shared.props = new Props(); for (const k of city.furniture.userData.knock || []) shared.props.add(k); } catch (err) { console.error('props failed', err); }
  // what the driven car does to the lamps and the city's signs: tall lamps stop it like trees, light lamps and the signs fall (lampprops.js, signs.js)
  try {
    if (city.lamps && shared.props) { city.lampProps = buildLampProps(city.lamps, N); shared.solid = city.lampProps.solid; for (const k of city.lampProps.knock) shared.props.add(k); }
    if (city.signs && shared.props) for (const k of city.signs.userData.knock || []) shared.props.add(k);
  } catch (err) { console.error('lamp and sign physics failed', err); }
  // flat layers (roads, markings, rail beds) get enough vertices to lie on the relief
  scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry.index && o.material && !o.material.isShaderMaterial && o.material.defines && o.material.defines.GROUND_LAYER && !(o.parent && o.parent.name === 'ground') && o !== city.areas.landMesh) o.geometry = tessellate(o.geometry, 7); });
  // the exact boundary of the city (shown) and the borders of its parts (hidden until asked for)
  // a mark on every container stand of the city (chip "Kontejnery"; data/city/containers.json)
  try { if (F.cityBins) { binMarks = new ContainerMarks({ scene, data: F.cityBins, ground: GY, labelsEl: $('binLabels'), renderer }); binMarks.setEnabled(S.binMarks); } } catch (err) { console.error('container marks failed', err); }
  // road closures (NDIC, as the city's map portal shows them): tape, barriers, labels and a list; the page does not depend on them
  try {
    closures = new Closures({ scene, ground: GY, now: () => S.simUtc });
    closures.setEnabled(S.closures); closures.load('live/closures');
  } catch (err) { console.error('closures failed', err); }
  { const BD = await boundsReady; if (BD) { bounds = buildBoundaries(BD); bounds.city.visible = S.cityLine; bounds.parts.visible = S.parts; scene.add(bounds.group); } }
  try { city.pads = buildParkPads(F.parked, A, U); scene.add(city.pads); for (const p of city.pads.userData.parts) farParts.push(p); console.info('parking pads ' + city.pads.userData.pads + ' of ' + F.parked.length / 4 + ' places'); } catch (err) { console.error('parking pads failed', err); }      // (parkpads.js)
  if (S.quality !== 'low') { city.grass = buildGrass(U, renderer, [city.roads.flatMesh, city.roads.kerbMesh, city.rails.mesh, city.areas.waterMesh, city.rails.wmesh, ...(city.pads ? city.pads.children : [])], S.quality === 'high' ? 90000 : 45000, city.areas.landMesh); scene.add(city.grass.group); }
  // the big flat layers (roads, land use, kerbs, rail beds) are one mesh each for the whole town: in squares, only what is in view is drawn
  try { let n = 0; for (const mm of [city.roads.flatMesh, city.areas.landMesh, city.rails.mesh]) n += chunkMesh(mm); n += chunkMesh(city.roads.kerbMesh, 500, 650); city.chunked = n; } catch (err) { console.error('chunks failed', err); }
  await carsReady;
  city.parked = new Parked(F.parked, U, A.t.map((t, i) => (t === 5 || t === 6 || t === 27) ? dec(A.rings[i][0]) : null).filter(Boolean)); scene.add(city.parked.group);
  try { city.bays = buildBayLines(F.parked, U); scene.add(city.bays); for (const p of city.bays.userData.parts) farParts.push(p); } catch (err) { console.error('bay lines failed', err); }
  step('Pouštím dopravu, lidi a ptáky', 0.9); await frame();
  traffic = new Traffic(gDrive, U, 110, F, shared, 44, 12); scene.add(traffic.group);
  try { police = new Police(traffic, { onBusted: () => { if (game && viewMode === 'game') { game.busted(); return; } if (driveCar && driveCar.manual) { const c = driveCar; c.input.t = 0; c.input.s = 0; c.input.hb = 1; c.v = 0; c.vx = 0; c.vz = 0; c.om = 0; } } }); } catch (err) { console.error('police failed', err); }
  traffic.sim.setParking(city.parked);                              // cars drive into the parking places and out of them
  if (closures) closures.attachGraph(traffic.sim.g);               // ... and round the streets that are closed
  try { chute = new Chute(); scene.add(chute.group); } catch (err) { console.error('parachute failed', err); }
  try { nitroFx = new NitroFX(scene); } catch (err) { console.error('nitro failed', err); }
  try { skid = new SkidMarks(); scene.add(skid.mesh); if (traffic) traffic.sim.shared.skid = skid; } catch (err) { console.error('skid marks failed', err); }
  try { plane = new Plane(U); plane.home = PLANE_HOME; plane.goHome(); plane.group.visible = true; scene.add(plane.group); } catch (err) { console.error('plane failed', err); }
  try { overflight = new Overflight(U); scene.add(overflight.group); } catch (err) { console.error('overflight failed', err); }
  try { fx = new FX(U); scene.add(fx.group); } catch (err) { console.error('effects failed', err); }
  shared.glassBreak = (x, y, z, k) => { if (fx) fx.debris(x, y, z, 14, 2.5 + 2.5 * k, [0xcfe3ea, 0xe8f2f6, 0x9fb8c4], 0.07); if (sirens && sirens.glass) sirens.glass(Math.max(0.6, k)); };      // (a bus shelter's glass: sim.js Props p.glass)
  // greens between the blocks of flats where children play out of school hours
  try { const ez = estateZones(B, shared.inside, gDrive); if (!shared.places) shared.places = { poi: [], zones: [] }; shared.places = { ...shared.places, zones: [...(shared.places.zones || []), ...ez] }; } catch (err) { console.error('estate greens failed', err); }
  peds = new People(gWalk, U, 320, F, shared); scene.add(peds.group);
  try { humans = new Humans(renderer, U, touchDevice() ? { mobile: true, near: 22, capHi: 8, capLo: 24, order: ORDER.world } : { order: ORDER.world }); peds.humans = humans; scene.add(humans.group); } catch (e) { console.warn('humans', e); }
  { const t0 = performance.now(); city.fences = buildFences(A.t, A.rings.map((r) => dec(r[0])), [gDrive, gWalk], shared.inside); scene.add(city.fences); city.fences.userData.ms = Math.round(performance.now() - t0); }
  // a car breaks through a fence (fenceprops.js): panels are sim Props, a brick wall is solid like a tree
  try { if (shared.props) { fenceProps = buildFenceProps(city.fences.userData.panels, shared, { broke: (x, z, vn, kind) => fenceBroke(x, z, vn, kind) }); console.info('fences', fenceProps.panels, 'panels, objects when somebody drives near'); } } catch (e) { console.warn('fence props', e); }
  liveBuses = new LiveBuses(U); scene.add(liveBuses.group);
  liveBounds = m.bounds;
  birds = new Birds(U, 700); scene.add(birds.mesh);
  try { waterlife = new WaterLife(city.areas.waterMesh, city.areas.waterRings); scene.add(waterlife.group); } catch (err) { console.error('water life failed', err); }
  // what is under a car off the street (grass and fields: ruts and mud) and how deep the water is where it drives
  try { const surf = new Surface(A, gDrive); shared.surface = (x, z) => surf.at(x, z); } catch (err) { console.error('surface failed', err); }
  if (waterlife) shared.waterDepth = (x, z) => { const w = waterlife.waterAt(x, z); return w === undefined ? 0 : Math.max(0, w - T(x, z)); };
  try {
    const houses = []; for (let i = 0; i < B.kind.length; i++) if (B.kind[i] === 0) { const o = B.obb[i]; houses.push(o[0] / 10, o[1] / 10, Math.max(o[2], o[3]) / 10); }
    wildlife = new Wildlife(A, N.trees, gDrive, U, (x, z) => (waterlife && waterlife.waterAt(x, z) !== undefined) || shared.inside(x, z), city.trees, { houses, shared }); scene.add(wildlife.group); } catch (err) { console.error('wildlife failed', err); }
  trains = new Trains(new Graph(G.rail, 'rail'), U);
  Object.values(trains.meshes).forEach(x => scene.add(x));
  // buses and trains by the real timetable
  try { const td = await transitReady; if (td && td.trips && td.trips.length) { transit = new Timetable(td, gDrive, trains.g); transit.sim = traffic.sim; transit.inside = shared.inside; traffic.sim.tt = transit; transit.initDepot(); if (transit.depot && transit.depot.slots.length) { transit.depot.slots.sort((p, q) => Math.hypot(p.x - transit.depot.x, p.z - transit.depot.z) - Math.hypot(q.x - transit.depot.x, q.z - transit.depot.z)); depot = new DepotBuses(U, transit.depot.slots); scene.add(depot.group); } } } catch (err) { console.error('timetable failed', err); transit = null; if (traffic) traffic.sim.tt = null; }
  env = new Environment(scene, renderer, U);
  controls = new Controls(camera, canvas, heightAt);
  controls.supportAt = (x, z) => { const h = heightAt(x, z); if (h <= 0) return 0; const r = city.b && city.b.roofAt ? city.b.roofAt(x, z) : undefined; return r !== undefined ? Math.min(r, h) : h; };      // (a roof the jumper walks on: its surface, not the ridge)
  const mapFeatures = () => townMap || (townMap = mapData(B, R, A));      // (the plain map's features: minimap.js, decoded once)
  try { game = new Game({ scene, U, controls, traffic, peds, plane, chute, police, fx, sirens, camera, heightAt, canvas: renderer.domElement, groundY: GY, marks: (() => { try { const m = new BulletMarks(); scene.add(m.group); return m; } catch (e) { console.error('bullet marks failed', e); return null; } })(), f3d: () => city.f3d, ground: (x, z) => T(x, z), waterAt: (x, z) => (waterlife ? waterlife.waterAt(x, z) : undefined), benches: F.benches, places: buildGotos(), followPos, minimap: () => drawMinimap(mapFeatures(), m.bounds), onQuit: () => showStartMenu() }); } catch (err) { console.error('game failed', err); }
  // the game's minimap in the corner (radar.js): the same drawn map as the menu's; hospitals from the map data, the station
  try { const hosp = (m.pois || []).filter((p) => p.c === 'hospital').map((p) => ({ x: p.x, z: p.z, kind: 'hospital', name: p.n }));
    radar = new Radar(mapFeatures, [...(hosp.length ? hosp : [{ ...HOSPITAL, kind: 'hospital' }]), { ...STATION, kind: 'police' }]); } catch (e) { console.error('radar', e); }
  try { if (peds && traffic && police && fx) { crew = new Crew({ peds, traffic, police, fx, sirens, heightAt, game: () => (game && viewMode === 'game' && game.state !== 'off' && game.state !== 'idle' ? game : null) }); police.crew = crew; if (game) game.X.crew = crew; } } catch (e) { console.warn('crew', e); }
  try { if (touchDevice()) touchUI = new TouchUI(controls); } catch (e) { console.warn('touch', e); }
  controls.pickables = city.b.group.children;
  controls.onChange = (m) => syncModeChips();
  setupComposer();
  applyQuality();
  setupUI(B, R, N);
  setupLabels();
  setupLive();
  window.__k = { real, F, get fenceProps() { return fenceProps; }, get closures() { return closures; }, get binMarks() { return binMarks; }, get overflight() { return overflight; }, get chute() { return chute; }, get f3d() { return city.f3d; }, T, G: GY, terrainInfo, sirens, get dyn() { return { scale: dynScale, pr: renderer.getPixelRatio(), samples: composer && composer.renderTarget1.samples, canvas: [renderer.domElement.width, renderer.domElement.height], rt: composer && [composer.renderTarget1.width, composer.renderTarget1.height] }; }, setDyn(s) { dynScale = s; dynHold = 1e9; applyPixelRatio(); }, dynRes, get plane() { return plane; }, get fx() { return fx; }, get police() { return police; }, get game() { return game; }, get gallery() { return gallery; }, get crew() { return crew; }, get humans() { return humans; }, get driveCar() { return driveCar; }, get waterlife() { return waterlife; }, get wildlife() { return wildlife; }, get ortho() { return ortho; }, get live() { return live; }, get transit() { return transit; }, followTransit, followLive, setTime: (y, mo, d, h) => { S.simUtc = pragueToUtc(y, mo, d, h); S.realtime = false; }, get composer() { return composer; }, get bloomPass() { return bloomPass; }, get aoPass() { return aoPass; }, scene, camera, renderer, U, S, get env() { return env; }, controls, traffic, peds, birds, trains, city, setViewMode, setWeather, setSpeed, applyQuality };
  if (touchDevice()) console.info('cpu copies of static geometry released after upload', releaseCpuCopies(scene, city.b && city.b.group) + ' attributes');      // (phones: see releaseCpuCopies)
  step('Hotovo', 1);
  // opening: the start menu (Mapa or Hra) over a slow view of Masarykovo náměstí; ?mode=map or ?mode=game goes straight in
  setViewMode('orbit'); controls.anim = null; controls.target.set(0, 0, 0); controls.dist = 520; controls.az = 0.4; controls.el = 0.85;
  envFirst = true;
  requestAnimationFrame(loop);
  setTimeout(() => $('loader').classList.add('done'), 250);
  setupStartMenu();
  const qm = new URLSearchParams(location.search).get('mode');
  if (qm === 'game') chooseGame(); else if (qm === 'map') chooseMap(); else showStartMenu();
}

// ---------------------------------------------------------------- the start menu: two ways to use the page
let menuOpen = false, hintTimer = 0;
const MAP_HINT = 'Tažením posouváte mapu · kolečkem nebo štípnutím přibližujete · pravé tlačítko (dva prsty) otáčí a naklání · dvojklik přiblíží';
function showStartMenu() {
  menuOpen = true; $('startMenu').hidden = false; document.body.classList.add('menuOn'); $('hint').style.opacity = 0;
  if (viewMode !== 'orbit') setViewMode('orbit');
  const c = controls; c.anim = null; c.target.set(0, 0, 0); c.dist = 520; c.el = 0.85;       // (it turns slowly behind the menu: the loop)
}
function hideStartMenu() { menuOpen = false; $('startMenu').hidden = true; document.body.classList.remove('menuOn'); }
function chooseMap() {
  hideStartMenu(); setViewMode('orbit');
  controls.animateOrbit(new THREE.Vector3(0, 0, 0), 430, 0, 1.0, 1.8);                      // north up, the square in the middle
  const h = $('hint'); h.textContent = MAP_HINT; h.style.opacity = ''; clearTimeout(hintTimer); hintTimer = setTimeout(() => { h.style.opacity = 0; }, 14000);
}
function chooseGame() {
  hideStartMenu(); $('hint').style.opacity = 0;
  if (!game) { chooseMap(); return; }
  setViewMode('game'); game.setStart(0, 0);                                                  // (the game's own start screen: on foot, in a car or in the plane, and where on the map)
}
function setupStartMenu() {
  $('mMap').onclick = chooseMap; $('mGame').onclick = chooseGame;
  $('mSettings').onclick = () => { if (!$('panel').classList.contains('open')) $('bPanel').click(); };
  $('bMenu').onclick = () => { if (viewMode === 'game' && game) game.showMenu(false); showStartMenu(); };
}

// a fence panel has just been broken by a car at speed vn: splinters or wire, and a clang
function fenceBroke(x, z, vn, kind) {
  const cols = kind === 'picket' ? [0x8a6a3a, 0x7a5434, 0xb09060] : kind === 'rail' ? [0xd6d8d9, 0xb8bcbf] : [0x9aa0a4, 0x5d6a62, 0x7d8a82];
  if (fx) fx.debris(x, 0.8, z, Math.round(5 + Math.min(10, vn)), 3 + Math.min(5, vn * 0.4), cols, 0.1);
  try { sirens.thud(Math.min(9, vn + 2)); } catch (e) { /* no sound */ }
}

// On a phone the CPU copy of every big static geometry (the roads, areas, buildings, houses: about 300 MB of typed arrays) is dropped as soon as
// it is on the GPU: iOS counts it against the tab, and a tab that holds more than it is allowed is killed without a message. Only attributes of
// ordinary meshes that are never changed (StaticDrawUsage, 16 KB or more; the instanced and the dynamic ones are left alone). Nothing reads
// these arrays after the city is built (collectWalls, chunkMesh and the like run before the first frame), except the buildings, which are
// ray-cast later (clicks, photo facades) and are therefore kept. A lost WebGL context cannot be restored.
function releaseCpuCopies(root, keep) {
  const seen = new Set(), kept = new Set(); let n = 0; if (keep) keep.traverse((o) => kept.add(o));      // (the buildings stay whole: a click picks them and the photo facades are placed on them by a ray, both later)
  const hook = (a) => {
    if (!a || seen.has(a) || !a.array || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a.usage !== THREE.StaticDrawUsage || a.array.byteLength < 16384) return;
    seen.add(a); a.onUploadCallback = function () { this.array = null; }; n++;
  };
  root.traverse((o) => {
    const g = o.geometry; if (!g || o.isInstancedMesh || o.isSkinnedMesh || kept.has(o)) return;
    const before = n; for (const a of Object.values(g.attributes)) hook(a); hook(g.index);
    // the bounds are worked out from the positions, so they must exist before the positions go (three computes them when it first needs them,
    // for a mesh that is never frustum-culled or for another camera, and that would be too late)
    if (n > before && g.attributes.position && g.attributes.position.array) { if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingBox) g.computeBoundingBox(); }
  });
  return n;
}

function setupComposer() {
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: renderer.getPixelRatio() >= 1.75 ? 2 : 4 });
  rt.depthTexture = new THREE.DepthTexture(2, 2); rt.depthTexture.type = THREE.UnsignedIntType;
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  aoPass = new AOPass(camera); aoPass.enabled = !!QUALITY[S.quality].ao;
  composer.addPass(aoPass);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 1.0);
  // A pixel that comes out of some shader as NaN (or infinity) for a frame would be smeared by the bloom's blur into a black
  // rectangle (the size of a blur level) somewhere on the screen: such pixels are dropped before the bloom.
  { const hp = bloomPass.materialHighPassFilter; hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); texel = clamp( texel, vec4( 0.0 ), vec4( 64.0 ) ); if ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 );'); hp.needsUpdate = true; }
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  gradePass = new ShaderPass(GradeShader); gradePass.enabled = S.quality !== 'low'; composer.addPass(gradePass);
  resize();
}

// ---------------------------------------------------------------- building lookup (collision)
function buildGrid() {
  bGrid = new Map(); const C = 40;
  bIndex.forEach((b, i) => {
    for (let x = Math.floor(b.mnx / C); x <= Math.floor(b.mxx / C); x++) for (let z = Math.floor(b.mnz / C); z <= Math.floor(b.mxz / C); z++) {
      const k = x * 100000 + z; let l = bGrid.get(k); if (!l) bGrid.set(k, l = []); l.push(i);
    }
  });
}
function pip(r, x, z) {
  let inside = false; const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = r[2 * i], zi = r[2 * i + 1], xj = r[2 * j], zj = r[2 * j + 1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}
function heightAt(x, z) {
  if (!bGrid) return 0;
  const l = bGrid.get(Math.floor(x / 40) * 100000 + Math.floor(z / 40)); if (!l) return 0;
  let h = 0;
  for (const i of l) { const b = bIndex[i]; if (x < b.mnx || x > b.mxx || z < b.mnz || z > b.mxz) continue; if (b.base < 2.5 && pip(b.r, x, z)) h = Math.max(h, b.top); }
  return h;
}

// ---------------------------------------------------------------- time helpers
function local() { return utcToPrague(S.simUtc); }
const DAYS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
const MONTHS = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
function pad(n) { return String(n).padStart(2, '0'); }
function fmtTime(h) { const hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return pad(hh) + ':' + pad(mm); }
function seasonName(doy) { return doy < 80 || doy >= 355 ? 'zima' : doy < 172 ? 'jaro' : doy < 266 ? 'léto' : 'podzim'; }

// ---------------------------------------------------------------- UI
let curWeatherName = 'cloudy', curTemp = 5, lastDayKey = '', lastSlot = -1, reportSnow = 0, reportFalling = false;
const real = new RealWeather();                  // what the real weather says about snow: the only source of snow in the automatic modes
function setupUI(B, R, N) {
  const panel = $('panel');
  const togglePanel = (open) => { const o = open ?? !panel.classList.contains('open'); panel.classList.toggle('open', o); $('bPanel').setAttribute('aria-expanded', String(o)); };
  $('bPanel').onclick = () => togglePanel();
  const help = $('help');
  const toggleHelp = (open) => help.classList.toggle('open', open ?? !help.classList.contains('open'));
  $('bModels').onclick = () => { if (!gallery) gallery = buildGallery(U, renderer, scene, [...(waterlife ? waterlife.galleryItems() : []), ...(wildlife ? wildlife.galleryItems() : [])]); gallery.toggle(); };
  $('bSound').onclick = () => { sirens.enabled = !sirens.enabled; $('bSound').setAttribute('aria-pressed', String(sirens.enabled)); $('bSound').style.opacity = sirens.enabled ? '' : '0.45'; };
  $('bHelp').onclick = () => toggleHelp(); $('bHelpClose').onclick = () => { toggleHelp(false); canvas.focus(); };
  // (the help card opens only on request - the ? button or H; it used to open by itself on the first visit)
  $('compass').onclick = () => {
    if (controls.mode === 'orbit') controls.animateOrbit(controls.target, controls.dist, 0, controls.el, 1);
    else if (controls.mode === 'fly' || controls.mode === 'walk') controls.animateFly(camera.position, 0, controls.pitch, 1);
  };
  // modes
  document.querySelectorAll('#modes .chip').forEach(b => b.onclick = () => setViewMode(b.dataset.mode));
  // go to
  const sel = $('goto');
  const gotos = buildGotos();
  sel.innerHTML = '';
  const o0 = document.createElement('option'); o0.textContent = 'Vyberte místo…'; o0.value = ''; sel.appendChild(o0);
  gotos.forEach((g, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = g.n; sel.appendChild(o); });
  sel.onchange = () => { const g = gotos[+sel.value]; if (g) flyToPlace(g); sel.value = ''; canvas.focus(); };
  // time
  const tod = $('tod');
  tod.oninput = () => { const L = local(); S.simUtc = pragueToUtc(L.year, L.month, L.day, +tod.value); S.realtime = false; };
  $('date').onchange = () => { const v = $('date').value; if (!v) return; const [y, mo, d] = v.split('-').map(Number); const L = local(); S.simUtc = pragueToUtc(y, mo - 1, d, L.hours); S.realtime = false; };
  document.querySelectorAll('#speeds .chip').forEach(b => b.onclick = () => setSpeed(+b.dataset.speed));
  $('bNow').onclick = () => { S.simUtc = Date.now(); setSpeed(1); S.realtime = true; };
  $('bPlay').onclick = () => setSpeed(S.paused ? (S.lastScale || 1) : 0);
  // weather chips
  const wbox = $('weathers');
  const addChip = (key, label) => { const b = document.createElement('button'); b.className = 'chip'; b.dataset.w = key; b.textContent = label; b.onclick = () => setWeather(key); wbox.appendChild(b); };
  addChip('auto', 'Automaticky (podnebí)');
  for (const [k, w] of Object.entries(WEATHER)) addChip(k, w.label);
  // snow
  $('snow').oninput = () => { S.snowMode = 'manual'; S.snowManual = +$('snow').value; $('snowV').textContent = Math.round(S.snowManual * 100) + '%'; };
  $('bSnowAuto').onclick = () => { S.snowMode = 'auto'; $('snowV').textContent = 'auto'; };
  // life
  const bindRange = (id, key, fmt = v => Math.round(v * 100) + '%') => { const el = $(id); el.value = S[key]; $(id + 'V').textContent = fmt(S[key]); el.oninput = () => { S[key] = +el.value; $(id + 'V').textContent = fmt(S[key]); store.set(key, S[key]); }; };
  bindRange('cars', 'cars'); bindRange('peds', 'peds'); bindRange('birds', 'birds');
  const toggleChip = (id, key, after) => { const b = $(id); b.setAttribute('aria-pressed', String(S[key])); b.onclick = () => { S[key] = !S[key]; b.setAttribute('aria-pressed', String(S[key])); store.set(key, S[key]); after && after(); }; };
  toggleChip('bTrains', 'trains', () => Object.values(trains.meshes).forEach(m => m.visible = S.trains));
  toggleChip('bCityLine', 'cityLine', () => { if (bounds) bounds.city.visible = S.cityLine; });
  toggleChip('bClosures', 'closures', () => { if (closures) closures.setEnabled(S.closures); });
  if (binMarks) toggleChip('bBins', 'binMarks', () => binMarks.setEnabled(S.binMarks)); else $('bBins').style.display = 'none';      // (no city data: no chip)
  toggleChip('bParts', 'parts', () => { if (bounds) bounds.parts.visible = S.parts; });
  toggleChip('bVLabels', 'vlabels', () => {});
  toggleChip('bStats', 'stats', () => { $('stats').style.display = S.stats ? 'block' : 'none'; });
  $('labels').style.display = S.labels ? '' : 'none';
  document.querySelectorAll('#quality .chip').forEach(b => b.onclick = () => { S.quality = b.dataset.q; applyQuality(); });
  // about text
  let roadKm = 0; for (const l of city.roads.lines) { const p = l.pts; for (let i = 2; i < p.length; i += 2) roadKm += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); }
  const ts = meta.osm_timestamp ? new Date(meta.osm_timestamp) : null;
  $('about').textContent = `${B.h.length.toLocaleString('cs')} budov, ${Math.round(roadKm / 1000)} km ulic a cest, ${(N.trees.length / 4).toLocaleString('cs')} stromů a ${(N.lamps.length / 3).toLocaleString('cs')} pouličních lamp uvnitř hranice města Karviné.` + (ts ? ` Data OpenStreetMap k ${ts.getUTCDate()}. ${MONTHS[ts.getUTCMonth()]} ${ts.getUTCFullYear()}.` : '') + (bounds ? ` Hranice podle registru RÚIAN (${bounds.date.slice(8, 10).replace(/^0/, '')}. ${MONTHS[+bounds.date.slice(5, 7) - 1]} ${bounds.date.slice(0, 4)}).` : '') + (orthoOK ? ' Střechy a zem pokrývá letecký snímek ČÚZK (Ortofoto ČR).' : '') + (city.pbr ? ' Povrchy a listy zblízka jsou CC0 skeny z ambientCG.' : '');
  $('pSub').textContent = 'Živý 3D model · Moravskoslezský kraj';
  // keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.metaKey || e.ctrlKey) return;
    const k = e.key.toLowerCase();
    const modes = ['fly', 'orbit', 'walk', 'car', 'train', 'birds', 'plane', 'game'];
    if (k >= '1' && k <= '8') setViewMode(modes[+k - 1]);
    else if (k === 'h' || k === '?') toggleHelp();
    else if (k === 'p') $('bPlay').click();
    else if (k === 'n') $('bNow').click();
    else if (k === 'escape') { toggleHelp(false); togglePanel(false); }
    else if (e.code === 'BracketRight') setSpeed(nextSpeed(1));
    else if (e.code === 'BracketLeft') setSpeed(nextSpeed(-1));
    else if (k === 'm') togglePanel();
    else if (viewMode === 'walk' && game && (e.code === 'KeyG' || e.code === 'KeyV')) game.walkKey(e.code);       // boxing in the 'Chůze' view
  });
  setSpeed(1); setWeather('auto'); real.start();
}
const SPEEDS = [0, 1, 60, 600, 3600];
function nextSpeed(d) { const i = SPEEDS.indexOf(S.paused ? 0 : S.timeScale); return SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 1 : i) + d))]; }
function setSpeed(v) {
  if (v !== 1) S.realtime = false;
  if (v === 0) { if (!S.paused) S.lastScale = S.timeScale; S.paused = true; }
  else { S.paused = false; S.timeScale = v; }
  document.querySelectorAll('#speeds .chip').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.speed === (S.paused ? 0 : S.timeScale))));
  $('playIcon').setAttribute('d', S.paused ? 'M8 5v14l11-7z' : 'M7 5h4v14H7zM13 5h4v14h-4z');
}
function setWeather(key) {
  S.weatherMode = key === 'auto' ? 'auto' : 'manual';
  if (key !== 'auto') { curWeatherName = key; env.setWeather(key, false); }
  else lastSlot = -1;
  document.querySelectorAll('#weathers .chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.w === key)));
}
function syncModeChips() {
  const m = viewMode;
  document.querySelectorAll('#modes .chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('hint').textContent = { fly: 'Tažením se rozhlížíte · WASD let · Shift rychleji · H nápověda', orbit: 'Tažením posun · Pravým tlačítkem otáčení · Kolečkem přiblížení', walk: 'WASD chůze · Shift běh · G úder · V kop · Tažením se rozhlížíte · Kolečkem odstup kamery', car: 'Vezete se · W A S D převezmete řízení · Tažením se rozhlížíte · Kolečkem vzdálenost', plane: 'W nahoru · S dolů · A D náklon · E Q plyn · mezerník brzdy · R nový start', train: 'Vezete se · Tažením se rozhlížíte · Kolečkem vzdálenost', birds: 'Letíte s hejnem · Tažením se rozhlížíte' }[m] || '';
}
let viewMode = 'fly';
const followPos = new THREE.Vector3();
let driveCar = null;                         // the car of the 'Jízda autem' view: it drives itself until W A S D take it over
let police = null;                                 // the chase after a reckless driver (police.js)
let game = null;                                   // the 'Hra' view (gta.js)
let crew = null;                                   // police on foot, firefighters and fires (crew.js)
let humans = null;                                 // the realistic figures (Rocketbox avatars, humans.js)
let touchUI = null;                                // the on-screen stick and buttons on phones and tablets (touch.js)
let fx = null, smokers = new Map(), fenceProps = null;               // fire, smoke and debris (fx.js); smoke from the cars with broken engines
let overflight = null;   // a light aircraft crossing the sky now and then
// a small plane stands on the meadow between the Olše and the railway (49.82431 N, 18.56954 E), facing the long clear run
// to the north-west; anyone can start it and fly off (in the game that is stealing it)
const PLANE_HOME = { x: 2019.7, z: 3321.6, yaw: 3.8397 };
let hintNearPlane = false, hintKeep = null, chute = null, aimK = 0, skid = null, scrSnd = false, nitroFx = null, nosK = 0, nosSnd = false, fov0 = 0;
let plane = null, lastCrash = null, spShown = '';   // the airplane of the 'Letadlo' view; the last crash felt; what the speed display says
function dropDrive() { if (driveCar) { if (driveCar.manual) traffic.sim.release(driveCar); driveCar.followed = false; driveCar = null; } }
function setViewMode(m, opt = {}) {
  if (police && m !== viewMode) police.clear();
  if (game && viewMode === 'game' && m !== 'game') game.stop();
  { const ae = document.activeElement; if (ae && ae.tagName === 'BUTTON' && ae.blur) ae.blur(); }      // (so that the space bar brakes instead of pressing the button again)
  const before = viewMode === 'car' ? driveCar : null;
  dropDrive();
  if (m === 'plane' && !plane) return;
  // the plane stays where it was landed; one left in the air or wrecked is back on its meadow
  if (plane) { if (viewMode === 'plane' && m !== 'plane' && (!plane.ground || plane.crashed) && !plane.pilotless) plane.goHome(); plane.group.visible = true; }
  if (chute && chute.active && m !== 'plane') chute.stop();
  if (m === 'car') {
    // a car near the centre of the town (choosing the view again takes another one)
    const car = traffic.sim.carNear(0, 0, before); if (!car) return; driveCar = car;
    controls.follow = { drive: true, get: () => car.live ? { pos: followPos.set(car.x, car.y + 0.6, car.z), yaw: car.yaw, stiff: car.manual ? 9 : 6 } : null };
    controls.setMode('follow'); controls.fDist = 12; controls.fEl = 0.22;
  } else if (m === 'plane') {
    if (!opt.keep) plane.reset(0, 260, Math.PI);     // in the air south of the square, heading north over it (or back in the one standing here)
    else plane.startEngine();
    plane.parked = false;
    controls.follow = { drive: true, get: () => ({ pos: followPos.set(plane.x, plane.y + 0.6, plane.z), yaw: plane.yaw, stiff: 5 }) };
    controls.setMode('follow'); controls.fDist = 24; controls.fEl = 0.2;
  } else if (m === 'train') {
    const tv = transit && transit.on && !liveOn ? transit.list.filter((v) => v.kind === 'train').sort((p, q) => Math.hypot(p.x - camera.position.x, p.z - camera.position.z) - Math.hypot(q.x - camera.position.x, q.z - camera.position.z))[0] : null;
    if (tv) { followTransit(tv.id); return; }
    const tr = (transit && transit.on && trains.trains.find((t) => t.kind === 'freight' && t.shown)) || trains.trains[0]; if (!tr) return;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    controls.follow = { get: () => { trains.at(tr.route, tr.s, a); trains.at(tr.route, tr.s - tr.dir * 10, b); return { pos: followPos.copy(a).setY(a.y + 2.5), yaw: Math.atan2(a.x - b.x, a.z - b.z), stiff: 4 }; } };
    controls.setMode('follow'); controls.fDist = 45; controls.fEl = 0.3;
  } else if (m === 'birds') {
    let f = birds.randomFlock();
    if (!f) { birds.update(0.01, controls.focusPoint(new THREE.Vector3()), { month: local().month, hour: local().hours, nightF: 0, rain: 0, count: 60 }); f = birds.randomFlock(); }
    if (!f) return;
    controls.follow = { get: () => ({ pos: followPos.set(f.x, f.y, f.z), yaw: Math.PI / 2 - f.head, stiff: 2.5 }) };
    controls.setMode('follow'); controls.fDist = 28; controls.fEl = 0.18;
  } else if (m === 'game') { if (!game) return; game.open(); }
  else controls.setMode(m);
  viewMode = m; syncModeChips();
}
// out of the plane of the 'Letadlo' view (on the ground, standing): on foot by its left side, the plane parked there;
// back in with F next to it
function planeExit() {
  const P = plane, x = P.x - Math.cos(P.yaw) * 4, z = P.z + Math.sin(P.yaw) * 4;
  P.parked = true; P.thr = 0; P.v = 0;
  setViewMode('walk');
  camera.position.set(x, 1.7, z); controls.yaw = P.yaw + Math.PI; controls.setMode('walk'); controls.wp.set(x, 0, z); controls.wYaw = P.yaw; controls.wDist = 4.6;
}
// out of the plane in the air: a little below and behind the door, with the plane's speed; it flies on by itself
function bailOut() {
  const P = plane, s = Math.cos(P.pitch) * P.v;
  chute.start(P.x - Math.cos(P.yaw) * 2.2, P.y - 1.2, P.z + Math.sin(P.yaw) * 2.2, Math.sin(P.yaw) * s * 0.9, -1, Math.cos(P.yaw) * s * 0.9, P.yaw);
  P.pilotless = true; P.lostT = 0;
  controls.follow = { drive: true, get: () => ({ pos: followPos.set(chute.x, chute.y + (chute.phase === 'free' ? 0.6 : 3.5), chute.z), yaw: chute.yaw, stiff: 3 }) };
  controls.setMode('follow'); controls.fDist = 14; controls.fEl = 0.18;
}
// down: on foot where the jumper came down (from a roof: to open ground beside the house)
function chuteLand() {
  let x = chute.x, z = chute.z; const yaw = chute.yaw, roof = chute.landedOn === 'střecha' ? controls.supportAt(x, z) : 0;      // (on a roof it stays there and walks on it)
  if (roof <= 0.5) for (let r = 0; r < 200 && heightAt(x, z) > 0; r += 3) { x = chute.x + Math.cos(r) * r; z = chute.z + Math.sin(r) * r; }
  chute.stop(); controls.walk.roof = roof > 0.5 ? roof : 0; controls.walk.rv = 0;
  setViewMode('walk');
  camera.position.set(x, 1.7, z); controls.yaw = yaw + Math.PI; controls.setMode('walk'); controls.wp.set(x, 0, z); controls.wYaw = yaw; controls.wDist = 4.6;
}
function nearParkedPlane() { return plane && plane.parked && !plane.crashed && viewMode === 'walk' && controls.wp && Math.hypot(controls.wp.x - plane.x, controls.wp.z - plane.z) < 9; }
function buildGotos() {
  const out = [{ n: 'Masarykovo náměstí (Fryštát)', x: 0, z: 0, d: 260 }];
  const find = (list, re) => list.find(p => re.test(p.n));
  const P = meta.pois, L = meta.landmarks, PL = meta.places;
  const add = (label, item, d = 320) => { if (item) out.push({ n: label, x: item.x, z: item.z, d }); };
  add('Zámek Fryštát', find(P, /Zámek v Karviné/i) || find(L, /zámek Fryštát/i), 220);
  out.push({ n: 'Garáže (občas tu stojí vytuningované auto)', x: 1772, z: -150, d: 60 });
  out.push({ n: 'Letadlo na louce (u Olše)', x: PLANE_HOME.x - Math.sin(PLANE_HOME.yaw) * 30, z: PLANE_HOME.z - Math.cos(PLANE_HOME.yaw) * 30, d: 90 });
  add('Šikmý kostel sv. Petra z Alkantary', find(P, /Petra z Alkantary/i), 200);
  add('Sady Bedřicha Smetany (zámecký park)', find(P, /sady Bedřicha Smetany/i), 420);
  add('Lázně Darkov', find(PL, /^Lázně Darkov$/), 450);
  add('Lázeňský park', find(P, /^Lázeňský park$/), 380);
  add('Karvinské moře', find(P, /Karvinské moře/i), 600);
  add('Městský stadion', find(P, /Městský stadion/i), 300);
  add('Městský dům kultury', find(P, /Městský dům kultury/i), 260);
  for (const nm of ['Nové Město', 'Mizerov', 'Hranice', 'Ráj', 'Staré Město', 'Doly', 'Darkov', 'Louky', 'Fryštát']) add(nm, find(PL, new RegExp('^' + nm + '$')), 700);
  return out;
}
function flyToPlace(g) {
  const t = new THREE.Vector3(g.x, 0, g.z);
  if (viewMode !== 'fly' && viewMode !== 'orbit') setViewMode('fly');
  if (controls.mode === 'orbit') { controls.animateOrbit(t, g.d * 1.6, controls.az, 0.6, 3); return; }
  const yaw = controls.yaw;
  const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const pos = t.clone().addScaledVector(back, g.d * 1.2); pos.y = g.d * 0.7;
  const dir = t.clone().sub(pos); const pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
  controls.animateFly(pos, yaw, pitch, 3.2);
}

// ---------------------------------------------------------------- live public transport
let transit = null, depot = null, bounds = null, townMap = null, radar = null;
const radarLook = new THREE.Vector3();
const busHL = 6, busHW = 1.27;   // half the length and width of the bus model (vehicles.js 'bus': 12 x 2.55 m)
let live = null, liveBuses = null, liveOn = false, liveAvail = false, liveBounds = null, liveEls = new Map();
const liveV = new THREE.Vector3();
async function setupLive() {
  // only the copy on your own computer can show live vehicles: the published page may not contact other servers
  if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  live = new LiveTransit({ drive: traffic.sim.g, rail: trains.g, bounds: liveBounds });
  liveAvail = await live.probe();
}
// ride along with a bus or train of the timetable
function followTransit(id) {
  const v = transit && transit.list.find((x) => x.id === id); if (!v) return;
  if (v.kind === 'train') controls.follow = { get: () => { const tr = transit.on && transit.trains.find((x) => x.id === id); return tr && tr.shown ? { pos: followPos.set(tr.x, tr.y + 2.5, tr.z), yaw: tr.yaw, stiff: 4 } : null; } };
  else { const car = v.car; controls.follow = { get: () => car.live && car.plan ? { pos: followPos.set(car.x, car.y + 1.2, car.z), yaw: car.yaw, stiff: 5 } : null }; }
  dropDrive();
  viewMode = v.kind === 'train' ? 'train' : 'car'; controls.setMode('follow'); controls.fDist = v.kind === 'train' ? 55 : 22; controls.fEl = 0.3;
}
function followAny(id) { if (liveOn) followLive(id); else followTransit(id); }
function followLive(id) {
  const v = live && live.v.get(id); if (!v) return;
  const train = v.kind === 'train';
  controls.follow = { get: () => live.v.has(id) ? { pos: followPos.set(v.x, v.y + (train ? 2.5 : 1.2), v.z), yaw: v.yaw, stiff: 4 } : null };
  dropDrive();
  viewMode = 'car'; controls.setMode('follow'); controls.fDist = train ? 55 : 22; controls.fEl = 0.3;
}
function updateLive() {
  if (!live && !transit) return;
  // the vehicles shown: the live ones, otherwise those of the timetable
  const tt = !liveOn && transit && transit.on, list = liveOn ? live.list : tt ? transit.list : [], text = (v) => liveOn ? LiveTransit.text(v) : v.text;
  const box = $('liveLabels'), W = innerWidth, H = innerHeight, seen = new Set();
  if (S.vlabels) for (const v of list) {
    if (v.kind === 'train' && !S.trains) continue;
    liveV.set(v.x, v.y + (v.kind === 'train' ? 6 : 4.6) + GY(v.x, v.z), v.z); const d = liveV.distanceTo(camera.position); if (d > 3500) continue;
    liveV.project(camera); if (liveV.z > 1 || liveV.z < -1 || Math.abs(liveV.x) > 1.05 || Math.abs(liveV.y) > 1.05) continue;
    let el = liveEls.get(v.id);
    if (!el) { el = document.createElement('div'); el.className = 'lv ' + v.kind; el.dataset.id = v.id; el.innerHTML = '<b></b><span></span>'; el.onclick = () => followAny(v.id); box.appendChild(el); liveEls.set(v.id, el); }
    const t = text(v); el.firstChild.textContent = t.head; el.lastChild.textContent = d < 700 ? ` → ${t.dest}${t.late ? ' ·' + t.late : ''}` : ''; el.classList.toggle('late', !!t.lateBad);
    el.style.transform = `translate(-50%,-100%) translate(${((liveV.x + 1) / 2 * W).toFixed(1)}px,${((1 - liveV.y) / 2 * H).toFixed(1)}px)`; seen.add(v.id);
  }
  for (const [id, el] of liveEls) if (!seen.has(id)) { el.remove(); liveEls.delete(id); }
}

// ---------------------------------------------------------------- labels
let labelEls = [], closures = null, binMarks = null;
function setupLabels() {
  const box = $('labels');
  const bnd = dec(meta.boundary);
  const inCity = (x, z) => pipFlat(bnd, x, z);
  const items = [];
  for (const p of meta.places) if (['suburb', 'quarter', 'neighbourhood', 'village', 'hamlet'].includes(p.p) && inCity(p.x, p.z)) items.push({ n: p.n, x: p.x, z: p.z, y: 60, big: true });
  if (bounds) for (const p of bounds.list) items.push({ n: p.n, x: p.c[0], z: p.c[1], y: 70, big: true, part: true });
  const seen = new Set();
  const notable = (p) => p.c ? !['memorial', 'hotel'].includes(p.c) : (p.k === 6 || /zámek|kostel|kaple|nádraží|divadlo|muzeum|stadion|radnice|magistrát|nemocnice|kino|dům kultury/i.test(p.n));
  for (const p of [...meta.pois, ...meta.landmarks]) {
    if (!p.n || seen.has(p.n) || p.n.length > 46) continue;
    if (!notable(p)) continue;
    seen.add(p.n); items.push({ n: p.n, x: p.x, z: p.z, y: (p.h || 8) + 6, big: false });
  }
  for (const it of items) {
    const el = document.createElement('div'); el.className = 'lbl ' + (it.big ? 'big' : 'poi'); el.textContent = it.n; el.style.display = 'none';
    box.appendChild(el); it.el = el; it.v = new THREE.Vector3(it.x, it.y, it.z);
  }
  labelEls = items;
}
function pipFlat(r, x, z) { return pip(r, x, z); }
const lv = new THREE.Vector3();
function updateLabels() {
  if (!S.labels) return;
  const w = window.innerWidth, h = window.innerHeight; const alt = camera.position.y;
  // nearest few landmarks only, district names from higher up
  const cand = [];
  for (const it of labelEls) {
    const d = camera.position.distanceTo(it.v);
    const ok = it.part ? (S.parts && alt > 90 && d < 16000) : it.big ? (!S.parts && alt > 150 && d < 9000) : (d < 900 && d > 30);
    it.d = d;
    if (ok) cand.push(it);
  }
  const pois = cand.filter(i => !i.big).sort((a, b) => a.d - b.d).slice(0, 9);
  const vis = new Set([...cand.filter(i => i.big), ...pois]);
  const placed = [];
  const order = [...labelEls].sort((a, b) => (b.big - a.big) || (a.d - b.d));
  for (const it of order) {
    let show = vis.has(it);
    if (show) {
      lv.copy(it.v); lv.y += GY(lv.x, lv.z); lv.project(camera);
      const x = (lv.x * 0.5 + 0.5) * w, y = (-lv.y * 0.5 + 0.5) * h;
      const hw = it.n.length * (it.big ? 6.5 : 3.7) + 6, top = y - (it.big ? 26 : 20);
      if (lv.z > 1 || lv.x < -1.05 || lv.x > 1.05 || lv.y < -1.05 || lv.y > 1.05) show = false;
      else if (placed.some(r => x - hw < r[2] && x + hw > r[0] && top < r[3] && y > r[1])) show = false;
      else {
        placed.push([x - hw, top, x + hw, y]);
        it.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
        it.el.style.opacity = it.big ? Math.min(1, (alt - 150) / 150) : Math.min(1, (900 - it.d) / 300);
      }
    }
    if (show !== it.shown) { it.el.style.display = show ? '' : 'none'; it.shown = show; }
  }
}

// ---------------------------------------------------------------- per-frame
let last = performance.now(), envFirst = false, fpsAcc = 0, fpsN = 0, hudT = 0;
const focus = new THREE.Vector3();
let act = { cars: 0.6, people: 0.6, home: 0.8, work: 0.6, shop: 0.5 };
function updateNear() {
  const c = camera.position;
  city.parked.update(c, act, camera);
  farCull(c);
  city.lamps.pools.visible = U.uPool.value > 0.002;                   // (the pools of lamplight: only when they shine)
  const wm = city.structures.userData.wireMat; if (wm) wm.opacity = 0.75 * Math.max(0, Math.min(1, (700 - c.y) / 500));
}
function updateTrees() {
  const q = QUALITY[S.quality]; const c = camera.position;
  const leafy = U.uLeaf.value > 0.35;
  for (const ch of city.trees.chunks) {
    const d = Math.hypot(ch.cx - c.x, ch.cz - c.z) - 700;
    const near = d < q.treeNear, far = !near && d < q.treeFar;
    const n = Math.floor(ch.n * (near ? q.treeFrac : q.treeFrac * 0.8));
    ch.lods[0].visible = near; ch.lods[1].visible = far;
    ch.lods[0].count = n; ch.lods[1].count = n;
    ch.lods[0].castShadow = near && (ch.fam === 1 || leafy || ch.fam === 2);
  }
}
function placeName(x, z) {
  let best = null, bd = 1e12;
  for (const p of meta.places) { if (!['suburb', 'quarter', 'neighbourhood', 'village'].includes(p.p)) continue; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
  return best && bd < 3500 * 3500 ? best.n : 'Karviná';
}
const sirens = new Sirens();
let gallery = null, galT = 0, waterlife = null, wildlife = null; const cloudOff = [0, 0];
function loop(now) {
  requestAnimationFrame(loop);
  if (window.__hold) { last = now; return; }          // (tests: drawing held while something loads)
  if (gallery && gallery.active) { if (traffic) sirens.update(0.016, [], () => '', camera, false); gallery.render(Math.min(0.1, (now - galT) / 1000 || 0.016)); galT = now; return; }
  galT = now;
  dynRes((now - last) / 1000, now);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.realtime && !S.paused && S.timeScale === 1) S.simUtc = Date.now();      // the clock stays on the real time until it is changed by hand
  else if (!S.paused) S.simUtc += dt * 1000 * S.timeScale;
  U.uTime.value += dt;
  const L = local();
  const dayKey = `${L.year}-${L.month}-${L.day}`;
  if (dayKey !== lastDayKey) {
    lastDayKey = dayKey;
    applySeason(U, dayOfYear(L.year, L.month, L.day));
    $('date').value = `${L.year}-${pad(L.month + 1)}-${pad(L.day)}`;
    $('seasonTxt').textContent = seasonName(dayOfYear(L.year, L.month, L.day));
  }
  // snow only as the real weather reports it (see realweather.js); null = no report for this moment = no snow
  const rep = real.at(S.simUtc);
  reportSnow = rep ? rep.cover : 0; reportFalling = !!(rep && rep.weather);
  const slot = `${L.year}-${L.month}-${L.day}/${Math.floor(L.hours / 8)}/${rep ? rep.weather || '-' : 'x'}`;      // (a new report for the hour picks the weather again)
  if (S.weatherMode === 'auto' && slot !== lastSlot) {
    lastSlot = slot;
    curWeatherName = climateWeather(L.year, L.month, L.day, L.hours);
    if (curWeatherName === 'snow' || curWeatherName === 'blizzard') curWeatherName = 'overcast';      // the climate does not snow
    if (rep && rep.weather) curWeatherName = rep.weather;
    env.setWeather(curWeatherName, envFirst);
  }
  curTemp = temperatureAt(L.month, L.day, L.hours, curWeatherName);
  const clothTemp = rep && rep.temp !== null && rep.temp !== undefined ? rep.temp : curTemp;      // (what people wear: the real air temperature when the report has one, else the model)
  if (plane && viewMode === 'plane') {
    const K = controls.keys, tag = document.activeElement && document.activeElement.tagName, typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA', on = (...c) => !typing && c.some((k) => K.has(k));
    if (chute && chute.active) {
      // under the canopy: A D steer, W faster and steeper, S brake (flare just above the ground), space opens it early
      const tx = controls.touch && controls.touch.on ? controls.touch : null;
      if (chute.update(dt, { turn: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + (tx ? tx.x : 0), fwd: (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) - (tx ? tx.y : 0), open: on('Space', 'KeyF') }, heightAt) === 'landed') chuteLand();
    } else {
    if (on('KeyR')) { plane.reset(plane.x, plane.z, plane.yaw); K.delete('KeyR'); }
    // landed (or crashed) and standing: F gets out; the plane stays where it is. In the air (high enough): F jumps out with a parachute
    if (on('KeyF')) { K.delete('KeyF'); if ((plane.ground && plane.v < 5) || plane.crashed) planeExit(); else if (!plane.ground && plane.y > 25 && chute) bailOut(); }
    // W or ↑ lifts the nose (climb), S or ↓ lowers it (descend); A D bank; E (or +) more throttle, Q (or −) less. (No Ctrl or Shift:
    // with W they would close the browser tab or open a new window.)
    plane.update(dt, { thr: (on('KeyE', 'Equal', 'NumpadAdd') ? 1 : 0) - (on('KeyQ', 'Minus', 'NumpadSubtract') ? 1 : 0), pitch: (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) - (controls.touch && controls.touch.on ? controls.touch.y : 0), roll: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + (controls.touch && controls.touch.on ? controls.touch.x : 0), brake: on('Space') }, heightAt);
    }
  }
  // a plane nobody flies (its pilot jumped): after a moment its nose drops and it rolls into a steepening dive and crashes
  if (plane && plane.pilotless && !plane.crashed) {
    plane.lostT = (plane.lostT || 0) + (S.paused ? 0 : dt); const d = plane.lostT > 1.5 && !plane.ground;
    plane.update(S.paused ? 0 : dt, { thr: -0.4, pitch: d ? -0.55 : 0, roll: d ? 0.45 : 0, brake: plane.ground }, heightAt);
    if (plane.ground && plane.v < 0.5) { plane.pilotless = false; plane.parked = true; plane.lostT = 0; }
  }
  if (plane && plane.bang && !(game && game.state === 'plane')) {
    const hard = plane.bang > 7 || plane.why === 'budova', near = Math.hypot(plane.x - camera.position.x, plane.z - camera.position.z) < 600;
    if (near) { controls.shake = Math.min(0.9, plane.bang * 0.03 + (hard ? 0.4 : 0)) * (viewMode === 'plane' && !(chute && chute.active) ? 1 : 0.3); sirens.thud(plane.bang); }
    if (fx && hard) { fx.explosion(plane.x, plane.y + 0.5, plane.z, 1.25, 75, [0x1e1e1e, 0x3a3a3a, 0xf1f0ea, 0xf1f0ea, 0x9a9da0]); if (near) sirens.boom(1.2); }
    else if (fx && plane.crashed) { fx.sparks(plane.x, plane.y + 0.4, plane.z, plane.bang); fx.debris(plane.x, plane.y + 0.5, plane.z, 10, 4, [0xf1f0ea, 0x2a2a2a], 0.25); }
    plane.bang = 0; if (plane.crashed) { plane.pilotless = false; plane.wreckT = 0; plane.lostT = 0; }
  }
  // a wreck left far behind: after a while the plane stands on its meadow again
  if (plane && plane.crashed && viewMode !== 'plane' && !(game && game.state === 'plane')) { plane.wreckT = (plane.wreckT || 0) + dt; if (plane.wreckT > 90 && Math.hypot(plane.x - camera.position.x, plane.z - camera.position.z) > 300) plane.goHome(); }
  if (nearParkedPlane() && controls.keys.has('KeyF')) { controls.keys.delete('KeyF'); setViewMode('plane', { keep: true }); }
  if (game && viewMode === 'game') game.update(S.paused ? 0 : dt);
  if (radar) { const st = game && viewMode === 'game' && game.menu.hidden ? game.state : 'off', on = ['foot', 'car', 'plane', 'para'].includes(st); radar.show(on);
    if (on) { const W = controls.walk, c = game.car, me = st === 'car' && c ? { x: c.x, z: c.z, yaw: c.yaw, speed: Math.hypot(c.vx || 0, c.vz || 0), alt: 0 }
        : st === 'plane' ? { x: plane.x, z: plane.z, yaw: plane.yaw, speed: plane.v, alt: plane.y - (GY ? GY(plane.x, plane.z) : 0) }
        : st === 'para' && chute ? { x: chute.x, z: chute.z, yaw: chute.yaw, speed: 5, alt: chute.y - (GY ? GY(chute.x, chute.z) : 0) } : { x: W.x, z: W.z, yaw: W.yaw, speed: Math.hypot(controls.vel.x, controls.vel.z), alt: 0 };
      camera.getWorldDirection(radarLook); radar.update(S.paused ? 0 : dt, me, radarLook, police ? police.chasers : null); } }
  else if (game && viewMode === 'walk') game.walkTick(S.paused ? 0 : dt);           // (punches and kicks in the 'Chůze' view)
  else if (controls.walk.act) { controls.walk.act = null; controls.walk.lock = false; }
  if (touchUI) {                                 // which on-screen controls: none while a menu or the settings are open
    const busy = ($('panel') && $('panel').classList.contains('open')) || ($('help') && $('help').classList.contains('open'));
    { const tu = (c) => c && traffic && traffic.sim.models[c.mi].tuned ? ':tuned' : '';
      touchUI.set(busy ? null : viewMode === 'game' ? (game && game.menu.hidden && ['foot', 'car', 'plane'].includes(game.state) ? 'game:' + game.state + (game.state === 'car' ? tu(game.car) : '') : null) : viewMode === 'walk' || viewMode === 'car' || viewMode === 'plane' ? viewMode + (viewMode === 'car' ? tu(driveCar) : '') : controls.mode === 'fly' ? 'fly' : null); }
  }
  if (menuOpen) controls.az += dt * 0.035;
  controls.update(dt);
  controls.focusPoint(focus);
  if (AERIAL) ortho.update(focus, camera.position.y);
  // dynamic near plane for depth precision
  const alt = Math.max(0.5, camera.position.y - heightAt(camera.position.x, camera.position.z) * 0);
  camera.near = THREE.MathUtils.clamp(alt * 0.01, 0.1, 4); camera.updateProjectionMatrix();
  env.update(dt, S.simUtc, camera, {
    timeScale: S.paused ? 0 : S.timeScale, snowMode: S.snowMode, snowManual: S.snowManual, reportSnow, reportFalling, weatherAuto: S.weatherMode === 'auto',
    temp: curTemp, localHours: L.hours, focus, fogScale: 1, exposure: 1, envScale: 1,
  });
  envFirst = false;
  const wday = new Date(Date.UTC(L.year, L.month, L.day)).getUTCDay();
  act = activity(L.hours, wday);
  const w = env.w; const q = QUALITY[S.quality];
  setLift(camera.position); if (city.grass) city.grass.update(camera.position); if (city.areas) city.areas.ground.userData.update(camera.position);
  if (city.details) city.details.userData.update(camera.position);
  if (city.eaves) city.eaves.userData.update(camera.position);
  if (city.fences) city.fences.userData.update(camera.position);
  for (const vm of VEHICLE_MATS) { if (scene.environment && vm.envMap !== scene.environment) { const first = !vm.envMap; vm.envMap = scene.environment; if (first) vm.needsUpdate = true; } vm.envMapIntensity = scene.environmentIntensity * 1.7; }
  const weatherCars = 1 - 0.25 * w.snow - 0.1 * w.rain;
  if (transit) { transit.on = !liveOn; transit.update(dt, S.simUtc + L.offset * 3600000, S.paused ? 0 : S.timeScale, focus, camera.position, U.uTime.value, { buses: !liveOn }); }
  if (driveCar) {                               // W A S D (or the arrows) drive the car of the 'Jízda autem' view
    const car = driveCar, K = controls.keys, tag = document.activeElement && document.activeElement.tagName, typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    if (!car.live || viewMode !== 'car') { if (car.manual) traffic.sim.release(car); driveCar = null; }
    else if (!typing) {
      const TS = controls.touch && controls.touch.on ? controls.touch : null;          // or the on-screen stick (touch.js)
      const t = Math.max(-1, Math.min(1, (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0) - (TS ? TS.y : 0))), st = Math.max(-1, Math.min(1, (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0) + (TS ? TS.x : 0)));
      if (!car.manual && (Math.abs(t) > 0.15 || Math.abs(st) > 0.15) && !car.plan && !car.man) { traffic.sim.takeOver(car); controls.fAz = 0; }
      // (a tuned car: Shift is its nitro; the space bar stays the handbrake)
      if (car.manual) { const tu = traffic.sim.models[car.mi].tuned; car.input.t = t; car.input.s = st; car.input.hb = K.has('Space') ? 1 : 0; car.input.nos = !!tu && (K.has('ShiftLeft') || K.has('ShiftRight')); if (K.has('KeyR')) traffic.sim.release(car); }
    }
  }
  if (fenceProps) { const dc = viewMode === 'car' ? driveCar : viewMode === 'game' && game && game.state === 'car' ? game.car : null; if (dc && dc.live) fenceProps.update(dc.x, dc.z); }      // (the fences near the car the viewer drives become things a car can break)
  traffic.update(dt, focus, camera.position, { density: S.cars * q.cars * act.cars * weatherCars, speedFactor: 1 - 0.35 * U.uSnow.value - 0.1 * w.rain, time: U.uTime.value, moto: curTemp > 7 && U.uSnow.value < 0.05 && w.rain < 0.6, noBus: liveOn, walker: (viewMode === 'walk' || (viewMode === 'game' && game && game.state === 'foot')) && controls.walk.show ? controls.walk : null });
  // the nitro: flames out of the tuned cars' tailpipes, its roar, and the view widening as the car shoots forward
  { const mine = viewMode === 'car' ? driveCar : viewMode === 'game' && game && game.state === 'car' ? game.car : null, on = !!(mine && mine.live && mine.nos);
    if (nitroFx) nitroFx.update(traffic.sim, camera.position);
    if (skid) skid.update();
    // mud off grass and water off the wheels of the cars that are driven (or knocked loose) near the camera
    if (fx && dt > 0) for (const c of traffic.sim.cars) {
      if (!c.live || !c.manual || Math.abs(c.x - camera.position.x) + Math.abs(c.z - camera.position.z) > 260) continue;
      const sp = Math.hypot(c.vx || 0, c.vz || 0), wd = c.wd || 0, hx = Math.sin(c.yaw), hz = Math.cos(c.yaw), M = traffic.sim.models[c.mi], hw = (M.wid || 1.8) / 2 - 0.2, hb = (c.wb || 2.6) / 2;
      const water = wd > 0.06 && !c.sunk, mud = !water && c.surf === 'soft' && !(c.y > 0.6);
      if (water && !(c.wasWet) && sp > 3) {                     // into the water: a big splash
        for (let i = 0; i < Math.min(60, 12 + sp * 3); i++) { const a = Math.random() * 6.283, s = 1 + Math.random() * (2 + sp * 0.3); fx.add(7, c.x + Math.cos(a) * 1.2, (c.y || 0) + Math.min(wd, 1.2), c.z + Math.sin(a) * 1.2, Math.cos(a) * s + hx * sp * 0.3, 2 + Math.random() * (2 + sp * 0.25), Math.sin(a) * s + hz * sp * 0.3, 0.2 + Math.random() * 0.35, 0.8 + Math.random() * 0.6, 2.4, 0.5, 0, (c.y || 0) + Math.min(wd, 1.2)); }
        if (c === driveCar || (game && game.car === c)) sirens.splash(Math.min(1.5, sp / 8));
      }
      c.wasWet = water;
      if (!(water || mud) || sp < 0.8) continue;
      const k = Math.min(2, (water ? sp / 5 : sp / 9 + (c.skidK || 0) * 1.5 + (c.input && c.input.t > 0.8 && sp < 6 ? 0.8 : 0))) * dt * 18;
      for (let w = 0; w < 4; w++) {
        const front = w < 2, sd = w % 2 ? 1 : -1; if (front && mud && Math.random() < 0.6) continue;
        const lx = sd * hw, lz = front ? hb : -hb, x = c.x + lx * hz + lz * hx, z = c.z - lx * hx + lz * hz;
        fx.wheelSpray(water ? 'water' : 'mud', x, water ? (c.y || 0) + Math.min(wd, 1) : (c.y || 0), z, Math.sign(c.v || 1) * hx, Math.sign(c.v || 1) * hz, sp, k);
      }
    }
    // a car that sank: in the game the player gets out and swims; in the 'Jízda autem' view it is left where it went down
    { const mc = viewMode === 'game' && game && game.state === 'car' ? game.car : viewMode === 'car' ? driveCar : null;
      if (mc && mc.sunk > 1.2 && !mc.sunkSaid) { mc.sunkSaid = true; if (police) police.say('Auto se potopilo'); if (viewMode === 'game') game.exitCar(); } }
    { const sk = mine && mine.live && mine.manual ? mine.skidK || 0 : 0; if (sk > 0.05 || scrSnd) { sirens.screech(sk > 0.05 ? Math.min(1, sk * 1.1) : 0); scrSnd = sk > 0.05; } }
    if (on || nosSnd) { sirens.nitro(on ? 1 : 0); nosSnd = on; }
    if (!fov0) fov0 = camera.fov; nosK += ((on ? 1 : 0) - nosK) * (1 - Math.exp(-dt * (on ? 3 : 1.5)));
    aimK += ((viewMode === 'game' && controls.walk.aimK ? 1 : 0) - aimK) * (1 - Math.exp(-dt * 5));      // (the pistol out: the view closes in a little)
    const f = fov0 + 11 * nosK - 10 * aimK; if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
    if (on) controls.shake = Math.max(controls.shake, 0.035); }
  { const cr = traffic.sim.shared.crash; if (cr && cr !== lastCrash) { lastCrash = cr; controls.shake = Math.min(0.5, cr.k * 0.035); sirens.thud(cr.k);
      // a crash nearby, or somebody run down: the people around take fright and run off (the harder the bang, the farther it carries)
      if (peds && peds.sim && (cr.person || cr.k > 2.2)) peds.sim.scare(cr.x, cr.z, cr.person ? 34 : Math.min(42, 8 + cr.k * 2.4));
      if (fx && cr.k > 3) { fx.sparks(cr.x, 0.55, cr.z, cr.k); if (cr.k > 6) fx.debris(cr.x, 0.7, cr.z, Math.round(4 + cr.k * 0.6), 2 + cr.k * 0.25, [0x1b1d20, 0x2b2e33, 0xcfd6dc, 0x8a1b14, cr.car && cr.car.paint ? new THREE.Color(...cr.car.paint).getHex() : 0x888888], 0.12); } } }
  // a car beaten hard enough smokes from under the bonnet (and the worst of them catch fire)
  if (fx && traffic) {
    for (const c of traffic.sim.cars) { const d = c.dmg; if (!c.live || !d || smokers.has(c)) continue; const tot = d[0] + d[1] * 0.5 + (d[2] + d[3]) * 0.4; if (tot < 0.75) continue;
      const M = traffic.sim.models[c.mi], hl = (M.glen || c.len) / 2, p = { x: 0, y: 0, z: 0 };
      smokers.set(c, fx.smoker(() => { if (!c.live || !c.dmg) { smokers.delete(c); return null; } if (Math.abs(c.x - camera.position.x) + Math.abs(c.z - camera.position.z) > 700) return p.x ? p : null; p.x = c.x + Math.sin(c.yaw) * hl * 0.6; p.z = c.z + Math.cos(c.yaw) * hl * 0.6; p.y = (c.y || 0) + 1.0; return p; }, Math.min(2, tot), tot > 2.6 ? 0.3 : 0)); }
  }
  if (fx) fx.update(S.paused ? 0 : dt, camera.position);
  if (police) { const c = viewMode === 'car' && driveCar && driveCar.manual && driveCar.live ? driveCar : null, PT = viewMode === 'game' && game ? game.target() : c ? { x: c.x, z: c.z, vx: c.vx || 0, vz: c.vz || 0, car: c, foot: false } : null;
    if (crew) crew.update(S.paused ? 0 : dt, PT, camera.position, camera, { hours: L.hours, rain: w.rain, focus });
    police.update(S.paused ? 0 : dt, PT, camera.position, camera); }
  const pplWeather = (1 - 0.55 * w.rain - 0.6 * w.storm) * (curTemp < -5 ? 0.6 : 1);
  // what the camera sees, so that people appear and vanish only out of sight (sim.seen)
  { const sh = peds.sim.shared; if (!sh.frustum) { sh.frustum = new THREE.Frustum(); sh.groundAt = GY; } camera.updateMatrixWorld(); _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); sh.frustum.setFromProjectionMatrix(_pv); sh.camPos = camera.position; }
  const jumper = chute && chute.active;
  if (jumper) { const W = controls.walk; W.x = chute.x; W.z = chute.z; W.y = chute.y; W.yaw = chute.yaw; W.v = 0; W.run = false; W.show = true; W.pose = undefined; W.tilt = 0; W.swim = false; W.fall = chute.phase === 'free' ? 1.3 : 0; }
  else controls.walk.fall = 0;
  if (humans) humans.setWeather(clothTemp, Math.max(U.uSnow.value, w.snow));
  peds.update(dt, focus, camera.position, { density: S.peds * q.peds * act.people * pplWeather, temp: clothTemp, rain: w.rain, snow: U.uSnow.value, night: env.info.nightF, time: U.uTime.value, hours: L.hours, wday, month: L.month, busy: act.people, me: jumper || viewMode === 'walk' || (viewMode === 'game' && game && (game.state === 'foot' || game.state === 'para')) ? controls.walk : null });
  if (waterlife) waterlife.update(dt, camera.position, { nightF: env.info.nightF });
  if (wildlife) wildlife.update(dt, camera.position, { nightF: env.info.nightF, rain: w.rain, month: L.month });
  if (traffic) sirens.update(dt, traffic.sim.cars, (c) => traffic.sim.models[c.mi].id, camera, !S.paused);
  if (city.f3d) city.f3d.update(camera.position);
  if (overflight) { overflight.update(S.paused ? 0 : dt * Math.min(S.timeScale, 4), camera.position, env.info.nightF < 0.3 && w.rain < 0.25 && w.storm < 0.1 && w.snow < 0.3); sirens.drone(S.paused ? 0 : overflight.sound, overflight.dop); }
  // the engine of the plane you fly (the view 'Letadlo', or in the game): coughing into life, then with the throttle
  if (plane) { const flying = viewMode === 'plane' || (game && game.state === 'plane'), st = plane.engStart > 0; const lv = !flying || S.paused || plane.crashed ? 0 : plane.engine ? 0.55 + 0.45 * plane.thr : st ? (Math.sin(plane.engStart * 23) > 0.2 ? 0.45 : 0.08) : 0; sirens.drone(lv, plane.engine ? 0.7 + 0.55 * plane.thr : 0.45, 'own', 0.16); }
  { const cr = S.paused ? 0 : Math.min(S.timeScale, 60); cloudOff[0] += dt * cr * (3 + 14 * w.wind); cloudOff[1] += dt * cr * (1.5 + 6 * w.wind); } setCloud(cloudOff[0] % 1e5, cloudOff[1] % 1e5, w.cloud);
  birds.update(dt, focus, { month: L.month, hour: L.hours, nightF: env.info.nightF, rain: w.rain, count: Math.round(160 * S.birds) });
  liveOn = !!(live && liveAvail && S.live && ((S.realtime && !S.paused && S.timeScale === 1) || window.__liveForce));
  if (live && liveAvail) { if (liveOn && !live.enabled) live.start(); else if (!liveOn && live.enabled) live.stop(); }
  if (liveOn) live.update(dt);
  liveBuses.update(live ? live.list : [], liveOn);
  if (depot) depot.update(transit.depot.parked === undefined ? transit.depot.slots.length : transit.depot.parked, camera.position);
  // the buses the traffic sim does not move (live ones, those standing in the depot) are solid for a driven car
  { const BX = traffic.sim.shared.boxes || (traffic.sim.shared.boxes = Object.assign([], { n: 0 })), drv = traffic.sim.shared.driver; BX.n = 0;
    const put = (x, z, y, yaw, v) => { const b = BX[BX.n] || (BX[BX.n] = {}); b.x = x; b.z = z; b.y = y; b.yaw = yaw; b.v = v; b.hl = busHL; b.hw = busHW; BX.n++; };
    if (drv && drv.live && drv.manual) {
      if (liveOn && live) for (const v of live.list) if (v.kind === 'bus' && Math.abs(v.x - drv.x) + Math.abs(v.z - drv.z) < 60) { const s = Math.sin(v.yaw), c = Math.cos(v.yaw); put(v.x - c * 1.6, v.z + s * 1.6, v.y || 0, v.yaw, Math.min(25, v.speed || 0)); }
      if (depot && transit && transit.depot) { const D = transit.depot, n = D.parked === undefined ? D.slots.length : D.parked; if (Math.abs(depot.cx - drv.x) + Math.abs(depot.cz - drv.z) < 400) for (let i = 0; i < Math.min(n, D.slots.length); i++) { const t = D.slots[i]; if (Math.abs(t.x - drv.x) + Math.abs(t.z - drv.z) < 40) put(t.x, t.z, 0, t.yaw, 0); } }
    } }
  if (S.trains) trains.update(dt, liveOn ? live : null, transit && transit.on ? transit : null);
  updateLive();
  updateTrees();
  updateNear();
  // bloom tuning: strong at night, subtle in daylight
  if (bloomPass) {
    const nf = env.info.nightF;
    bloomPass.strength = 0.12 + 0.55 * nf; bloomPass.threshold = 2.6 - 1.75 * nf; bloomPass.radius = 0.5;
  }
  renderer.info.reset();
  { // the speed of the car or the plane, in large figures above the hint
    let txt = '', extra = '', warn = false;
    if (viewMode === 'car' && driveCar && driveCar.live) { txt = String(Math.round(Math.abs(driveCar.manual ? Math.hypot(driveCar.vx || 0, driveCar.vz || 0) : driveCar.v) * 3.6)); if (traffic.sim.models[driveCar.mi].tuned) extra = nitroTxt(driveCar); }
    else if (viewMode === 'game' && game) { const g = game.speed(); if (g) { txt = g.txt; extra = g.extra; warn = extra === 'HOŘÍ!'; } }
    else if (viewMode === 'plane' && plane) { txt = String(Math.round(plane.v * 3.6)); warn = !plane.ground && !plane.crashed && plane.v < plane.VS * 1.12; extra = warn ? 'PÁDOVÁ RYCHLOST' : `výška ${Math.round(plane.y)} m · plyn ${Math.round(plane.thr * 100)} %`; }
    const key = txt + '|' + extra; if (key !== spShown) { spShown = key; $('speedo').hidden = !txt; $('spV').textContent = txt; const el = $('spX'); el.textContent = extra; el.className = warn ? 'warn' : ''; }
  }
  if (QUALITY[S.quality].bloom) composer.render(); else renderer.render(scene, camera);
  if (bounds) bounds.update(window.innerHeight);
  updateLabels();
  if (closures) closures.update(dt);
  if (binMarks) binMarks.update(camera, window.innerWidth, window.innerHeight);
  // HUD (4x per second)
  hudT -= dt; fpsAcc += dt; fpsN++;
  if (hudT <= 0) {
    hudT = 0.25;
    $('hTime').textContent = fmtTime(L.hours);
    $('hDate').textContent = `${DAYS[new Date(Date.UTC(L.year, L.month, L.day)).getUTCDay()]} ${L.day}. ${MONTHS[L.month]} ${L.year} · ${seasonName(dayOfYear(L.year, L.month, L.day))}`;
    const wl = S.weatherMode === 'auto' ? WEATHER[curWeatherName].label : WEATHER[curWeatherName].label;
    $('hWeather').textContent = `${wl} · ${Math.round(curTemp)} °C${S.weatherMode === 'auto' ? ' (obvykle)' : ''}`;
    // (no names of the parts of the town: the user's wish - hPlace stays hidden)
    const altTxt = viewMode === 'walk' ? 'V úrovni ulice' : `Výška ${Math.round(camera.position.y)} m`;
    $('hAlt').textContent = altTxt + (S.paused ? ' · čas stojí' : S.timeScale > 1 ? ` · čas ×${S.timeScale}` : '');
    const busy = act.cars < 0.12 ? 'noc, ulice skoro prázdné' : act.cars < 0.35 ? 'klid' : act.cars < 0.75 ? 'běžný provoz' : 'špička';
    $('hLife').textContent = `${traffic.active} aut · ${peds.active} lidí v okolí · ${busy}`;
    if (driveCar && viewMode === 'car') $('hint').textContent = driveCar.manual ? (traffic.sim.models[driveCar.mi].tuned ? 'Řídíte · W plyn · S brzda a zpátečka · A D volant · mezerník ruční brzda · Shift NITRO · R jede zase samo' : 'Řídíte · W plyn · S brzda a zpátečka · A D volant · mezerník ruční brzda · R jede zase samo') : 'Vezete se · W A S D převezmete řízení · Tažením se rozhlížíte · Kolečkem vzdálenost';
    if (game && viewMode === 'game') $('hint').textContent = game.hint();
    // on foot by a plane standing on the ground: how to get in
    { const np = nearParkedPlane(); if (np !== hintNearPlane) { if (np) { hintKeep = $('hint').textContent; $('hint').textContent = 'F nastoupit do letadla a nastartovat · pak E plyn, při 90 km/h W'; } else if (hintKeep !== null) { $('hint').textContent = hintKeep; hintKeep = null; } hintNearPlane = np; } }
    if (chute && chute.active && (viewMode === 'plane' || viewMode === 'game')) $('hint').textContent = chute.phase === 'free' ? 'Volný pád · mezerník otevře padák' : 'Padák · A D zatáčení · W rychleji dolů · S brzda (nad zemí podrovnat)';
    else if (plane && viewMode === 'plane') $('hint').textContent = plane.crashed ? `Havárie (${plane.why}) · F vystoupit · R nový start` : plane.engStart > 0 ? 'Startujete motor…' : plane.ground ? (plane.v < 2 ? 'Stojíte · E přidat plyn a rozjet se · A D zatáčení · při 90 km/h zvedněte W · F vystoupit' : 'Na zemi · Q ubrat plyn · mezerník brzdy · F vystoupit, až zastavíte · E plyn, při 90 km/h zvedněte W') : plane.y < 40 ? 'Přistání: Q ubrat plyn · S mírně dolů · nad zemí W srovnat · křídla rovně (A D) · na zemi mezerník brzdy' : 'W nahoru · S dolů · A D náklon · E Q plyn · mezerník brzdy · R nový start';
    else if (nearParkedPlane()) $('hint').textContent = 'F nastoupit do letadla · WASD chůze';
    if (document.activeElement !== $('tod')) $('tod').value = L.hours.toFixed(2);
    $('todV').textContent = fmtTime(L.hours);
    if (S.snowMode === 'auto') { $('snow').value = env.snowCover.toFixed(2); const d = 'auto · ' + real.describe(S.simUtc); if ($('snowV').textContent !== d) $('snowV').textContent = d; }
    const d = new THREE.Vector3(); camera.getWorldDirection(d);
    $('needle').setAttribute('transform', `rotate(${(Math.atan2(d.x, -d.z) * -180 / Math.PI).toFixed(1)})`);
    if (S.stats) { const info = renderer.info; $('stats').textContent = `${Math.round(fpsN / fpsAcc)} fps · ${info.render.calls} vykreslení · ${(info.render.triangles / 1e6).toFixed(2)} mil. trojúhelníků · ${traffic.active} aut · ${peds.active} lidí · ${birds.count} ptáků${dynScale < 1 ? ` · rozlišení ${Math.round(dynScale * 100)} %` : ''}`; }
    fpsAcc = 0; fpsN = 0;
  }
}

init().catch(err => { console.error(err); $('ldErr').textContent = 'Při stavbě města se něco pokazilo: ' + (err && err.message ? err.message : err); });
