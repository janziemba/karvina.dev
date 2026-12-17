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
// POLICIE on the back of the Czech State Police: white letters out of a canvas, laid on the torso by the shader (humanMaterial)
let _policeTex = null;
function policeTex() {
  if (_policeTex) return _policeTex;
  const c = document.createElement('canvas'); c.width = 384; c.height = 96; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 86px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.fillText('POLICIE', 192, 52, 372);
  _policeTex = new THREE.CanvasTexture(c); _policeTex.colorSpace = THREE.NoColorSpace; _policeTex.minFilter = THREE.LinearMipmapLinearFilter; _policeTex.generateMipmaps = true; _policeTex.anisotropy = 4;
  return _policeTex;
}
function humanMaterial(map, normalMap, bones, lo, rag, F, hh = 1.8, hairOn = 1, atlasX = 3) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.85, metalness: 0, alphaTest: 0.42, side: THREE.DoubleSide });
  m.normalScale.set(1, -1);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBones = { value: bones }; sh.uniforms.uRag = { value: rag }; sh.uniforms.uRagRow = { value: F }; sh.uniforms.uTxt = { value: policeTex() }; sh.uniforms.uHH = { value: hh }; sh.uniforms.uHairOn = { value: hairOn }; sh.uniforms.uAtlasX = { value: atlasX };
    if (lo) sh.defines = { ...(sh.defines || {}), H_LO: 1 };
    sh.vertexShader = 'varying float vHStyle; varying vec3 vHP; uniform float uHH;\n' + SKIN_PARS + sh.vertexShader
      .replace('#include <beginnormal_vertex>', SKIN_MAT + 'vHStyle = iAnim.w; vHP = position;\nvec3 objectNormal = normalize(mat3(hSK) * normal);\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3( tangent.xyz );\n#endif')
      .replace('#include <begin_vertex>', `
        // a face of its own for each person (the fraction of iAnim.w is a seed): the head is wider or narrower, taller or shorter, deeper or flatter, by a few per cent
        float hsd = fract(iAnim.w) / 0.45, hs1 = fract(hsd * 7.31 + 0.13), hs2 = fract(hsd * 13.17 + 0.57), hs3 = fract(hsd * 5.73 + 0.91);
        float hk = smoothstep(0.835 * uHH, 0.875 * uHH, position.y);
        vec3 hcen = vec3(0., 0.925 * uHH, 0.02), hsc = vec3(1. + (hs1 - 0.5) * 0.16, 1. + (hs2 - 0.5) * 0.10, 1. + (hs3 - 0.5) * 0.10);
        vec3 transformed = (hSK * vec4(mix(position, hcen + (position - hcen) * hsc, hk), 1.)).xyz;`);
    // the specular level (normal map alpha) makes skin and fabric a little glossier than the rough cloth
    // uniform styles (iAnim.w, set per figure), worked out from the blue cloth of the police figure and from where on the body the point is (vHP: its
    // position in the bind pose, in metres; this avatar is 1.81 m tall, the waist is at 1.0, the shoulders at 1.45, the cap starts at 1.69):
    //   1 the patrol of the Czech police: nearly black navy with a black load-bearing vest;  2 the traffic police: a lime high-visibility jacket with silver
    //   bands, dark trousers and the dark cap; both of the State Police carry POLICIE across the back;  3 the rescue service: red;  4 the municipal police: a navy shirt under a lime vest with silver bands.
    // Skin is red-orange, so it is left as it is.
    sh.fragmentShader = 'varying float vHStyle; varying vec3 vHP; uniform sampler2D uTxt; uniform float uHH, uHairOn, uAtlasX;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      #ifdef USE_MAP
      float mxc = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), mnc = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)), satc = (mxc - mnc) / max(mxc, 0.001);
      float cloth = step(diffuseColor.r + 0.02, diffuseColor.b) * smoothstep(0.1, 0.2, satc), lumc = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
      float stl0 = floor(vHStyle), civ = step(9.5, stl0), stl = stl0 - 10. * civ, hsd = fract(vHStyle) / 0.45, hs2 = fract(hsd * 13.17 + 0.57), hs3 = fract(hsd * 5.73 + 0.91);
      float sn = 1.811 / uHH, yy = vHP.y * sn, ax = abs(vHP.x) * sn;                    // (the height and the width in the metres of the 1.81 m police figure all the thresholds below are in)
      // the atlas tiles of an ordinary figure: the body, the head, and the hair (an alpha card); uAtlasX is 0 for the figures with a 3x2 atlas (police, fire)
      float tcol = floor(vMapUv.x * uAtlasX), has = step(0.5, uAtlasX), bodyT = has * (1. - step(0.5, tcol)), headT = has * step(0.5, tcol) * step(tcol, 1.5), opT = has * step(1.5, tcol);
      // the skin a little lighter or darker, and the hair of the colour that is this person's (the hair of uniformed crews is under their caps and left alone)
      float skin = step(diffuseColor.g + 0.015, diffuseColor.r) * step(diffuseColor.b + 0.01, diffuseColor.g) * smoothstep(0.16, 0.28, satc) * smoothstep(0.2, 0.34, lumc);
      diffuseColor.rgb *= mix(vec3(1.), vec3(1. + (hs2 - 0.5) * 0.26, 1. + (hs2 - 0.5) * 0.18, 1. + (hs2 - 0.5) * 0.1), skin);
      float headHair = (has > 0.5 ? headT : step(0.86 * uHH, vHP.y)) * step(1.69, yy) * (1. - smoothstep(0.2, 0.32, lumc)) * smoothstep(0.045, 0.1, lumc) * (1. - cloth) * (1. - skin);
      float hairM = uHairOn * min(1., opT + headHair);
      vec3 hcol = hs3 < 0.12 ? vec3(0.06, 0.055, 0.05) : hs3 < 0.42 ? vec3(0.24, 0.14, 0.08) : hs3 < 0.7 ? vec3(0.36, 0.22, 0.11) : hs3 < 0.85 ? vec3(0.52, 0.37, 0.2) : hs3 < 0.95 ? vec3(0.8, 0.62, 0.34) : hs3 < 0.985 ? vec3(0.66, 0.24, 0.09) : vec3(0.55);
      diffuseColor.rgb = mix(diffuseColor.rgb, hcol * (0.4 + 2. * lumc), hairM * 0.9 * step(0.001, fract(vHStyle)));
      // an ordinary figure in uniform (styles 11, 12, 14, 13: the same as 1, 2, 4, 3 on the police figure): not the blue cloth but the whole body tile is the uniform, the head and the hands are not
      if (civ > 0.5) { cloth = bodyT * step(0.1, yy) * step(yy, 1.51) * (1. - smoothstep(0.5, 0.56, ax)); lumc = clamp(lumc, 0.1, 0.45); }
      if (stl > 0.5) {
        float top = step(0.98, yy), cap = step(1.69, yy), body = top * (1. - cap);
        float torso = body * step(yy, 1.47) * (1. - smoothstep(0.17, 0.21, ax));              // (not the arms: in the bind pose they hang out to the sides)
        float chestBand = step(1.26, yy) * step(yy, 1.305) + step(1.07, yy) * step(yy, 1.115);
        // POLICIE across the back, between the shoulder blades (the State Police: styles 1 and 2; the municipal police have no such line here)
        float backText = cloth * step(vHP.z * sn, 0.) * step(ax, 0.165) * step(1.31, yy) * step(yy, 1.415) * step(stl, 2.5) * texture2D(uTxt, vec2(0.5 - vHP.x / 0.33, (yy - 1.31) / 0.105)).a;
        vec3 navy = vec3(0.03, 0.045, 0.09) * (0.7 + 2.2 * lumc), lime = vec3(0.5, 0.68, 0.02) * (0.55 + 1.5 * lumc), silver = vec3(0.5, 0.52, 0.53);
        if (stl < 1.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.017, 0.022, 0.04) * (0.7 + 2.2 * lumc), cloth);
          float pouch = step(0.5, fract(yy * 11.)) * step(0.35, fract(vHP.x * sn * 17. + 0.2)) * step(0.1, ax) * step(ax, 0.17) * step(1.12, yy) * step(yy, 1.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.007, 0.008, 0.01) * (1. + 2. * pouch), cloth * torso);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.8, 0.75), backText);
        } else if (stl < 2.5) {
          float sleeve = body * step(0.21, ax) * (step(0.29, ax) * step(ax, 0.325) + step(0.5, ax) * step(ax, 0.535));
          vec3 jacket = mix(lime, silver, max(chestBand * step(ax, 0.2), sleeve));
          diffuseColor.rgb = mix(diffuseColor.rgb, navy, cloth);
          diffuseColor.rgb = mix(diffuseColor.rgb, jacket, cloth * body);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.018, 0.045), backText);
        } else if (stl > 2.5 && stl < 3.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.06, 0.08) * (0.5 + 2.4 * lumc), cloth);
          float panel = civ * cloth * (body * step(1.34, yy) * step(yy, 1.47) * step(ax, 0.3) + (1. - top) * (step(0.4, yy) * step(yy, 0.47) + step(0.72, yy) * step(yy, 0.79)) * 0.6);      // (a rescue worker's lime shoulders, and bands on the trousers)
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(lime, silver, step(0.5, 1. - top)), panel * 0.9);
        }
        else {
          float vband = step(0.05, ax) * step(ax, 0.095) * step(1.13, yy) * step(yy, 1.45);
          vec3 vest = mix(lime, silver, max(chestBand, vband));
          diffuseColor.rgb = mix(diffuseColor.rgb, navy, cloth);
          diffuseColor.rgb = mix(diffuseColor.rgb, vest, cloth * torso);
        }
        // the caps and boots and the belt of an ordinary figure: the hair on top of the head becomes the cap, the shoes are black, a belt round the waist
        if (civ > 0.5) {
          float capC = min(1., headT * step(1.73, yy) * (1. - skin) + opT * step(1.69, yy)), capOn = 1. - step(2.5, stl) * step(stl, 3.5), capK = stl < 1.5 ? 0.45 : 1.;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.045, 0.09) * capK * (0.7 + 2.2 * lumc), capC * capOn);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.01), bodyT * step(yy, 0.1));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008), cloth * step(0.98, yy) * step(yy, 1.04));
        }
      }
      #endif`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;\n#ifdef USE_NORMALMAP\nroughnessFactor = clamp(0.95 - 0.7 * texture2D(normalMap, vNormalMapUv).a, 0.35, 1.);\n#endif');
  };
  m.customProgramCacheKey = () => 'human6' + (lo ? 'lo' : 'hi');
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
// 99 in 100 people in Karviná are white (the owner's figure; not checked against a census): the avatars of the other looks have a weight of RARE_W, which gives
// about 1 % of the figures (measured: 5.5 % with 0.1; see README). The weight is for the pick among a kind of person (men, women, boys, girls).
const RARE_W = 0.017;
// Most people in Karviná are of Central European looks: the avatars of other looks (East Asian, Middle Eastern, Black) are
// still about, but seldom - a tenth of the weight of the others (the user's wish: the town as its people are)
const RARE = new Set(['Business_Female_01', 'Business_Female_03', 'Female_Adult_03', 'Female_Adult_11', 'Female_Adult_12', 'Business_Male_02', 'Male_Adult_04', 'Male_Adult_09', 'Male_Adult_10', 'Male_Adult_12', 'Male_Adult_17', 'Male_Adult_18', 'Male_Child_02', 'Fire_Male_02']);
const weightOf = (id) => (RARE.has(id) ? RARE_W : 1);
const CREW_NOT = new Set(['Male_Adult_18']);                    // (not for a uniform: its hood hangs over the collar)
const hash = (i) => { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
// What the avatars wear (judged by eye from a picture of each one): LIGHT = short sleeves, a sleeveless top or shorts; WARM = a jacket, a
// hoodie or a coat; the rest (a shirt or blouse with long sleeves, a jumper, a blazer, a suit) is fine in any weather. In the cold or in
// snow nobody in LIGHT is chosen, in the heat nobody in WARM (setWeather); the crews and the children's pool without enough choice keep theirs.
const LIGHT = new Set(['Male_Adult_01', 'Male_Adult_09', 'Male_Adult_11', 'Male_Adult_16', 'Female_Adult_03', 'Female_Adult_08', 'Female_Adult_12', 'Female_Adult_13', 'Female_Adult_17', 'Male_Child_02']);
const WARM = new Set(['Male_Adult_03', 'Male_Adult_04', 'Male_Adult_05', 'Male_Adult_07', 'Male_Adult_10', 'Male_Adult_12', 'Male_Adult_17', 'Male_Adult_18', 'Male_Adult_20', 'Female_Adult_04', 'Female_Adult_07', 'Female_Adult_09']);
const dressOk = (id, wx) => !((wx & 1) && LIGHT.has(id)) && !((wx & 2) && WARM.has(id));      // wx bits: 1 = no light clothes (under 16 C or snow), 2 = no warm ones (from 20 C); bit 4 = cold (under 6 C or snow): jackets more likely
// ---------------------------------------------------------------- carried things
// Some people carry a backpack, a handbag, a shopping bag or (rarely) a box. The things ride on the bones: the bone texture holds, for each frame of each
// clip, a 3x4 matrix per bone that takes a point of the bind pose to where the animation has it, so a thing placed in the bind pose
// (model x bone matrix x its place) goes with the torso (backpack, handbag, box) or swings with the hand (shopping bag). Only for the
// figures within 220 m of the camera walking, standing, running or walking a dog (the player's own figure carries nothing).
let H2F = null;
const half = (u) => { if (!H2F) { H2F = new Float32Array(65536); for (let h = 0; h < 65536; h++) { const e = (h >> 10) & 31, m = h & 1023, sg = h & 32768 ? -1 : 1; H2F[h] = e === 0 ? sg * m * 5.960464477539063e-8 : e === 31 ? (m ? NaN : sg * Infinity) : sg * Math.pow(2, e - 15) * (1 + m / 1024); } } return H2F[u]; };
const CARRY_MODES = new Set([0, 1, 2, 7]);
const CARRY_CAP = 160, CARRY_R2 = 220 * 220;
// who carries what: by the figure's number (fixed), women a handbag or a shopping bag or a backpack, men a backpack, a shopping bag or (1.5 in 100) a box, children a school bag
function carryOf(A, seed) {
  if (A.id === ME) return null;
  const r = hash(seed * 17 + 3), k = A.kind;
  if (k === 'fk' || k === 'mk') return r < 0.3 ? 'pack' : null;
  if (k === 'f') return r < 0.26 ? 'hand' : r < 0.36 ? 'shop' : r < 0.44 ? 'pack' : null;
  if (k === 'm') return r < 0.16 ? 'pack' : r < 0.25 ? 'shop' : r < 0.265 ? 'box' : null;
  return null;
}
const PACK_COL = ['#2f4a6b', '#6b2f2f', '#2f2f33', '#3d5a3a', '#8a5a2b', '#4a3d6b', '#a33a2a'], BAG_COL = ['#c9b99a', '#e6e2d8', '#3a6a4a', '#b0443a', '#2e4a7a', '#d8c25a', '#e8e8e8'], HAND_COL = ['#5a3a28', '#2a2a2e', '#8a2a3a', '#c8a070', '#3a4a6a', '#6a6a70'];
const _bm = new THREE.Matrix4(), _fm = new THREE.Matrix4(), _tm = new THREE.Matrix4(), _cc = new THREE.Color(), _aq = new THREE.Quaternion(), _Yv = new THREE.Vector3(0, 1, 0), _pv = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
const _q3 = new THREE.Quaternion(), _X = new THREE.Vector3(1, 0, 0);

export class Humans {
  // renderer: to choose the texture format; U: the world's uniforms (uTime)
  constructor(renderer, U, opts = {}) {
    this.R = renderer; this.U = U; this.group = new THREE.Group(); this.group.name = 'humans'; this.ready = false; this.av = []; this.byId = {};
    this.carry = {};
    { const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
      const mkc = (name, w, h, d) => { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), mat, CARRY_CAP); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, _cc.set('#ffffff')); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.count = 0; m.visible = false; m.renderOrder = opts.order ?? 10; m.name = 'carry ' + name; this.group.add(m); this.carry[name] = m; };
      mkc('pack', 0.30, 0.40, 0.16); mkc('hand', 0.22, 0.17, 0.09); mkc('shop', 0.26, 0.34, 0.14); mkc('box', 0.36, 0.26, 0.30); }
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
      const mesh = new THREE.InstancedMesh(g, humanMaterial(ctex, ntex, bones, lvl === 'lo', rag, F, a.height, a.kind === 'copm' || a.kind === 'copf' || a.kind === 'fire' ? 0 : 1, a.atlas && a.atlas[1] === 1 ? a.atlas[0] : 0), n); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.customDepthMaterial = humanDepth(ctex, bones, rag, F); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = this.order; mesh.count = 0; mesh.visible = false; this.group.add(mesh); return mesh;
    };
    // room for as many of this one as can be about at once (the children share a few avatars: a school yard is full of them);
    // one that does not fit would be drawn as the old simple figure, which looks like somebody else appearing
    const K = a.kind === 'fk' || a.kind === 'mk' ? 4 : 2.5, capHi = Math.round(this.capHi * K), capLo = Math.round(this.capLo * K);
    const A = { id: a.id, kind: a.kind, height: a.height, clips: a.clips, hi: mk('hi', capHi), lo: mk('lo', capLo), capHi, capLo, nh: 0, nl: 0, skel: a.skel, boneData: bones.image.data, boneCount: B, F, rag, slots: new Array(RAG_ROWS).fill(null) };
    if (a.skel && a.skel.n) {
      const idx = (n) => a.skel.n.indexOf(n), sk = a.skel, arm = (n) => { const i = idx(n); if (i < 0) return null; const h = [sk.h[3 * i], sk.h[3 * i + 1], sk.h[3 * i + 2]], t = [sk.t[3 * i], sk.t[3 * i + 1], sk.t[3 * i + 2]]; return { i, h, d: new THREE.Vector3(t[0] - h[0], t[1] - h[1], t[2] - h[2]).normalize() }; };
      A.carry = { sp: idx('Spine'), sp1: idx('Spine1'), sp2: idx('Spine2'), L: arm('L Hand'), R: arm('R Hand') };
    }
    this.byId[a.id] = A; this.av.push(A);
  }
  // the matrix of bone b in a frame row (the bone texture: B * 3 texels of 4 halves per row, three rows of the 3x4 matrix)
  boneAt(A, row, b, out) { const d = A.boneData, o = (row * A.boneCount * 3 + b * 3) * 4; out.set(half(d[o]), half(d[o + 1]), half(d[o + 2]), half(d[o + 3]), half(d[o + 4]), half(d[o + 5]), half(d[o + 6]), half(d[o + 7]), half(d[o + 8]), half(d[o + 9]), half(d[o + 10]), half(d[o + 11]), 0, 0, 0, 1); return out; }
  // what this figure carries, in the frame between rows ra and rb (a: the blend), with M the matrix of the figure
  carryDraw(A, seed, ra, rb, a, M) {
    const kind = carryOf(A, seed), C = A.carry; if (!kind || !C) return;
    const mesh = this.carry[kind], n = mesh.count; if (n >= CARRY_CAP) return;
    let bone, T = _tm.identity();
    const side = hash(seed * 29 + 11) < 0.5 ? 'L' : 'R', sx = side === 'L' ? 1 : -1;
    if (kind === 'pack') { bone = C.sp2; T.makeTranslation(0, 1.23, -0.15); }
    else if (kind === 'box') { bone = C.sp1; T.makeTranslation(0, 1.08, 0.27); }
    else if (kind === 'hand') { bone = C.sp; T.makeTranslation(sx * 0.27, 0.99, -0.05); }
    else { const H = C[side]; if (!H) return; bone = H.i; _aq.setFromUnitVectors(_Yv, H.d); T.compose(_pv.set(H.h[0] + H.d.x * 0.20, H.h[1] + H.d.y * 0.20, H.h[2] + H.d.z * 0.20), _aq, _one); }
    if (bone < 0) return;
    this.boneAt(A, ra, bone, _bm); if (a > 0.002 && rb !== ra) { this.boneAt(A, rb, bone, _fm); for (let i = 0; i < 16; i++) _bm.elements[i] += (_fm.elements[i] - _bm.elements[i]) * a; }
    _fm.copy(M).multiply(_bm).multiply(T); mesh.setMatrixAt(n, _fm);
    const pal = kind === 'pack' ? PACK_COL : kind === 'hand' ? HAND_COL : kind === 'shop' ? BAG_COL : ['#b8935a', '#a8844f']; mesh.setColorAt(n, _cc.set(pal[Math.floor(hash(seed * 41 + 5) * pal.length) % pal.length]));
    mesh.count = n + 1;
  }
  // the avatar of a person (fixed once chosen); null: none yet (still loading) or none for that kind of person
  // the weather the people are dressed for: temp in °C, snow 0..1 (a little hysteresis, so that nobody flips about a threshold)
  setWeather(temp, snow) {
    const w = this.wx === undefined ? 0 : this.wx;
    const noLight = snow > 0.15 || temp < ((w & 1) ? 17 : 16), noWarm = temp >= ((w & 2) ? 19 : 20), cold = snow > 0.15 || temp < ((w & 4) ? 8 : 6);
    this.wx = (noLight ? 1 : 0) | (noWarm ? 2 : 0) | (cold ? 4 : 0);
  }
  // a figure that is no longer dressed for the weather is changed only where nobody sees it change: far from the camera (or the camera high up)
  canSwap(p) { const c = this.cam; return !this.ragGet(p) && (!c || c.y > 150 || (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > 3025); }
  avatarOf(p) {
    const wx = this.wx === undefined ? 0 : this.wx;
    if (p.rbA !== undefined) {
      if (!p.rbA) return null;
      if (p.rbW === wx || p.t.crew || dressOk(p.rbA, wx)) { p.rbW = wx; return this.byId[p.rbA] || null; }      // (a crew keeps its uniform and face whatever the weather)
      if (!this.canSwap(p)) return this.byId[p.rbA] || null;       // (it keeps its clothes until it is out of sight)
      p.rbA = undefined;                                           // dressed wrongly and out of sight: chosen again below
    }
    const t = p.t, sex = (t.opt && t.opt.sex) || 'm';
    let pool;
    // The police and the rescue service are ordinary figures of the town (each with a face of its own) in uniform: the shader paints the uniform over their clothes
    // (styles +10, see humanMaterial); the police figure with its own equipment (belt, holster) is one of them. Not before all avatars are in (the faces would be those of the first few).
    const crewPool = () => { const all = sex === 'f' ? POOLS.f : POOLS.m; return all.filter((id) => this.byId[id] && !CREW_NOT.has(id)).concat(sex === 'f' || !this.byId.Police_Male_01 ? [] : ['Police_Male_01']); };
    if (t.crew === 'cop') { if (!this.ready) return null; pool = crewPool(); const r = hash(p.i * 13 + 5); p.rbS = r < 0.45 ? 2 : r < 0.8 ? 1 : 4; }   // (the uniform: traffic police 45 %, patrol 35 %, municipal police 20 %)
    else if (t.crew === 'fire') { pool = POOLS.fire.includes('Fire_Male_07') ? ['Fire_Male_07'] : POOLS.fire; }                // (the dark suit with yellow reflective stripes and a yellow helmet, as the Czech brigades wear)
    else if (t.crew === 'medic') { if (!this.ready) return null; pool = crewPool(); p.rbS = 3; }                              // (red, with lime shoulders: the rescue service)
    else if (t.kid) pool = sex === 'f' ? POOLS.fk : POOLS.mk; else pool = POOLS[sex];
    if (!pool || !pool.length) return null;
    if (!t.crew) { const ok = pool.filter((id) => dressOk(id, wx)); if (ok.length) pool = ok; }                    // (dressed for the weather)
    const wt = (id) => weightOf(id) * ((wx & 4) && WARM.has(id) ? 2.5 : 1);
    let tw = 0; for (const id of pool) tw += wt(id);
    let x = hash(p.i * 7 + (p.gen || 0)) * tw, k = 0; for (; k < pool.length - 1; k++) { x -= wt(pool[k]); if (x <= 0) break; }
    const mate = p.buddy && p.buddy.rbA; if (mate && pool[k] === mate && pool.length > 1) { let j = k; do { j = (j + 1) % pool.length; } while (j !== k && RARE.has(pool[j])); k = j; }     // no twins walking together
    const id = pool[k]; if (!this.byId[id]) return null; if ((t.crew === 'cop' || t.crew === 'medic') && id !== 'Police_Male_01') p.rbS += 10; p.rbA = id; p.rbW = wx; return this.byId[id];
  }
  begin() { for (const A of this.av) { A.nh = 0; A.nl = 0; A.ragDirty = false; } for (const k in this.carry) this.carry[k].count = 0; }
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
    mesh.geometry.attributes.iAnim.array.set([A.F + r.slot, A.F + r.slot, 0, ((key && key.rbS) || 0) + 0.45 * hash(((key && key.i) || 0) * 3 + 11)], i * 4);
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
  draw(A, cam, x, y, z, yaw, h, mode, dist, speed, seed, talk, umb, style = 0) {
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
    mesh.geometry.attributes.iAnim.array.set([c.row + fa, c.row + fb, near ? f - Math.floor(f) : 0, style + 0.45 * hash(seed * 3 + 11)], i * 4);
    if (CARRY_MODES.has(mode) && !umb && !style && (near || (x - cam.x) ** 2 + (z - cam.z) ** 2 + (y - cam.y) ** 2 < CARRY_R2)) this.carryDraw(A, seed, c.row + fa, c.row + fb, f - Math.floor(f), _m);
    if (near) A.nh++; else A.nl++;
    return true;
  }
  end() {
    for (const k in this.carry) { const m = this.carry[k]; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
    for (const A of this.av) if (A.ragDirty) A.rag.needsUpdate = true;
    for (const A of this.av) for (const [mesh, n] of [[A.hi, A.nh], [A.lo, A.nl]]) {
      mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.geometry.attributes.iAnim.needsUpdate = true; }
    }
  }
}
export { ME as HUMAN_ME };
