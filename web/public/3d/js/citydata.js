// Data from the city's own map portal (gis.karvina.cz), read from data/city/ (made by gis-city.mjs of the karvina.dev site;
// see data/city/SOURCES.md). Every file is optional: without one the model is exactly what it was before.
//   lamps.json       the real street-light poles       -> replace the generated lamps near them, with their heights
//   parking.json     parking places the model had none of -> appended to furniture "parked"
//   containers.json  where waste containers stand and how many of which kind -> furniture.js builds those instead of guessed ones
//   signs.json       the traffic signs on their posts -> signs.js builds them (F.citySigns); furniture.js leaves out its guessed priority signs near them

import { priorityPoints } from './signs.js';

const POLE_COVERS = 40;      // m: a generated lamp this close to a real pole stands for it and is dropped

export function loadCityData() {
  const get = (n) => fetch('data/city/' + n + '.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return Promise.all(['lamps', 'parking', 'containers', 'signs'].map(get)).then(([lamps, parking, containers, signs]) => ({ lamps, parking, containers, signs }));
}

const okList = (a, stride) => Array.isArray(a) && a.length >= stride && a.length % stride === 0;

// N.lamps is [x dm, z dm, yaw rad*100] per lamp; the poles are [x, z, yaw, height dm, heads (+8 = historic)].
// Afterwards N.lampMeta tells per lamp its height in m (0 = the usual one) and its kind (0 modern, 1 lantern, 2 as before).
function mergeLamps(N, poles) {
  const P = poles.lamps, np = P.length / 5, own = N.lamps, nOwn = own.length / 3, C = POLE_COVERS, cells = new Map();
  for (let i = 0; i < np; i++) { const k = Math.floor(P[5 * i] / 10 / C) + ',' + Math.floor(P[5 * i + 1] / 10 / C); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(P[5 * i] / 10, P[5 * i + 1] / 10); }
  const covered = (x, z) => {
    const cx = Math.floor(x / C), cz = Math.floor(z / C);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = cells.get((cx + a) + ',' + (cz + b)); if (l) for (let j = 0; j < l.length; j += 2) if (Math.hypot(l[j] - x, l[j + 1] - z) < C) return true; }
    return false;
  };
  const L = [], keep = [];
  for (let i = 0; i < nOwn; i++) if (!covered(own[3 * i] / 10, own[3 * i + 1] / 10)) { L.push(own[3 * i], own[3 * i + 1], own[3 * i + 2]); keep.push(i); }
  const n = keep.length + np, h = new Float32Array(n), kind = new Uint8Array(n).fill(2);
  for (let i = 0; i < np; i++) { L.push(P[5 * i], P[5 * i + 1], P[5 * i + 2]); h[keep.length + i] = P[5 * i + 3] / 10; kind[keep.length + i] = P[5 * i + 4] >= 8 ? 1 : 0; }
  N.lamps = L; N.lampMeta = { h, kind };
  return { poles: np, generatedKept: keep.length, generatedDropped: nOwn - keep.length };
}

// Returns what was applied (for the console), or null.
export function applyCityData(city, N, F) {
  if (!city) return null;
  const done = {};
  try { if (city.lamps && okList(city.lamps.lamps, 5) && city.lamps.lamps.length >= 5 * 500 && N && okList(N.lamps, 3)) done.lamps = mergeLamps(N, city.lamps); } catch (e) { console.warn('city lamps skipped', e); }
  try { if (city.parking && okList(city.parking.bays, 4) && F && okList(F.parked, 4)) { F.parked = F.parked.concat(city.parking.bays); done.parking = { added: city.parking.bays.length / 4, total: F.parked.length / 4 }; } } catch (e) { console.warn('city parking skipped', e); }
  try { const c = city.containers; if (c && okList(c.bins, 4) && okList(c.pads, 4) && F) { F.cityBins = c; done.containers = { bins: c.bins.length / 4, pads: c.pads.length / 4 }; } } catch (e) { console.warn('city containers skipped', e); }
  try { const s = city.signs; if (s && Array.isArray(s.codes) && okList(s.posts, 4) && okList(s.signs, 4) && F) { F.citySigns = s; F.cityPriority = priorityPoints(s); done.signs = { plates: s.signs.length / 4, posts: s.posts.length / 4, codes: s.codes.length }; } } catch (e) { console.warn('city signs skipped', e); }
  return Object.keys(done).length ? done : null;
}
