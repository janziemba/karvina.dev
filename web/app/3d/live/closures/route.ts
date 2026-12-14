/**
 * Road closures and restrictions in Karviná for the 3D page (`GET /3d/live/closures`).
 *
 * The source is the national traffic information centre (NDIC, ŘSD), which the city's map portal (gis.karvina.cz, "Uzavírky
 * komunikací") shows; the portal's WFS service gives them as GeoJSON and can filter on the town (`MESTO`). The page cannot
 * ask the city's server for them itself every visit, so this handler does it, keeps the answer for 15 minutes (Next's
 * copy in memory and the CDN's) and hands the page a few kilobytes: for each closure when it starts and ends (ISO, UTC), a short title, the
 * reason and where it is (lines in WGS84).
 *
 * It never fails the build (nothing runs at build time) and never throws at the page: when the city does not answer, the
 * page gets `{ ok: false, closures: [] }` for a minute and then asks again.
 *
 * The terms of reuse of the portal's data are not settled (see app/3d/README.md); this endpoint must not go live before
 * they are.
 */
import { cityGet } from '../../city-https.mjs'; // (the portal's server needs an intermediate certificate added: see there)

const UPSTREAM =
  'https://gis.karvina.cz/services/mapserver/common/ndic/pg/uzavirky/gservice' +
  '?service=WFS&version=1.1.0&request=GetFeature&srsName=EPSG:4326&outputformat=json&cql_filter=' +
  encodeURIComponent("MESTO='Karviná'");

// the 3D model's frame (see public/3d, js/live.js): closures outside its extent (plus 400 m) are left out
const LAT0 = 49.85415, LON0 = 18.5414, KZ = (6378137 * Math.PI) / 180, KX = KZ * Math.cos((LAT0 * Math.PI) / 180);
const BOUNDS = { minX: -6786 - 400, minZ: -4621 - 400, maxX: 4837 + 400, maxZ: 8460 + 400 }; // metres east/south of the origin

type Position = [number, number];
type Geometry = { type: string; coordinates: unknown };
type Feature = { properties?: Record<string, unknown>; geometry?: Geometry | null };

export type Closure = {
  id: string;
  from: string; // ISO, UTC
  to: string;
  state: 'closed' | 'works';
  kind: string; // "uzavřeno", "stavební práce" ...
  why: string; // "práce na inženýrských sítích" ...
  title: string; // where: "ulice Božkova"
  text: string; // the issuer's own wording (shortened)
  detour: string;
  lines: Position[][]; // WGS84 [lon, lat]
};

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** "04.12.2026 07:00" (Prague local time) → ISO UTC; null when it is not that. */
function pragueToIso(s: string): string | null {
  const m = /^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)$/.exec(s);
  if (!m) return null;
  const [, d, mo, y, h, mi] = m.map(Number) as unknown as number[];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // the zone's offset at that moment, from how Prague writes the guessed instant
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(guess - (local - guess)).toISOString();
}

/** "ulice Ciolkovského, část obce Ráj, Karviná, okr. Karviná, uzavřeno, …" → "ulice Ciolkovského, část obce Ráj" */
function titleOf(txt: string, otxt: string): string {
  const head = txt.split(/,\s*okr\./)[0];
  const parts = head.split(',').map((s) => s.trim()).filter((s) => s && !/^v katastru obce/i.test(s) && !/^Karviná$/i.test(s));
  const t = parts.join(', ');
  if (t && !/^(místní |účelová |veřejně přístupná )?komunikace$/i.test(t)) return t.slice(0, 90);
  const first = otxt.replace(/\([^)]*\)/g, '').split(/\s+(?:v obci|z důvodu)\b|\.\s|\.$|,/)[0].trim();      // "Úplná uzavírka místní komunikace - cyklostezky podél řeky Olše (č. 10, 6257) v obci …"
  return (first || t || 'komunikace').slice(0, 90);
}

function linesOf(g: Geometry | null | undefined): Position[][] {
  if (!g) return [];
  const c = g.coordinates as never;
  const pos = (p: unknown): Position | null => (Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number' ? [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6] : null);
  const line = (a: unknown): Position[] => (Array.isArray(a) ? (a.map(pos).filter(Boolean) as Position[]) : []);
  if (g.type === 'LineString') return [line(c)];
  if (g.type === 'MultiLineString') return (c as unknown[]).map(line);
  if (g.type === 'Point') { const p = pos(c); return p ? [[p, p]] : []; }       // a point closure: a line of no length
  if (g.type === 'MultiPoint') return (c as unknown[]).map((p) => { const q = pos(p); return q ? [q, q] : []; });
  return [];
}

function inModel(lines: Position[][]): boolean {
  return lines.some((l) => l.some(([lon, lat]) => {
    const x = (lon - LON0) * KX, z = -(lat - LAT0) * KZ;
    return x >= BOUNDS.minX && x <= BOUNDS.maxX && z >= BOUNDS.minZ && z <= BOUNDS.maxZ;
  }));
}

function convert(features: Feature[]): Closure[] {
  const out: Closure[] = [];
  for (const f of features) {
    const p = f.properties ?? {};
    const from = pragueToIso(str(p.zacatek)), to = pragueToIso(str(p.konec));
    const lines = linesOf(f.geometry).filter((l) => l.length >= 2);
    if (!from || !to || !lines.length || !inModel(lines)) continue;
    const kind = str(p.event_popis1), txt = str(p.txt), otxt = str(p.otxt);
    out.push({
      id: str(p.msgid) || String(p.ogc_fid ?? out.length),
      from,
      to,
      state: /uzav[řr]eno/i.test(kind) ? 'closed' : 'works',
      kind,
      why: str(p.event_popis2),
      title: titleOf(txt, otxt),
      text: otxt.slice(0, 240),
      detour: str(p.objizdka_trasy).slice(0, 160),
      lines,
    });
  }
  out.sort((a, b) => a.from.localeCompare(b.from));
  return out;
}

// the last good answer, kept in this server instance for 10 minutes (the CDN keeps its own copy: Cache-Control below), and served
// again, stale, when the city does not answer
let kept: { at: number; body: object } | null = null;
const KEEP_MS = 10 * 60 * 1000;

export async function GET() {
  try {
    if (!kept || Date.now() - kept.at > KEEP_MS) {
      const res = await cityGet(UPSTREAM, { headers: { 'User-Agent': 'karvina-3d-closures-relay' }, timeoutMs: 20000, maxBytes: 8e6 });
      if (res.status !== 200) throw new Error(`upstream answered ${res.status}`);
      const json = JSON.parse(res.text) as { type?: string; features?: Feature[] };
      if (json.type !== 'FeatureCollection' || !Array.isArray(json.features)) throw new Error('not a FeatureCollection');
      kept = { at: Date.now(), body: { ok: true, updated: new Date().toISOString(), source: 'NDIC (ŘSD) podle mapového portálu Statutárního města Karviná', closures: convert(json.features) } };
    }
    return Response.json(kept.body, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600' } });
  } catch {
    if (kept) return Response.json(kept.body, { headers: { 'Cache-Control': 'public, s-maxage=60' } });
    return Response.json({ ok: false, closures: [] }, { headers: { 'Cache-Control': 'public, s-maxage=60' } });
  }
}
