import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';
import { addCalendarDays, ymdFromParts } from '../lib/calendarDays';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const PROGRAM_URL = 'https://www.kinokarvina.cz/';
const SOURCE = 'kino-centrum';
const LABEL = 'Kina Karviná (Centrum)';
const PRAGUE_TZ = 'Europe/Prague';
const SCRIPT_TIMEOUT = 180_000;

type RawScreening = {
  title: string;
  venue?: string;
  format?: string;
  chip?: string;
  time: string;
  href: string;
  tabLabel: string;
  eventUrl: string | null;
};

type RawFilmMeta = {
  description?: string;
  imageUrl?: string;
};

type RawPayload = {
  screenings: RawScreening[];
  filmMeta: Record<string, RawFilmMeta>;
};

function todayYmdPrague(): { y: number; m: number; d: number; ymd: string } {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: PRAGUE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [y, m, d] = ymd.split('-').map(Number);
  return { y, m, d, ymd };
}

function parseTabDate(
  label: string,
  today: { y: number; m: number; d: number },
): { y: number; m: number; d: number } | null {
  const norm = label.trim().toLowerCase();
  if (norm === 'dnes') {
    return today;
  }
  if (norm === 'zítra') {
    return addCalendarDays(today.y, today.m, today.d, 1);
  }
  const m = norm.match(/(\d{1,2})\.\s*(\d{1,2})\./);
  if (!m) {
    return null;
  }
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  let year = today.y;
  const candidate = ymdFromParts(year, month, day);
  if (candidate < todayYmdPrague().ymd) {
    year += 1;
  }
  return { y: year, m: month, d: day };
}

function parseMovieMeta(formatLine: string | undefined): {
  movieFormat?: string;
  movieLanguage?: string;
  movieAccessibility?: string;
} {
  if (!formatLine) {
    return {};
  }
  const parts = formatLine
    .split('•')
    .map((s) => s.trim())
    .filter(Boolean);
  let movieFormat: string | undefined;
  let movieLanguage: string | undefined;
  let movieAccessibility: string | undefined;
  for (const part of parts) {
    if (/^\dD(\s|$)|projekce/i.test(part)) {
      movieFormat = part;
    } else if (/dabing|titulky|originální|česky|angličtin/i.test(part)) {
      movieLanguage = part;
    } else if (/přístupné|nevhodné|mládeži|letil|ztp|senior/i.test(part)) {
      movieAccessibility = part;
    }
  }
  return { movieFormat, movieLanguage, movieAccessibility };
}

function normalizeVenue(raw: string | undefined): string {
  if (!raw) {
    return 'Kino Centrum';
  }
  const t = raw.trim();
  if (/^kino ex/i.test(t)) {
    return 'Kino Ex (malý sál KD)';
  }
  return t;
}

function runScript(): Promise<RawPayload> {
  const scriptPath = join(process.cwd(), 'scripts', 'scrape-kinokarvina.mjs');
  if (!existsSync(scriptPath)) {
    console.error(`[kinokarvina] script not found at ${scriptPath}`);
    return Promise.resolve({ screenings: [], filmMeta: {} });
  }

  return new Promise((resolve) => {
    execFile(
      'node',
      [scriptPath],
      { timeout: SCRIPT_TIMEOUT, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (stderr) {
          console.log(stderr.trimEnd());
        }
        if (err) {
          console.error(`[kinokarvina] script failed: ${err.message}`);
          resolve({ screenings: [], filmMeta: {} });
          return;
        }
        if (!stdout?.trim()) {
          console.error('[kinokarvina] script returned empty stdout');
          resolve({ screenings: [], filmMeta: {} });
          return;
        }
        try {
          resolve(JSON.parse(stdout) as RawPayload);
        } catch (e) {
          console.error(`[kinokarvina] JSON parse failed: ${e}`);
          resolve({ screenings: [], filmMeta: {} });
        }
      },
    );
  });
}

function rawToEvents(payload: RawPayload): AggregatedEvent[] {
  const today = todayYmdPrague();
  const out: AggregatedEvent[] = [];

  for (const row of payload.screenings) {
    const dateParts = parseTabDate(row.tabLabel, today);
    if (!dateParts) {
      continue;
    }
    const ymd = ymdFromParts(dateParts.y, dateParts.m, dateParts.d);
    const start = toIsoUtcNoon(dateParts.y, dateParts.m, dateParts.d);
    const hmMatch = row.time.match(/^(\d{1,2}):(\d{2})$/);
    if (!hmMatch) {
      continue;
    }
    const hm = `${String(Number(hmMatch[1])).padStart(2, '0')}:${hmMatch[2]}`;
    const url = row.eventUrl ?? PROGRAM_URL;
    const meta = payload.filmMeta[row.title];
    const { movieFormat, movieLanguage, movieAccessibility } = parseMovieMeta(row.format);

    out.push({
      id: makeEventId([SOURCE, url, ymd, hm]),
      title: row.title,
      time: hm,
      venue: normalizeVenue(row.venue),
      start,
      url,
      source: SOURCE,
      sourceLabel: LABEL,
      category: 'kino',
      description: meta?.description,
      imageUrl: meta?.imageUrl,
      ...(movieFormat ? { movieFormat } : {}),
      ...(movieLanguage ? { movieLanguage } : {}),
      ...(movieAccessibility ? { movieAccessibility } : {}),
    });
  }

  return out;
}

export async function fetchKinoKarvinaEvents(): Promise<AggregatedEvent[]> {
  const payload = await runScript();
  const events = rawToEvents(payload);
  console.log(`[kinokarvina] parsed ${events.length} screenings`);
  return events;
}
