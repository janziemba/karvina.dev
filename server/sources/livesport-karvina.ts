import { fetchWithTimeout } from '../lib/http';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const SOURCE = 'livesport';
const LABEL = 'LiveSport.cz';

type TeamFeed = {
  participantId: string;
  programUrl: string;
  shortLabel: string;
  durationMinutes: number;
  homeVenue?: string;
  venueNote?: string;
  websiteUrl?: string;
};

const TEAM_IMAGES: Record<string, string> = {
  'MFK Karviná':
    'https://w0.peakpx.com/wallpaper/566/275/HD-wallpaper-mfk-karvina-logo-creative-art-green-and-white-checkered-flag-czech-football-club-czech-first-league-emblem-silk-texture-karvina-czech-republic-football.jpg',
  'HCB Karviná':
    'https://www.hcb-karvina.cz/files/articles_photo/3268_logos.jpg',
};

const TEAMS: TeamFeed[] = [
  {
    participantId: 'dKoDZLRL',
    programUrl: 'https://www.livesport.cz/tym/mfk-karvina/dKoDZLRL/program/',
    shortLabel: 'MFK Karviná',
    durationMinutes: 120,
    homeVenue: 'Městský fotbalový stadion',
    websiteUrl: 'https://www.mfkkarvina.cz/index.asp?cover=nezobrazit',
  },
  {
    participantId: 'xb3USRr8',
    programUrl: 'https://www.livesport.cz/tym/karvina/xb3USRr8/program/',
    shortLabel: 'HCB Karviná',
    durationMinutes: 100,
    homeVenue: 'Házenkářská hala STARS',
    websiteUrl: 'https://www.hcb-karvina.cz/',
  },
  {
    participantId: 'KQjRVGTH',
    programUrl: 'https://www.livesport.cz/tym/jastrzebie/KQjRVGTH/program/',
    shortLabel: 'JKH GKS Jastrzębie',
    durationMinutes: 150,
    venueNote: 'Domácí zápasy v Karviné (Stonava); tým polské ligy',
  },
];

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

function extractEmbeddedDataBlobs(html: string): string[] {
  const re = /data:\s*`([\s\S]*?)`/g;
  const found: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (m[1].length > 80) {
      found.push(m[1]);
    }
  }
  return [...new Set(found)];
}

function parseLivesportFields(seg: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = seg.split('¬');
  for (const p of parts) {
    const idx = p.indexOf('÷');
    if (idx <= 0) {
      continue;
    }
    out[p.slice(0, idx)] = p.slice(idx + 1);
  }
  return out;
}

function segmentKind(seg: string): string | null {
  const m = /^([A-Z]{1,3})÷/.exec(seg);
  return m ? m[1] : null;
}

function sportSlugFromSa(sa: string): string {
  const n = Number(sa);
  if (n === 1) {
    return 'fotbal';
  }
  if (n === 4) {
    return 'hokej';
  }
  if (n === 7) {
    return 'hazena';
  }
  return 'sport';
}

function sportSlugFromZl(zl: string | undefined): string | null {
  if (!zl) {
    return null;
  }
  const m = /^\/([^/]+)\//.exec(zl);
  return m ? m[1] : null;
}

function pragueHmFromUnix(sec: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Prague',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(sec * 1000));
}

function isUpcomingOrLiveMatch(fields: Record<string, string>, nowMs: number): boolean {
  if (fields.AB === '3') {
    return false;
  }
  const ad = Number(fields.AD);
  if (!Number.isFinite(ad)) {
    return false;
  }
  const kickoff = ad * 1000;
  if (fields.AB === '2') {
    return kickoff < nowMs + 6 * 3600000;
  }
  return kickoff > nowMs - 3600000;
}

function buildMatchUrl(
  sportSlug: string,
  wu: string,
  px: string,
  wv: string,
  py: string,
): string {
  return `https://www.livesport.cz/zapas/${sportSlug}/${wu}-${px}/${wv}-${py}/`;
}

type ParsedRow = {
  matchId: string;
  fields: Record<string, string>;
  league: string;
  sportSa: string;
  zl: string;
};

function parseRowsFromBlob(blob: string, participantId: string): ParsedRow[] {
  let sportSa = '1';
  let league = '';
  let zl = '';
  const rows: ParsedRow[] = [];
  for (const raw of blob.split('~')) {
    const seg = raw.trim();
    if (!seg) {
      continue;
    }
    const kind = segmentKind(seg);
    const f = parseLivesportFields(seg);
    if (f.SA !== undefined) {
      sportSa = f.SA;
    }
    if (kind === 'ZA') {
      if (f.ZK) {
        league = f.ZK;
      }
      if (f.ZL) {
        zl = f.ZL;
      }
    }
    if (kind === 'AA' && f.AA) {
      if (f.PX !== participantId && f.PY !== participantId) {
        continue;
      }
      rows.push({
        matchId: f.AA,
        fields: f,
        league,
        sportSa,
        zl,
      });
    }
  }
  return rows;
}

function rowToEvent(row: ParsedRow, team: TeamFeed, nowMs: number): AggregatedEvent | null {
  const f = row.fields;
  if (f.PX !== team.participantId) {
    return null;
  }
  if (!isUpcomingOrLiveMatch(f, nowMs)) {
    return null;
  }
  const ad = Number(f.AD);
  if (!Number.isFinite(ad)) {
    return null;
  }
  const homeName = f.AE || f.FH || f.WM || '';
  const awayName = f.AF || f.FK || f.WN || '';
  if (!homeName || !awayName) {
    return null;
  }
  const wu = f.WU ?? '';
  const wv = f.WV ?? '';
  const px = f.PX ?? '';
  const py = f.PY ?? '';
  if (!wu || !wv || !px || !py) {
    return null;
  }
  const slug =
    sportSlugFromZl(row.zl) ?? sportSlugFromSa(row.sportSa);
  const url = buildMatchUrl(slug, wu, px, wv, py);
  const title = `${homeName} – ${awayName}`;
  const startIso = new Date(ad * 1000).toISOString();
  const ymdPrague = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ad * 1000));
  const parts = ymdPrague.split('-').map(Number);
  const y = parts[0];
  const mo = parts[1];
  const d = parts[2];
  const startDayIso =
    y !== undefined && mo !== undefined && d !== undefined
      ? toIsoUtcNoon(y, mo, d)
      : startIso;
  const id = makeEventId([SOURCE, team.participantId, row.matchId, String(ad)]);
  const descParts = [team.shortLabel, row.league].filter(Boolean);
  const description = descParts.join(' · ').slice(0, 400) || undefined;
  return {
    id,
    title,
    description,
    imageUrl: TEAM_IMAGES[team.shortLabel],
    time: pragueHmFromUnix(ad),
    venue: (f.PX === team.participantId && team.homeVenue) ? team.homeVenue : team.venueNote,
    durationMinutes: team.durationMinutes,
    start: startDayIso,
    url: team.websiteUrl ?? url,
    source: SOURCE,
    sourceLabel: LABEL,
    category: 'sport',
  };
}

async function fetchHtml(url: string): Promise<string> {
  const res = await fetchWithTimeout(url, 18000, {
    headers: { 'user-agent': BROWSER_UA },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${url}`);
  }
  return res.text();
}

export async function fetchLivesportKarvinaEvents(): Promise<AggregatedEvent[]> {
  const nowMs = Date.now();
  const byId = new Map<string, AggregatedEvent>();
  const failures: string[] = [];
  for (const team of TEAMS) {
    try {
      const html = await fetchHtml(team.programUrl);
      const blobs = extractEmbeddedDataBlobs(html);
      for (const blob of blobs) {
        const rows = parseRowsFromBlob(blob, team.participantId);
        for (const row of rows) {
          const ev = rowToEvent(row, team, nowMs);
          if (ev) {
            byId.set(ev.id, ev);
          }
        }
      }
    } catch (err) {
      // Other teams still contribute; only report an error if nothing could be fetched at all.
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[livesport] ${team.shortLabel} failed: ${msg}`);
      failures.push(`${team.shortLabel}: ${msg}`);
    }
  }
  if (failures.length === TEAMS.length) {
    throw new Error(`all team feeds failed (${failures.join('; ')})`);
  }
  return [...byId.values()];
}
