// The traffic signs of the city's road passport (data/city/signs.json, see citydata.js): every sign on its post, in the order the
// register gives (the lowest plate first), facing the traffic it speaks to. Posts stand where the city has them; a post that the
// register puts on a lamp pole is the lamp pole, and one on a wall gets a pole all the same. The faces are drawn here, not the
// official pictures (which the portal does not publish): shape and colours by the kind of sign, a pictogram where the register's
// name of the sign confirms it (give way, priority road, stop, no entry, no stopping / no waiting, speed limit, parking, pedestrian
// crossing, one-way street, dead end, paths for pedestrians and cyclists, mandatory directions), the code otherwise. Additional
// plates, direction boards and zone signs carry the register's own wording.
// A car knocks a sign over (sim.js Props: group.userData.knock): the pole holds against a slow push and breaks off at speed. The signs of all
// posts are one mesh per square, so a post that falls is turned about its foot in the vertex shader, from a small texture that says for each
// post how far over it is and which way (uSignFall); only the poles of their own can fall (not the plates on a lamp pole).
import * as THREE from 'three';
import { patch } from './city.js';

const PX = 128;                                                     // pixels to a metre on the atlas
const RED = '#c8201c', BLUE = '#1b4fa0', YELLOW = '#f2c40c', WHITE = '#f6f6f1', BLACK = '#15171a', GREY = '#9a9ea2';
const FONT = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';

// ---------------------------------------------------------------- what a code is: size in metres and shape
// (warning triangles 0.9, prohibition and mandatory discs 0.7, information squares 0.6: the reduced sizes used in towns)
const wrap = (t, per) => { const lines = []; let cur = ''; for (const w of t.split(' ')) { if (cur && (cur + ' ' + w).length > per) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; } if (cur) lines.push(cur); return lines.slice(0, 3); };
function plateOf(code, text = '') {
  const n = parseInt((/^[A-Z]+(\d+)/.exec(code) || [])[1], 10);
  if (text && /^E/.test(code)) { const L = wrap(text, 15).length; return { w: 0.7, h: 0.08 + 0.12 * L, shape: 'extra', text }; }       // an additional plate with its wording: 0.7 m wide, a line is 0.12 m
  if (text && /^IS/.test(code)) return { w: 1.1, h: 0.36, shape: 'board', text };
  if (text && /^IZ/.test(code)) return { w: 0.7, h: 0.85, shape: 'zone', text };
  if (text && /^B20/.test(code)) return { w: 0.7, h: 0.7, shape: 'disc', text };
  if (code === 'P4') return { w: 0.9, h: 0.8, shape: 'tridown' };
  if (code === 'P6') return { w: 0.75, h: 0.75, shape: 'octagon' };
  if (code === 'P2' || code === 'P3') return { w: 0.8, h: 0.8, shape: 'diamond' };
  if (/^P[78]$/.test(code)) return { w: 0.6, h: 0.6, shape: 'info' };
  if (/^A/.test(code) || /^P/.test(code)) return { w: 0.9, h: 0.8, shape: 'tri' };
  if (/^[BC]\d/.test(code)) return { w: 0.7, h: 0.7, shape: 'disc' };
  if (/^IP/.test(code)) return { w: 0.6, h: 0.6, shape: 'info' };
  if (/^IZ/.test(code)) return { w: 0.7, h: 0.85, shape: 'zone' };
  if (/^IS/.test(code)) return { w: n === 3 ? 1.1 : 0.9, h: n === 3 ? 0.32 : 0.4, shape: 'board' };
  if (/^IJ/.test(code)) return { w: 0.6, h: 0.6, shape: 'info' };
  if (/^E(2|9)/.test(code)) return { w: 0.6, h: 0.6, shape: 'extra' };
  if (/^E/.test(code)) return { w: 0.6, h: 0.25, shape: 'extra' };
  return { w: 0.6, h: 0.6, shape: 'extra' };
}

// ---------------------------------------------------------------- drawing (the context is scaled to metres; (0, 0) is the plate's top left corner)
function fillPoly(g, pts, fill, stroke, sw) {
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.lineJoin = 'round'; g.lineWidth = sw; g.strokeStyle = stroke; g.stroke(); }
}
function disc(g, cx, cy, r, fill) { g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); }
function txt(g, s, x, y, size, color = BLACK, maxW = 0) {          // maxW: the text is made smaller until it fits that width (metres)
  g.fillStyle = color; g.font = `700 ${size}px ${FONT}`;
  if (maxW) { const wd = g.measureText(s).width; if (wd > maxW) { size *= maxW / wd; g.font = `700 ${size}px ${FONT}`; } }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
}
function roundRect(g, x, y, w, h, r, fill, stroke, sw) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.lineWidth = sw; g.strokeStyle = stroke; g.stroke(); }
}
function arrow(g, cx, cy, s, color, turn = 0) {                      // an arrow up, turned by `turn` quarter turns clockwise
  g.save(); g.translate(cx, cy); g.rotate(turn * Math.PI / 2);
  fillPoly(g, [[0, -s * 0.5], [s * 0.32, -s * 0.05], [s * 0.12, -s * 0.05], [s * 0.12, s * 0.5], [-s * 0.12, s * 0.5], [-s * 0.12, -s * 0.05], [-s * 0.32, -s * 0.05]], color); g.restore();
}
function walker(g, cx, cy, s, color) {                               // a pedestrian
  disc(g, cx, cy - 0.3 * s, 0.09 * s, color); g.fillStyle = color; g.fillRect(cx - 0.07 * s, cy - 0.19 * s, 0.14 * s, 0.3 * s);
  g.strokeStyle = color; g.lineCap = 'round'; g.lineWidth = 0.065 * s; g.beginPath(); g.moveTo(cx - 0.03 * s, cy + 0.1 * s); g.lineTo(cx - 0.12 * s, cy + 0.38 * s); g.moveTo(cx + 0.03 * s, cy + 0.1 * s); g.lineTo(cx + 0.12 * s, cy + 0.38 * s);
  g.moveTo(cx - 0.07 * s, cy - 0.15 * s); g.lineTo(cx - 0.17 * s, cy + 0.05 * s); g.moveTo(cx + 0.07 * s, cy - 0.15 * s); g.lineTo(cx + 0.17 * s, cy + 0.05 * s); g.stroke();
}
function bike(g, cx, cy, s, color) {                                 // a bicycle
  g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 0.045 * s;
  for (const dx of [-0.24, 0.24]) { g.beginPath(); g.arc(cx + dx * s, cy + 0.1 * s, 0.16 * s, 0, 7); g.stroke(); }
  g.beginPath(); g.moveTo(cx - 0.24 * s, cy + 0.1 * s); g.lineTo(cx - 0.04 * s, cy - 0.12 * s); g.lineTo(cx + 0.14 * s, cy - 0.12 * s); g.lineTo(cx + 0.24 * s, cy + 0.1 * s);
  g.moveTo(cx - 0.04 * s, cy - 0.12 * s); g.lineTo(cx, cy + 0.1 * s); g.lineTo(cx - 0.24 * s, cy + 0.1 * s); g.moveTo(cx + 0.14 * s, cy - 0.12 * s); g.lineTo(cx + 0.1 * s, cy - 0.22 * s); g.stroke();
}
const ZONE = { IZ4: 'OBEC', IZ5a: 'OBYTNÁ ZÓNA', IZ5b: 'KONEC OBYTNÉ ZÓNY', IZ6a: 'PĚŠÍ ZÓNA', IZ6b: 'KONEC PĚŠÍ ZÓNY', IZ8a: 'ZÓNA', IZ8b: 'KONEC ZÓNY' };

// the outline of a plate as a path: the face and its grey back share it
function outline(P) {
  const { w, h, shape } = P, cx = w / 2, cy = h / 2;
  if (shape === 'tri') return [[cx, 0.03], [w - 0.03, h - 0.04], [0.03, h - 0.04]];
  if (shape === 'tridown') return [[0.03, 0.04], [w - 0.03, 0.04], [cx, h - 0.03]];
  if (shape === 'octagon') { const r = w / 2 - 0.02; return Array.from({ length: 8 }, (_, i) => [cx + Math.cos(Math.PI / 8 + i * Math.PI / 4) * r, cy + Math.sin(Math.PI / 8 + i * Math.PI / 4) * r]); }
  if (shape === 'diamond') { const r = w / 2 - 0.01; return [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]]; }
  return null;
}
function drawBack(g, P) {                                            // a plain grey plate of the same shape
  const pts = outline(P);
  if (pts) fillPoly(g, pts, GREY, GREY, 0.12); else if (P.shape === 'disc') disc(g, P.w / 2, P.h / 2, P.w / 2 - 0.01, GREY); else roundRect(g, 0.01, 0.01, P.w - 0.02, P.h - 0.02, 0.04, GREY);
}

function drawFace(g, code, P) {                                      // (P.text: the wording of the plate, if it has one)
  const { w, h, shape } = P, cx = w / 2, cy = h / 2;
  if (shape === 'tri' || shape === 'tridown') {
    const up = shape === 'tri';
    fillPoly(g, outline(P), WHITE, RED, 0.12);
    if (!up) return;
    if (/^A1[12]/.test(code)) walker(g, cx, h * 0.62, 0.75, BLACK);                                           // pedestrians, children, the crossing
    else if (code === 'A22') txt(g, '!', cx, h * 0.62, 0.42);
    else txt(g, code, cx, h * 0.66, 0.2);
  } else if (shape === 'octagon') {
    const pts = outline(P); fillPoly(g, pts, WHITE); fillPoly(g, pts.map(([x, y]) => [cx + (x - cx) * 0.93, cy + (y - cy) * 0.93]), RED); txt(g, 'STOP', cx, cy, 0.22, WHITE);
  } else if (shape === 'diamond') {
    const r = w / 2 - 0.01; fillPoly(g, outline(P), BLACK);
    fillPoly(g, [[cx, cy - r * 0.97], [cx + r * 0.97, cy], [cx, cy + r * 0.97], [cx - r * 0.97, cy]], WHITE);
    fillPoly(g, [[cx, cy - r * 0.78], [cx + r * 0.78, cy], [cx, cy + r * 0.78], [cx - r * 0.78, cy]], code === 'P3' ? WHITE : YELLOW);
    if (code === 'P3') { g.strokeStyle = BLACK; g.lineWidth = 0.025; g.beginPath(); g.moveTo(cx - r * 0.55, cy + r * 0.55); g.lineTo(cx + r * 0.55, cy - r * 0.55); g.stroke(); }
  } else if (shape === 'disc') {
    const r = w / 2 - 0.01;
    if (/^C/.test(code)) {                                           // mandatory: a blue disc
      disc(g, cx, cy, r, WHITE); disc(g, cx, cy, r * 0.94, BLUE);
      const dir = { C2a: 0, C2b: 1, C2c: 3, C3a: 1, C3b: 3, C4a: 1, C4b: 3 }[code];                             // arrows: straight on, right, left (C 2, C 3 and C 4 as the register names them)
      if (code === 'C7a') walker(g, cx, cy + 0.02, 1.15, WHITE);                                                 // path for pedestrians
      else if (code === 'C8a') bike(g, cx, cy, 1.15, WHITE);                                                     // path for cyclists
      else if (code === 'C9a') { walker(g, cx - 0.11, cy, 0.8, WHITE); bike(g, cx + 0.11, cy + 0.02, 0.62, WHITE); }       // shared path
      else if (code === 'C10a') { walker(g, cx - 0.14, cy, 0.8, WHITE); bike(g, cx + 0.14, cy + 0.02, 0.62, WHITE); g.fillStyle = WHITE; g.fillRect(cx - 0.012, cy - 0.22, 0.024, 0.44); }      // divided path
      else if (dir !== undefined) arrow(g, cx, cy, r * 1.15, WHITE, dir);
      else txt(g, code, cx, cy, 0.17, WHITE, w * 0.6);
      return;
    }
    const blue = code === 'B28' || code === 'B29', speed = /^B20a(\d*)$/.exec(code);
    disc(g, cx, cy, r, RED);
    if (code === 'B2') { g.fillStyle = WHITE; g.fillRect(cx - r * 0.7, cy - r * 0.13, r * 1.4, r * 0.26); return; }          // no entry
    disc(g, cx, cy, r * 0.8, blue ? BLUE : WHITE);
    if (speed) {                                                       // the limit is in the wording (the register's code only says B 20a); none: 80
      const m = P.text && /\d{1,3}/.exec(P.text), num = m ? String(Math.min(130, Math.max(5, +m[0]))) : speed[1] || '80';
      txt(g, num, cx, cy + 0.01, num.length > 2 ? 0.3 : 0.38);
    } else if (code === 'B28') { g.strokeStyle = RED; g.lineWidth = r * 0.17; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - r * 0.5, cy - r * 0.5); g.lineTo(cx + r * 0.5, cy + r * 0.5); g.moveTo(cx + r * 0.5, cy - r * 0.5); g.lineTo(cx - r * 0.5, cy + r * 0.5); g.stroke(); }      // no stopping: a cross
    else if (code === 'B29') { g.strokeStyle = RED; g.lineWidth = r * 0.17; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - r * 0.5, cy + r * 0.5); g.lineTo(cx + r * 0.5, cy - r * 0.5); g.stroke(); }                                                                   // no waiting: one slash
    else if (code !== 'B1') txt(g, code, cx, cy, 0.17, BLACK, w * 0.6);
  } else if (shape === 'info') {
    roundRect(g, 0.01, 0.01, w - 0.02, h - 0.02, 0.05, BLUE, WHITE, 0.03);
    if (/^IP1[123]/.test(code)) txt(g, 'P', cx, cy + 0.02, 0.46, WHITE);                                         // parking (and reserved parking)
    else if (/^IP4/.test(code)) arrow(g, cx, cy, h * 0.7, WHITE, /L$/.test(code) ? 3 : /^IP4a/.test(code) ? 1 : 0);    // one-way street
    else if (code === 'IP6') { fillPoly(g, [[cx, h * 0.16], [w * 0.8, h * 0.8], [w * 0.2, h * 0.8]], WHITE); walker(g, cx, h * 0.55, 0.55, BLUE); }   // pedestrian crossing
    else if (/^IP10a/.test(code)) { g.fillStyle = WHITE; g.fillRect(w * 0.2, h * 0.25, w * 0.6, h * 0.12); g.fillRect(cx - w * 0.06, h * 0.25, w * 0.12, h * 0.5); }   // dead end
    else txt(g, code.replace(/^I[PJ]/, ''), cx, cy, 0.22, WHITE, w * 0.8);
  } else if (shape === 'zone') {
    roundRect(g, 0.01, 0.01, w - 0.02, h - 0.02, 0.04, WHITE, BLUE, 0.05);
    const key = (/^IZ\d+[a-z]?/.exec(code) || [''])[0], head = ZONE[key] || ZONE[(/^IZ\d+/.exec(code) || [''])[0]] || 'ZÓNA', hl = wrap(head, 9);
    hl.forEach((l, i) => txt(g, l, cx, h * 0.14 + i * 0.14, 0.14, BLUE, w - 0.1));
    if (P.text) wrap(P.text, 11).forEach((l, i) => txt(g, l, cx, h * 0.14 + hl.length * 0.14 + 0.1 + i * 0.16, 0.14, BLUE, w - 0.1));
  } else if (shape === 'board') {
    roundRect(g, 0.01, 0.01, w - 0.02, h - 0.02, 0.03, WHITE, BLUE, 0.03);
    if (P.text) { const lines = wrap(P.text, 28), sz = Math.min(0.14, (h - 0.06) / lines.length * 0.9); lines.forEach((l, i) => txt(g, l, cx, h / 2 + (i - (lines.length - 1) / 2) * sz * 1.05, sz, BLUE, w - 0.08)); }
    else { g.fillStyle = '#c9ced3'; for (let i = 0; i < 2; i++) g.fillRect(w * 0.08, h * (0.25 + i * 0.28), w * (i ? 0.55 : 0.8), h * 0.14); }
  } else {
    roundRect(g, 0.01, 0.01, w - 0.02, h - 0.02, 0.025, WHITE, BLACK, 0.02);       // additional plates (E) and the rest: white with a black rim
    if (P.text) { const lines = wrap(P.text, 15); lines.forEach((l, i) => txt(g, l, cx, h / 2 + (i - (lines.length - 1) / 2) * 0.12, 0.1, BLACK, w - 0.06)); }
    else txt(g, code, cx, cy, Math.min(0.2, h * 0.5));
  }
}

// ---------------------------------------------------------------- the atlas: one canvas with every face (and the grey backs), packed in rows
function makeAtlas(faces) {                                         // faces: [{ code, text }]
  const cells = faces.map((f) => { const P = plateOf(f.code, f.text); return { code: f.code, P, pw: Math.ceil(P.w * PX), ph: Math.ceil(P.h * PX) }; });
  // a grey back for each shape and size that occurs (so that a round sign is not a grey square from behind)
  const backIx = new Map();
  for (const c of [...cells]) { const k = c.P.shape + ':' + c.P.w + 'x' + c.P.h; if (!backIx.has(k)) { backIx.set(k, cells.length); cells.push({ back: true, P: { w: c.P.w, h: c.P.h, shape: c.P.shape }, pw: c.pw, ph: c.ph }); } }
  const gap = 4; let W = 1024;
  const order = cells.map((c, i) => i).sort((a, b) => cells[b].ph - cells[a].ph);
  const pack = () => { let x = gap, y = gap, rowH = 0; for (const i of order) { const c = cells[i]; if (x + c.pw + gap > W) { x = gap; y += rowH + gap; rowH = 0; } c.x = x; c.y = y; x += c.pw + gap; rowH = Math.max(rowH, c.ph); } return y + rowH + gap; };
  let H = pack(); while (H > W && W < 2048) { W *= 2; H = pack(); }
  const hh = Math.max(16, Math.ceil((H + 12) / 4) * 4);                  // (not a power of two: WebGL 2 takes any size)
  const cv = document.createElement('canvas'); cv.width = W; cv.height = hh; const g = cv.getContext('2d');
  for (const c of cells) { g.save(); g.translate(c.x, c.y); g.scale(PX, PX); g.beginPath(); g.rect(0, 0, c.P.w, c.P.h); g.clip(); try { if (c.back) drawBack(g, c.P); else drawFace(g, c.code, c.P); } catch { /* a face that fails is left empty */ } g.restore(); }
  const grey = { x: W - 10, y: hh - 10 }; g.fillStyle = GREY; g.fillRect(grey.x, grey.y, 8, 8);        // for the posts
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, W, H: hh, cells, grey, backIx, faceCount: faces.length };
}

// ---------------------------------------------------------------- the geometry: per 300 m square one mesh with every plate and post in it
const SQUARE = 300, BOTTOM = 2.1, GAP = 0.03, FRONT = 0.05, BACK = 0.038, POST_R = 0.035, POST_SIDES = 6;
export function buildSigns(data, { texts: withTexts = true } = {}) {            // withTexts false: no wording on the plates (a smaller atlas, for phones; the speed limits keep theirs)
  const { posts, signs } = data, allTexts = data.texts || [], cells = new Map();
  const textOf = (code, ti) => (ti >= 0 && (withTexts || /^B20/.test(code)) ? allTexts[ti] || '' : '');
  // one face for each (code, wording) that occurs
  const faceIx = new Map(), faces = [];
  for (let i = 0; i < signs.length; i += 4) {
    const code = data.codes[signs[i + 1]], text = textOf(code, signs[i + 3]), k = code + '\u0001' + text;
    if (!faceIx.has(k)) { faceIx.set(k, faces.length); faces.push({ code, text }); }
  }
  const A = makeAtlas(faces);
  const cellOf = (x, z) => { const k = Math.floor(x / SQUARE) + ',' + Math.floor(z / SQUARE); let c = cells.get(k); if (!c) cells.set(k, c = { P: [], N: [], U: [], I: [], PI: [], BX: [], x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 }); return c; };
  const byPost = new Map(); for (let i = 0; i < signs.length; i += 4) { let l = byPost.get(signs[i]); if (!l) byPost.set(signs[i], l = []); const code = data.codes[signs[i + 1]]; l.push(faceIx.get(code + '\u0001' + textOf(code, signs[i + 3]))); }          // (already in order from the bottom)
  const greyUV = [(A.grey.x + 4) / A.W, 1 - (A.grey.y + 4) / A.H];
  let nPlates = 0, nPosts = 0, nKnock = 0;
  const fall = [];                                                      // [post state index, x, z] of the poles that can fall
  for (const [pi, list] of byPost) {
    const x = posts[4 * pi] / 10, z = posts[4 * pi + 1] / 10, yaw = posts[4 * pi + 2] / 1000, mount = posts[4 * pi + 3];
    const nx = Math.sin(yaw), nz = Math.cos(yaw), rx = nz, rz = -nx, C = cellOf(x, z);
    C.x0 = Math.min(C.x0, x - 3); C.x1 = Math.max(C.x1, x + 3); C.z0 = Math.min(C.z0, z - 3); C.z1 = Math.max(C.z1, z + 3);
    const v0 = C.P.length / 3, si = posts[4 * pi + 3] !== 1 ? nKnock++ : -1;
    if (si >= 0) fall.push(si, x, z);
    let y = BOTTOM;
    for (const fi of list) {
      const c = A.cells[fi], hw = c.P.w / 2, hh2 = c.P.h / 2, cy = y + hh2, ox = x + nx * FRONT, oz = z + nz * FRONT;
      const u0 = c.x / A.W, u1 = (c.x + c.pw) / A.W, vt = 1 - c.y / A.H, vb = 1 - (c.y + c.ph) / A.H;
      let b = C.P.length / 3;                                          // the front: corners bottom-left, bottom-right, top-right, top-left as seen from the front
      for (const [a, bb] of [[-hw, -hh2], [hw, -hh2], [hw, hh2], [-hw, hh2]]) C.P.push(ox + rx * a, cy + bb, oz + rz * a), C.N.push(nx, 0, nz);
      C.U.push(u0, vb, u1, vb, u1, vt, u0, vt); C.I.push(b, b + 1, b + 2, b, b + 2, b + 3);
      const bc = A.cells[A.backIx.get(c.P.shape + ':' + c.P.w + 'x' + c.P.h)];                            // the back: the plate's grey silhouette, a hair behind
      const bx = x + nx * BACK, bz = z + nz * BACK, bu0 = bc.x / A.W, bu1 = (bc.x + bc.pw) / A.W, bvt = 1 - bc.y / A.H, bvb = 1 - (bc.y + bc.ph) / A.H;
      b = C.P.length / 3;
      for (const [a, bb] of [[-hw, -hh2], [hw, -hh2], [hw, hh2], [-hw, hh2]]) C.P.push(bx + rx * a, cy + bb, bz + rz * a), C.N.push(-nx, 0, -nz);
      C.U.push(bu1, bvb, bu0, bvb, bu0, bvt, bu1, bvt); C.I.push(b, b + 2, b + 1, b, b + 3, b + 2);
      y += c.P.h + GAP; nPlates++;
    }
    if (mount !== 1) {                                                 // a thin six-sided pole up to just above the top plate (a lamp pole carries the plates itself)
      const top = y + 0.04, b = C.P.length / 3;
      for (let k = 0; k < POST_SIDES; k++) { const a = k / POST_SIDES * Math.PI * 2, ax = Math.cos(a), az = Math.sin(a); for (const yy of [0, top]) { C.P.push(x + ax * POST_R, yy, z + az * POST_R); C.N.push(ax, 0, az); C.U.push(greyUV[0], greyUV[1]); } }
      for (let k = 0; k < POST_SIDES; k++) { const a = b + k * 2, c2 = b + ((k + 1) % POST_SIDES) * 2; C.I.push(a, c2, a + 1, a + 1, c2, c2 + 1); }
      nPosts++;
    }
    for (let v = v0, nv = C.P.length / 3; v < nv; v++) C.PI.push(si), C.BX.push(x, z);          // every vertex of this post: which state it follows, and the foot it turns about
  }
  // how far each fallable post is over (x), and which way (y, z: sine and cosine of the direction): one texel a post
  const TW = 512, TH = Math.max(1, Math.ceil(nKnock / TW)), fdata = new Float32Array(TW * TH * 4), ftex = new THREE.DataTexture(fdata, TW, TH, THREE.RGBAFormat, THREE.FloatType);
  ftex.minFilter = ftex.magFilter = THREE.NearestFilter; ftex.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: A.tex, alphaTest: 0.5, roughness: 0.5, metalness: 0.15 }); mat.name = 'signs';
  patch(mat, { uSignFall: { value: ftex } }, {
    vertHead: 'attribute float aPost; attribute vec2 aBase;',
    beginVertex: `if (aPost >= 0.0) {
      vec4 st = texelFetch(uSignFall, ivec2(int(aPost) % 512, int(aPost) / 512), 0);
      if (st.x > 0.0) {                                   // turned about its foot, towards (sin, cos) of the direction, lying flat at tilt 1
        vec3 B = vec3(aBase.x, 0.0, aBase.y), v = transformed - B, ax = vec3(st.z, 0.0, -st.y);
        float th = st.x * 1.5708 * 0.985, c = cos(th), s = sin(th);
        transformed = B + v * c + cross(ax, v) * s + ax * dot(ax, v) * (1.0 - c) + vec3(0.0, 0.04 * st.x, 0.0);
      }
    }`,
  });
  const group = new THREE.Group(); group.name = 'signs'; const parts = [];
  for (const C of cells.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(C.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(C.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(C.U, 2));
    g.setAttribute('aPost', new THREE.Float32BufferAttribute(C.PI, 1)); g.setAttribute('aBase', new THREE.Float32BufferAttribute(C.BX, 2));
    g.setIndex(C.I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3((C.x0 + C.x1) / 2, 4, (C.z0 + C.z1) / 2), Math.hypot(C.x1 - C.x0, C.z1 - C.z0) / 2 + 130);
    const mesh = new THREE.Mesh(g, mat); mesh.castShadow = false; mesh.receiveShadow = false; group.add(mesh); parts.push({ mesh, x0: C.x0, z0: C.z0, x1: C.x1, z1: C.z1, d: 380 });
  }
  const knock = [];
  for (let k = 0; k < fall.length; k += 3) {
    const si = fall[k], o = 4 * si;
    knock.push({ x: fall[k + 1], z: fall[k + 2], yaw: 0, r: 0.13, m: 22, kind: 'pole', down: false, tilt: 0, dir: 0,
      place() { fdata[o] = this.tilt; fdata[o + 1] = Math.sin(this.dir); fdata[o + 2] = Math.cos(this.dir); ftex.needsUpdate = true; } });
  }
  group.userData.parts = parts; group.userData.knock = knock; group.userData.counts = { plates: nPlates, posts: nPosts, faces: A.faceCount, atlas: [A.W, A.H], knockable: knock.length };
  return group;
}

// the places of the priority signs (P 2, P 4, P 6): where the model's own guessed ones are not put (furniture.js)
export function priorityPoints(data) {
  const want = new Set(['P2', 'P4', 'P6']), ok = new Set(); data.codes.forEach((c, i) => { if (want.has(c)) ok.add(i); });
  const out = [], seen = new Set();
  for (let i = 0; i < data.signs.length; i += 4) if (ok.has(data.signs[i + 1]) && !seen.has(data.signs[i])) { seen.add(data.signs[i]); const p = data.signs[i]; out.push(data.posts[4 * p] / 10, data.posts[4 * p + 1] / 10); }
  return out;
}
