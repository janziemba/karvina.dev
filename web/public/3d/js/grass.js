// Grass you can see from the side: blades of real geometry on the lawns within a few tens of metres of the camera.
// Blades live in one 20 m tile that is drawn nine times round the camera. Where a blade may stand is decided on the GPU:
// the aerial photo says "vegetation here", and a small top-down picture of the road and path surfaces, redrawn as the
// camera moves, says "not here".
import * as THREE from 'three';
import { patch, ORDER, PLOTS_GLSL } from './city.js';
import { ORTHO_GLSL, orthoUniformNames } from './ortho.js';

const TILE = 20, MASK_R = 64;
export function buildGrass(U, renderer, roadMeshes, blades = 60000, landMesh = null) {
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pos = new Float32Array(blades * 9), root = new Float32Array(blades * 9), hh = new Float32Array(blades * 3), kk = new Float32Array(blades * 3), nor = new Float32Array(blades * 9);
  for (let i = 0; i < blades; i++) {
    const x = rnd() * TILE, z = rnd() * TILE, a = rnd() * Math.PI, w = 0.007 + rnd() * 0.013, h = 0.05 + rnd() * rnd() * 0.15, lx = (rnd() - 0.5) * h * 0.9, lz = (rnd() - 0.5) * h * 0.9, k = rnd();
    const cx = Math.cos(a) * w, cz = Math.sin(a) * w, o = i * 9;
    pos.set([x - cx, 0, z - cz, x + cx, 0, z + cz, x + lx, h, z + lz], o);
    const sg = rnd() < 0.5 ? -1 : 1, fx = -Math.sin(a) * 0.72 * sg, fz = Math.cos(a) * 0.72 * sg, nl = Math.hypot(fx, 0.7, fz);      // facing one side, a little up
    for (let v = 0; v < 3; v++) { root.set([x, 0, z], o + v * 3); nor.set([fx / nl, 0.7 / nl, fz / nl], o + v * 3); kk[i * 3 + v] = k; }
    hh[i * 3 + 2] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aRoot', new THREE.BufferAttribute(root, 3)); g.setAttribute('aH', new THREE.BufferAttribute(hh, 1)); g.setAttribute('aK', new THREE.BufferAttribute(kk, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(TILE / 2, 0, TILE / 2), TILE);

  // top-down picture of the hard surfaces round the camera
  const rt = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false }); rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter; rt.texture.generateMipmaps = false;
  const maskScene = new THREE.Scene();
  const maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false }); maskMat.defines = { NO_TERRAIN: 1 };
  // The ground's own material, drawn from above with U.uMaskPass on (city.js), writes the blades' map: R hard ground,
  // G how tall the grass grows (meadows tall, lawns mown), B how dry, A how light the turf is. Roads, paths, kerbs and
  // rails go over it in white (hard).
  if (landMesh) { const lm = new THREE.Mesh(landMesh.geometry, landMesh.material); lm.frustumCulled = false; maskScene.add(lm); }
  for (const m of roadMeshes) if (m) { const c = new THREE.Mesh(m.geometry, maskMat); c.frustumCulled = false; maskScene.add(c); }
  const maskCam = new THREE.OrthographicCamera(-MASK_R, MASK_R, MASK_R, -MASK_R, 1, 4000); maskCam.up.set(0, 0, -1);
  const uni = { uRoadMask: { value: rt.texture }, uMaskBox: { value: new THREE.Vector3(1e9, 0, 1 / (2 * MASK_R)) }, uPal: U.uPal, uSunCol: U.uSunCol, uSkyZen: U.uSkyZen, uGreen: U.uGreen, uAutumn: U.uAutumn, uLeaf: U.uLeaf, uSnow: U.uSnow, uTime: U.uTime, uWind: U.uWind };
  for (const k of orthoUniformNames()) uni[k] = U[k];

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }); mat.name = 'grass';
  patch(mat, uni, {
    vertHead: '#define ORTHO_VERTEX\n' + ORTHO_GLSL + 'attribute vec3 aRoot; attribute float aH, aK; varying vec3 vGc;',
    beginVertex: /* glsl */`
      vec3 rootW = (modelMatrix * vec4(aRoot, 1.0)).xyz;
      vec4 ph = orthoSample(rootW.xz);
      float veg = ph.a > 0.01 ? photoVeg(ph.rgb) : 1.0;
      if (ph.a < 0.01) ph.rgb = vec3(0.14, 0.2, 0.08);        // no photo: the lawn's own colour; what is not lawn is in the mask (main.js)
      vec2 muv = (rootW.xz - uMaskBox.xy) * uMaskBox.z; muv = vec2(muv.x + 0.5, 0.5 - muv.y);
      vec4 mk = texture2D(uRoadMask, muv); float hardS = mk.r, tall = mk.g, dryG = mk.b, lumG = mk.a / 2.5;
      float dcam = distance(rootW.xz, cameraPosition.xz);
      float gk = smoothstep(0.4, 0.75, veg) * (1.0 - smoothstep(0.03, 0.25, hardS)) * (1.0 - smoothstep(24.0, 36.0, dcam)) * (1.0 - smoothstep(0.1, 0.35, uSnow));
      // very dark photo = under a crown or in deep shade: sparse, short grass
      float lumP = dot(ph.rgb, vec3(0.3, 0.59, 0.11)); gk *= mix(0.45, 1.0, smoothstep(0.03, 0.1, lumP)) * step(aK, 0.35 + 0.65 * smoothstep(0.02, 0.09, lumP));
      vec3 bl = (position - aRoot) * gk * (0.55 + 0.9 * aK) * mix(0.42, 1.3, tall);          // mown lawns 2–12 cm, meadows to 35 cm
      bl.xz += aH * 0.035 * (0.4 + uWind) * vec2(sin(uTime * 1.7 + rootW.x * 0.9 + rootW.z * 0.4), cos(uTime * 1.3 + rootW.z * 1.1));
      transformed = aRoot + bl;
      vNormal = normalize(normalMatrix * mix(normal, vec3(0., 1., 0.), 0.35 + 0.35 * tall));          // a sward is lit much like the ground it covers
      // the colour of the turf under the blade (the ground's own palette, its dryness and lightness), a little darker at
      // the root, lighter and yellower towards the tip
      vec3 hue = mix(uPal[3], mix(uPal[3], vec3(0.62, 0.56, 0.36), 0.65), dryG); float hl = dot(hue, vec3(0.3, 0.59, 0.11));
      vec3 gcol = hue * clamp(lumG, 0.06, 0.4) / max(hl, 0.01);
      if (ph.a > 0.01) gcol = mix(gcol, gradePhoto(ph.rgb, uGreen, uAutumn, uLeaf), 0.5);
      vec3 tip = mix(gcol * vec3(1.2, 1.26, 0.98), gcol * vec3(1.55, 1.45, 0.9), tall * 0.45);          // meadow grass goes straw-coloured at the tips
      vGc = mix(gcol * 0.85, tip, aH) * (1.0 + 0.24 * aK) * 1.12;          // (the ground near by carries its own turf texture, a shade lighter than its plain colour)`,
    fragHead: 'varying vec3 vGc;',
    color: 'diffuseColor.rgb = vGc;',
    // light through the thin blades: the side away from the sun is not black
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (uSkyZen * 0.12 + uSunCol * 0.08);',
  });
  const group = new THREE.Group(); group.name = 'grass'; const tiles = [];
  for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = ORDER.world; group.add(m); tiles.push(m); }
  const prevColor = new THREE.Color(), LAWN = new THREE.Color().setRGB(0, 0.22, 0.3, THREE.LinearSRGBColorSpace);
  const update = (cam) => {
    const on = cam.y < 60 && U.uSnow.value < 0.35; group.visible = on; if (!on) return;
    const bx = Math.floor(cam.x / TILE), bz = Math.floor(cam.z / TILE);
    for (let i = 0; i < 9; i++) tiles[i].position.set((bx + (i % 3) - 1) * TILE, 0.01, (bz + Math.floor(i / 3) - 1) * TILE);
    const mb = uni.uMaskBox.value;
    if (!window.__noMask && (Math.abs(cam.x - mb.x) > 12 || Math.abs(cam.z - mb.y) > 12)) {
      mb.x = Math.round(cam.x); mb.y = Math.round(cam.z);
      maskCam.position.set(mb.x, 2000, mb.y); maskCam.lookAt(mb.x, 0, mb.y); maskCam.updateMatrixWorld();
      const prev = renderer.getRenderTarget(), pa = renderer.autoClear; renderer.getClearColor(prevColor); const al = renderer.getClearAlpha();
      renderer.autoClear = true; renderer.setClearColor(LAWN, 0.3); U.uMaskPass.value = 1; renderer.setRenderTarget(rt); renderer.render(maskScene, maskCam);
      U.uMaskPass.value = 0; renderer.setRenderTarget(prev); renderer.autoClear = pa; renderer.setClearColor(prevColor, al);
    }
  };
  return { group, update, rt };
}
