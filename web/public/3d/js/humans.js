// Realistic people: avatars of the Microsoft Rocketbox library (MIT licence, github.com/microsoft/Microsoft-Rocketbox),
// prepared offline (tools/rb_bake.py, Blender): each avatar is a skinned mesh in two levels of detail with one texture
// atlas (colour with the hair cards' alpha; normal map with the specular level in alpha, both KTX2/UASTC), and the
// skinning matrices of every frame of its motion-captured clips (walking at three paces, strolling, running, standing,
// sitting, on the phone, talking) plus two held poses (aiming, holding a hose), 3x4 floats per bone, in a texture.
// All avatars of a kind are drawn instanced, one draw per avatar and level: the vertex shader reads the bone matrices of
// the instance's two nearest frames and blends the skin. CrowdSim (sim.js) still decides who walks where; actors.js
// hands each person to draw() here and only draws it the old way when this has no avatar or no clip for what it does.
import * as THREE from 'three';
import { Ragdoll, RAG_ROWS } from './ragdoll.js';

const BASE = 'humans/';
// ---------------------------------------------------------------- KTX2 (Basis Universal) on the main thread
let basisP = null;
function basis() {
  if (!basisP) basisP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'js/vendor/basis/basis_transcoder.js';
    s.onload = () => { fetch('js/vendor/basis/basis_transcoder.wasm').then((r) => r.arrayBuffer()).then((wasmBinary) => { const M = { wasmBinary, onRuntimeInitialized: () => { M.initializeBasis(); res(M); } }; window.BASIS(M); }).catch(rej); };
    s.onerror = rej; document.head.append(s);
  });
  return basisP;
}
// the artifact host serves no .bin or .ktx2 files, so each avatar travels inside one lossless greyscale PNG (bin2png.py):
// chunks parsed, inflated, the row filter bytes dropped; 4 bytes of length come first
async function fetchWrapped(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const buf = await r.arrayBuffer(), u8 = new Uint8Array(buf), dv = new DataView(buf); let p = 8, W = 0, H = 0; const idat = [];
  while (p < u8.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...u8.subarray(p + 4, p + 8));
    if (type === 'IHDR') { W = dv.getUint32(p + 8); H = dv.getUint32(p + 12); } else if (type === 'IDAT') idat.push(u8.subarray(p + 8, p + 8 + len)); else if (type === 'IEND') break;
    p += 12 + len;
  }
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const out = new Uint8Array(W * H);
  for (let r = 0; r < H; r++) out.set(raw.subarray(r * (W + 1) + 1, (r + 1) * (W + 1)), r * W);
  const n = new DataView(out.buffer).getUint32(0, true);
  return out.slice(4, 4 + n).buffer;
}
// an avatar's file holds three parts (pack_avatar.py): u32 count, u32 lengths, then the parts padded to 4 bytes
function unpack(buf) {
  const dv = new DataView(buf), n = dv.getUint32(0, true), out = []; let o = 4 + 4 * n;
  for (let i = 0; i < n; i++) { const len = dv.getUint32(4 + 4 * i, true); out.push(buf.slice(o, o + len)); o += len + ((4 - len % 4) % 4); }
  return out;
}
async function loadKTX2(buf, renderer, srgb, url) {
  const M = await basis();
  const k = new M.KTX2File(new Uint8Array(buf)); const done = () => { k.close(); k.delete(); };
  if (!k.isValid() || !k.startTranscoding()) { done(); throw new Error('ktx2 ' + url); }
  const ext = (n) => renderer.extensions.has(n);
  let tf = 13, fmt = THREE.RGBAFormat;                                  // the first the device can sample: ASTC, BC7, BC3, ETC2, else plain RGBA
  if (ext('WEBGL_compressed_texture_astc')) { tf = 10; fmt = THREE.RGBA_ASTC_4x4_Format; }
  else if (ext('EXT_texture_compression_bptc')) { tf = 7; fmt = THREE.RGBA_BPTC_Format; }
  else if (ext('WEBGL_compressed_texture_s3tc')) { tf = 3; fmt = THREE.RGBA_S3TC_DXT5_Format; }
  else if (ext('WEBGL_compressed_texture_etc')) { tf = 1; fmt = THREE.RGBA_ETC2_EAC_Format; }
  const W = k.getWidth(), H = k.getHeight(), L = k.getLevels(), mips = [];
  for (let l = 0; l < L; l++) {
    const li = k.getImageLevelInfo(l, 0, 0), dst = new Uint8Array(k.getImageTranscodedSizeInBytes(l, 0, 0, tf));
    if (!k.transcodeImage(dst, l, 0, 0, tf, 0, -1, -1)) { done(); throw new Error('ktx2 level ' + url); }
    mips.push({ data: dst, width: li.origWidth, height: li.origHeight });
  }
  done();
  let tex;
  if (tf === 13) { tex = new THREE.DataTexture(mips[0].data, W, H, THREE.RGBAFormat); tex.mipmaps = mips; }
  else tex = new THREE.CompressedTexture(mips, W, H, fmt);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; tex.flipY = false; tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- the skin in the shaders
const SKIN_PARS = /* glsl */`
attribute vec4 aSI; attribute vec4 aSW; attribute vec4 iAnim;       // 4 bones and weights; frames A and B, blend
uniform highp sampler2D uBones; uniform highp sampler2D uRag; uniform float uRagRow;
mat4 hBone(int row, float b) { int x = int(b + 0.5) * 3; vec4 r0, r1, r2;
  if (float(row) > uRagRow - 0.5) { int rr = row - int(uRagRow + 0.5); r0 = texelFetch(uRag, ivec2(x, rr), 0); r1 = texelFetch(uRag, ivec2(x + 1, rr), 0); r2 = texelFetch(uRag, ivec2(x + 2, rr), 0); }       // a ragdoll (ragdoll.js)
  else { r0 = texelFetch(uBones, ivec2(x, row), 0); r1 = texelFetch(uBones, ivec2(x + 1, row), 0); r2 = texelFetch(uBones, ivec2(x + 2, row), 0); }
  return mat4(r0.x, r1.x, r2.x, 0., r0.y, r1.y, r2.y, 0., r0.z, r1.z, r2.z, 0., r0.w, r1.w, r2.w, 1.); }
mat4 hSkin(int row) { return hBone(row, aSI.x) * aSW.x + hBone(row, aSI.y) * aSW.y + hBone(row, aSI.z) * aSW.z + hBone(row, aSI.w) * aSW.w; }
`;
const SKIN_MAT = /* glsl */`
  mat4 hSK = hSkin(int(iAnim.x + 0.5));
  #ifndef H_LO
  if (iAnim.z > 0.002) hSK = hSK * (1. - iAnim.z) + hSkin(int(iAnim.y + 0.5)) * iAnim.z;
  #endif
`;
function humanMaterial(map, normalMap, bones, lo, rag, F) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.85, metalness: 0, alphaTest: 0.42, side: THREE.DoubleSide });
  m.normalScale.set(1, -1);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBones = { value: bones }; sh.uniforms.uRag = { value: rag }; sh.uniforms.uRagRow = { value: F };
    if (lo) sh.defines = { ...(sh.defines || {}), H_LO: 1 };
    sh.vertexShader = SKIN_PARS + sh.vertexShader
      .replace('#include <beginnormal_vertex>', SKIN_MAT + 'vec3 objectNormal = normalize(mat3(hSK) * normal);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3( tangent.xyz );\n#endif')
      .replace('#include <begin_vertex>', 'vec3 transformed = (hSK * vec4(position, 1.)).xyz;');
    // the specular level (normal map alpha) makes skin and fabric a little glossier than the rough cloth
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;\n#ifdef USE_NORMALMAP\nroughnessFactor = clamp(0.95 - 0.7 * texture2D(normalMap, vNormalMapUv).a, 0.35, 1.);\n#endif');
  };
  m.customProgramCacheKey = () => 'human' + (lo ? 'lo' : 'hi');
  return m;
}
function humanDepth(map, bones, rag, F) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBones = { value: bones }; sh.uniforms.uRag = { value: rag }; sh.uniforms.uRagRow = { value: F };
    sh.vertexShader = SKIN_PARS + sh.vertexShader.replace('#include <begin_vertex>', SKIN_MAT + 'vec3 transformed = (hSK * vec4(position, 1.)).xyz;');
  };
  m.customProgramCacheKey = () => 'humanDepth';
  return m;
}

// ---------------------------------------------------------------- which avatar for whom
// kinds: m / f adults, mk / fk children, police m/f, fire; the player's own figure
const POOLS = { f: [], m: [], fk: [], mk: [], copm: [], copf: [], fire: [] };      // filled from the manifest (kind of each avatar)
const ME = 'Male_Adult_06';
// Most people in Karviná are of Central European looks: the avatars of other looks (East Asian, Middle Eastern, Black) are
// still about, but seldom - a tenth of the weight of the others (the user's wish: the town as its people are)
const RARE = new Set(['Business_Female_01', 'Business_Female_03', 'Female_Adult_03', 'Female_Adult_11', 'Female_Adult_12', 'Business_Male_02', 'Male_Adult_04', 'Male_Adult_09', 'Male_Adult_10', 'Male_Adult_12', 'Male_Adult_17', 'Male_Adult_18', 'Male_Child_02', 'Fire_Male_02']);
const weightOf = (id) => (RARE.has(id) ? 0.1 : 1);
const hash = (i) => { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
// What the avatars wear (judged by eye from a picture of each one): LIGHT = short sleeves, a sleeveless top or shorts; WARM = a jacket, a
// hoodie or a coat; the rest (a shirt or blouse with long sleeves, a jumper, a blazer, a suit) is fine in any weather. In the cold or in
// snow nobody in LIGHT is chosen, in the heat nobody in WARM (setWeather); the crews and the children's pool without enough choice keep theirs.
const LIGHT = new Set(['Male_Adult_01', 'Male_Adult_09', 'Male_Adult_11', 'Male_Adult_16', 'Female_Adult_03', 'Female_Adult_08', 'Female_Adult_12', 'Female_Adult_13', 'Female_Adult_17', 'Male_Child_02']);
const WARM = new Set(['Male_Adult_03', 'Male_Adult_04', 'Male_Adult_05', 'Male_Adult_07', 'Male_Adult_10', 'Male_Adult_12', 'Male_Adult_17', 'Male_Adult_18', 'Male_Adult_20', 'Female_Adult_04', 'Female_Adult_07', 'Female_Adult_09']);
const dressOk = (id, wx) => wx === 0 ? !LIGHT.has(id) : wx === 2 ? !WARM.has(id) : true;      // wx: 0 cold or snow, 1 mild, 2 hot
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
const _q3 = new THREE.Quaternion(), _X = new THREE.Vector3(1, 0, 0);

export class Humans {
  // renderer: to choose the texture format; U: the world's uniforms (uTime)
  constructor(renderer, U, opts = {}) {
    this.R = renderer; this.U = U; this.group = new THREE.Group(); this.group.name = 'humans'; this.ready = false; this.av = []; this.byId = {};
    // drawn after the flat ground layers (city.js ORDER.world), which are pulled towards the eye and would cover the feet
    this.order = opts.order ?? 10;
    this.capHi = opts.capHi || 12; this.capLo = opts.capLo || 40; this.nearR2 = (opts.near || 32) ** 2; this.mobile = !!opts.mobile;
    this.loading = this.load().catch((e) => { console.warn('humans', e); });
  }
  async load() {
    const man = await (await fetch(BASE + 'index.json')).json();
    for (const a of man.avatars) if (POOLS[a.kind] && a.crowd !== false && a.id !== ME) POOLS[a.kind].push(a.id);     // (the player's own figure is not in the crowd)
    // avatars come in one by one; people are drawn the old way until theirs is there
    // the player's own figure and the uniforms first, then women and men in turn, so that the crowd changes over evenly
    const all = man.avatars.filter((a) => !this.mobile || a.mobile !== false), first = (a) => a.id === ME ? 0 : a.kind === 'copm' || a.kind === 'copf' || a.kind === 'fire' ? 1 : 2;
    const rest = all.filter((a) => first(a) === 2), f = rest.filter((a) => a.kind === 'f' || a.kind === 'fk'), m = rest.filter((a) => !(a.kind === 'f' || a.kind === 'fk'));
    const list = all.filter((a) => first(a) < 2).sort((a, b) => first(a) - first(b));
    for (let k = 0; k < Math.max(f.length, m.length); k++) { if (m[k]) list.push(m[k]); if (f[k]) list.push(f[k]); }
    let i = 0; const next = async () => { while (i < list.length) { const a = list[i++]; try { await this.loadOne(a); } catch (e) { console.warn('avatar', a.id, e); } } };
    await Promise.all([next(), next(), next()]);
    this.ready = true;
  }
  async loadOne(a) {
    const url = BASE + a.id + '.png', [bin, cbuf, nbuf] = unpack(await fetchWrapped(url));
    const [ctex, ntex] = await Promise.all([loadKTX2(cbuf, this.R, true, url), loadKTX2(nbuf, this.R, false, url)]);
    const J = a, part = (n) => { const [off, dt, shape] = J.parts[n], len = shape.reduce((x, y) => x * y, 1); const T = { '<f4': Float32Array, '|i1': Int8Array, '|u1': Uint8Array, '<u2': Uint16Array, '<u4': Uint32Array, '<f2': Uint16Array }[dt]; return new T(bin, off, len); };
    const B = J.bones, F = J.frames, bones = new THREE.DataTexture(part('bones'), B * 3, F, THREE.RGBAFormat, THREE.HalfFloatType);
    bones.minFilter = bones.magFilter = THREE.NearestFilter; bones.needsUpdate = true;
    // the rows the ragdolls write their skins to
    const rag = new THREE.DataTexture(new Float32Array(B * 3 * 4 * RAG_ROWS), B * 3, RAG_ROWS, THREE.RGBAFormat, THREE.FloatType); rag.minFilter = rag.magFilter = THREE.NearestFilter; rag.needsUpdate = true;
    const geo = (lvl) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(part(lvl + '_pos'), 3)); g.setAttribute('normal', new THREE.BufferAttribute(part(lvl + '_nrm'), 3, true));
      g.setAttribute('uv', new THREE.BufferAttribute(part(lvl + '_uv'), 2)); g.setAttribute('aSI', new THREE.BufferAttribute(part(lvl + '_si'), 4)); g.setAttribute('aSW', new THREE.BufferAttribute(part(lvl + '_sw'), 4, true));
      g.setIndex(new THREE.BufferAttribute(part(lvl + '_idx'), 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.2); return g;
    };
    const mk = (lvl, n) => {
      const g = geo(lvl), ia = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); ia.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iAnim', ia);
      const mesh = new THREE.InstancedMesh(g, humanMaterial(ctex, ntex, bones, lvl === 'lo', rag, F), n); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.customDepthMaterial = humanDepth(ctex, bones, rag, F); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = this.order; mesh.count = 0; mesh.visible = false; this.group.add(mesh); return mesh;
    };
    // room for as many of this one as can be about at once (the children share a few avatars: a school yard is full of them);
    // one that does not fit would be drawn as the old simple figure, which looks like somebody else appearing
    const K = a.kind === 'fk' || a.kind === 'mk' ? 4 : 2.5, capHi = Math.round(this.capHi * K), capLo = Math.round(this.capLo * K);
    const A = { id: a.id, kind: a.kind, height: a.height, clips: a.clips, hi: mk('hi', capHi), lo: mk('lo', capLo), capHi, capLo, nh: 0, nl: 0, skel: a.skel, boneData: bones.image.data, boneCount: B, F, rag, slots: new Array(RAG_ROWS).fill(null) };
    this.byId[a.id] = A; this.av.push(A);
  }
  // the avatar of a person (fixed once chosen); null: none yet (still loading) or none for that kind of person
  // the weather the people are dressed for: temp in °C, snow 0..1 (a little hysteresis, so that nobody flips about a threshold)
  setWeather(temp, snow) {
    const w = this.wx === undefined ? 1 : this.wx;
    this.wx = snow > 0.15 || temp < (w === 0 ? 8 : 6) ? 0 : temp >= (w === 2 ? 20 : 22) ? 2 : 1;
  }
  // a figure that is no longer dressed for the weather is changed only where nobody sees it change: far from the camera (or the camera high up)
  canSwap(p) { const c = this.cam; return !this.ragGet(p) && (!c || c.y > 150 || (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > 3025); }
  avatarOf(p) {
    const wx = this.wx === undefined ? 1 : this.wx;
    if (p.rbA !== undefined) {
      if (!p.rbA) return null;
      if (p.rbW === wx || dressOk(p.rbA, wx)) { p.rbW = wx; return this.byId[p.rbA] || null; }
      if (!this.canSwap(p)) return this.byId[p.rbA] || null;       // (it keeps its clothes until it is out of sight)
      p.rbA = undefined;                                           // dressed wrongly and out of sight: chosen again below
    }
    const t = p.t, sex = (t.opt && t.opt.sex) || 'm';
    let pool;
    if (t.crew === 'cop') pool = sex === 'f' && POOLS.copf.length ? POOLS.copf : POOLS.copm; else if (t.crew === 'fire') pool = POOLS.fire;
    else if (t.kid) pool = sex === 'f' ? POOLS.fk : POOLS.mk; else pool = POOLS[sex];
    if (!pool || !pool.length) return null;
    if (!t.crew) { const ok = pool.filter((id) => dressOk(id, wx)); if (ok.length) pool = ok; }                    // (dressed for the weather)
    let tw = 0; for (const id of pool) tw += weightOf(id);
    let x = hash(p.i * 7 + (p.gen || 0)) * tw, k = 0; for (; k < pool.length - 1; k++) { x -= weightOf(pool[k]); if (x <= 0) break; }
    const mate = p.buddy && p.buddy.rbA; if (mate && pool[k] === mate && pool.length > 1) { let j = k; do { j = (j + 1) % pool.length; } while (j !== k && RARE.has(pool[j])); k = j; }     // no twins walking together
    const id = pool[k]; if (!this.byId[id]) return null; p.rbA = id; p.rbW = wx; return this.byId[id];
  }
  begin() { for (const A of this.av) { A.nh = 0; A.nl = 0; A.ragDirty = false; } }
  // ---- ragdolls (ragdoll.js), one per key (a person, the player)
  ragGet(key) { return (this.rags && this.rags.get(key)) || null; }
  // A: the avatar, row: the clip frame it is in, x y z yaw h: where and how tall, vel: the blow, opts: ground, inside, kind
  ragStart(key, A, row, x, y, z, yaw, h, vel, opts = {}) {
    if (!this.rags) this.rags = new Map();
    const old = this.rags.get(key); if (old) return old;
    const slot = A.slots.indexOf(null); if (slot < 0 || !A.skel) return null;
    const s = h / A.height, model = new THREE.Matrix4().compose(_v.set(0, y, 0), _q.setFromAxisAngle(_Y, yaw), _s.set(s, s, s));
    const rd = new Ragdoll(A, row, model, vel, { ...opts, ax: x, az: z }); if (!rd.ok) return null;
    const r = { A, slot, rd, ax: x, az: z, h, y }; A.slots[slot] = r; this.rags.set(key, r); return r;
  }
  ragEnd(key) { const r = this.ragGet(key); if (!r) return; r.A.slots[r.slot] = null; this.rags.delete(key); }
  ragStep(dt) { if (this.rags) for (const r of this.rags.values()) r.rd.step(dt); }
  // the doll drawn this frame (its skin written to its avatar's ragdoll rows)
  ragDraw(key, cam) {
    const r = this.ragGet(key); if (!r) return false;
    const A = r.A, M = r.rd.pose(), D = A.rag.image.data, W = A.boneCount * 12, o0 = r.slot * W;
    for (let b = 0; b < A.boneCount; b++) { const e = M[b].elements, o = o0 + b * 12; D[o] = e[0]; D[o + 1] = e[4]; D[o + 2] = e[8]; D[o + 3] = e[12]; D[o + 4] = e[1]; D[o + 5] = e[5]; D[o + 6] = e[9]; D[o + 7] = e[13]; D[o + 8] = e[2]; D[o + 9] = e[6]; D[o + 10] = e[10]; D[o + 11] = e[14]; }
    A.ragDirty = true;
    const c = r.rd.centre(), x = r.ax + c.x, z = r.az + c.z;
    const near = (x - cam.x) ** 2 + (z - cam.z) ** 2 + (c.y - cam.y) ** 2 < this.nearR2 && A.nh < A.capHi;
    const mesh = near ? A.hi : A.lo, i = near ? A.nh : A.nl; if (!near && i >= A.capLo) return false;
    _m.makeTranslation(r.ax, 0, r.az); mesh.setMatrixAt(i, _m);
    mesh.geometry.attributes.iAnim.array.set([A.F + r.slot, A.F + r.slot, 0, 0], i * 4);
    if (near) A.nh++; else A.nl++;
    return true;
  }
  // A figure in a clip frame (row) with its arms or a leg moved by hand (moves.js: a punch, a kick, a pistol held out):
  // a doll made afresh each frame from that frame, fn(doll) moves its points, and it is drawn from one of the avatar's ragdoll
  // rows like a ragdoll (key: whose; poseEnd(key) frees the row)
  rowOf(A, cam, x, y, z, yaw, h, mode, dist, speed, seed) { this.dry = true; const ok = this.draw(A, cam, x, y, z, yaw, h, mode, dist, speed, seed, false, false); this.dry = false; return ok ? this.lastRow : -1; }
  poseDraw(key, A, row, x, y, z, yaw, h, fn, cam) {
    if (!this.rags) this.rags = new Map();
    let r = this.rags.get(key);
    if (r && r.A !== A) { this.ragEnd(key); r = null; }
    if (!r) { const slot = A.slots.indexOf(null); if (slot < 0 || !A.skel) return false; r = { A, slot, rd: null, ax: x, az: z, h, y, posed: true }; A.slots[slot] = r; this.rags.set(key, r); }
    const s = h / A.height, model = new THREE.Matrix4().compose(_v.set(0, y, 0), _q.setFromAxisAngle(_Y, yaw), _s.set(s, s, s));
    const rd = new Ragdoll(A, row, model, null, { ax: x, az: z }); if (!rd.ok) { this.ragEnd(key); return false; }
    rd.sleep = true; r.rd = rd; r.ax = x; r.az = z; fn(rd);
    return this.ragDraw(key, cam);
  }
  // one person: x, y, z, yaw, height wanted (m), what it does; returns false when it cannot be drawn this way
  // mode: 0 walk, 1 stand, 2 run, 3 cycle, 4 sit, 6 push a pram, 7 walk a dog, 11 on the phone, 12 aiming, 13 hose
  // dist: metres walked (for the step; for cycling the turn of the pedals in radians), speed m/s, umb: an umbrella up
  draw(A, cam, x, y, z, yaw, h, mode, dist, speed, seed, talk, umb) {
    this.cam = cam;
    const C = A.clips, T = this.U.uTime.value, tilt = this.tiltNext || 0; let c, t; this.tiltNext = 0;     // (tiltNext: this one figure turned forwards about its feet: a falling jumper)
    const step = (c) => c.dist ? dist / (c.dist * h / A.height) : T / c.dur;
    if (mode === 0 || mode === 7) { c = umb && C.umb ? C.umb : speed < 1.02 ? (C.slow || C.walk) : speed > 1.45 ? (C.fast || C.walk) : C.walk; t = step(c); }
    else if (mode === 6) { c = C.push; if (!c) return false; t = step(c); }
    else if (mode === 2) { c = C.run || C.walk; t = step(c); }
    else if (mode === 3) { c = C.cycle; if (!c) return false; t = dist / 6.2832; }
    else if (mode === 1) { c = umb && C.umbi ? C.umbi : talk ? (C.talk || C.idle) : (seed % 2 ? C.idle2 || C.idle : C.idle); t = (T + seed * 7.13) / c.dur; }
    else if (mode === 4) { c = C.sit; if (!c) return false; t = (T + seed * 5.31) / c.dur; }
    else if (mode === 11) { c = seed % 3 ? C.text || C.phone : C.phone || C.text; if (!c) return false; t = (T + seed * 3.7) / c.dur; }
    else if (mode === 12) { c = C.aim; t = 0; } else if (mode === 13) { c = C.hose; t = 0; }
    if (!c) return false;
    if (this.dry) { this.dry = false; this.lastRow = c.row + Math.floor((t - Math.floor(t)) * c.n) % c.n; return true; }      // (only the frame it would show: poseDraw)
    const near = (x - cam.x) ** 2 + (z - cam.z) ** 2 + (y - cam.y) ** 2 < this.nearR2 && A.nh < A.capHi;
    const mesh = near ? A.hi : A.lo, i = near ? A.nh : A.nl; if (!near && i >= A.capLo) return false;
    const f = (t - Math.floor(t)) * c.n, fa = Math.floor(f) % c.n, fb = (fa + 1) % c.n, s = h / A.height;
    this.lastRow = c.row + fa;              // (the frame a ragdoll would start from)
    _q.setFromAxisAngle(_Y, yaw); if (tilt) _q.multiply(_q3.setFromAxisAngle(_X, tilt)); _m.compose(_v.set(x, y, z), _q, _s.set(s, s, s)); mesh.setMatrixAt(i, _m);
    mesh.geometry.attributes.iAnim.array.set([c.row + fa, c.row + fb, near ? f - Math.floor(f) : 0, 0], i * 4);
    if (near) A.nh++; else A.nl++;
    return true;
  }
  end() {
    for (const A of this.av) if (A.ragDirty) A.rag.needsUpdate = true;
    for (const A of this.av) for (const [mesh, n] of [[A.hi, A.nh], [A.lo, A.nl]]) {
      mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.geometry.attributes.iAnim.needsUpdate = true; }
    }
  }
}
export { ME as HUMAN_ME };
