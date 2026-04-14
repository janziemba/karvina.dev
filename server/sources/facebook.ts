import { execFile } from 'child_process';
import { join } from 'path';
import { inferEventCategory } from '../lib/eventCategory';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const SOURCE = 'facebook';
const SCRIPT_TIMEOUT = 115_000;

const CZ_MONTHS: Record<string, number> = {
  ledna: 1, února: 2, března: 3, dubna: 4, května: 5, června: 6,
  července: 7, srpna: 8, září: 9, října: 10, listopadu: 11, prosince: 12,
};

const EN_MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

type ParsedDate = { start: string; time?: string };

function todayNoon(): string {
  const now = new Date();
  return toIsoUtcNoon(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function parseFbDateText(text: string): ParsedDate | null {
  const t = text.replace(/\u00a0/g, ' ');

  if (/Právě probíhá/i.test(t)) {
    return { start: todayNoon() };
  }

  const czm = t.match(/(\d{1,2})\.\s+([a-záéíóúůěřťďňšžčý]+)\s+(\d{4})/i);
  if (czm) {
    const day = Number(czm[1]);
    const month = CZ_MONTHS[czm[2].toLowerCase()];
    const year = Number(czm[3]);
    if (month && day >= 1 && day <= 31) {
      const tm = t.match(/(?:v|ve|,)\s*(\d{1,2}):(\d{2})/);
      const time = tm ? `${String(Number(tm[1])).padStart(2, '0')}:${tm[2]}` : undefined;
      return { start: toIsoUtcNoon(year, month, day), time };
    }
  }

  const nm = t.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (nm) {
    const day = Number(nm[1]);
    const month = Number(nm[2]);
    const year = Number(nm[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const tm = t.match(/(?:v|ve|,)\s*(\d{1,2}):(\d{2})/);
      const time = tm ? `${String(Number(tm[1])).padStart(2, '0')}:${tm[2]}` : undefined;
      return { start: toIsoUtcNoon(year, month, day), time };
    }
  }

  // Short numeric from listing: "Po, 27. 4. ve 15:30"
  const shortNum = t.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(?:ve?\s*(\d{1,2}):(\d{2}))?/);
  if (shortNum) {
    const day = Number(shortNum[1]);
    const month = Number(shortNum[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const year = new Date().getFullYear();
      const time = shortNum[3]
        ? `${String(Number(shortNum[3])).padStart(2, '0')}:${shortNum[4]}`
        : undefined;
      return { start: toIsoUtcNoon(year, month, day), time };
    }
  }

  const enm = t.match(/([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (enm) {
    const month = EN_MONTHS[enm[1].toLowerCase()];
    const day = Number(enm[2]);
    const year = Number(enm[3]);
    if (month && day >= 1 && day <= 31) {
      const tm = t.match(/at\s+(\d{1,2}):(\d{2})/i);
      const time = tm ? `${String(Number(tm[1])).padStart(2, '0')}:${tm[2]}` : undefined;
      return { start: toIsoUtcNoon(year, month, day), time };
    }
  }

  return null;
}

const NOISE = /^(Událost vytvořena|Právě probíhá|Nadcházející|Uplynulé|Informace|Diskuze?|Zobrazit|·\s|sledující|Další|\d+\s*(lidé|lidi|osob|má zájem))/i;

function parseCardText(text: string): { title?: string; venue?: string; description?: string } {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

  let title: string | undefined;
  let venue: string | undefined;
  const descParts: string[] = [];

  // The card text typically has: [date line] [title] [venue] [noise...]
  // Title is usually the first "long" non-date, non-noise line.
  for (const line of lines) {
    if (NOISE.test(line)) continue;
    // Skip date-like lines
    if (/^(Po|Út|St|Čt|Pá|So|Ne|Mon|Tue|Wed|Thu|Fri|Sat|Sun)[,\s]/i.test(line)) continue;
    if (/^\d{1,2}\.\s*\d{1,2}\.\s/.test(line)) continue;
    if (/a\s+\d+\s+dalš/i.test(line)) continue;

    if (!title) {
      title = line;
      continue;
    }
    if (!venue) {
      venue = line.slice(0, 200);
      continue;
    }
    descParts.push(line);
  }

  const description = descParts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 2000) || undefined;
  return { title, venue, description };
}

type RawFbCard = {
  fbId: string;
  cardText: string;
  imageUrl: string | null;
  pageLabel: string;
};

function rawToEvent(raw: RawFbCard): AggregatedEvent | null {
  const dateInfo = parseFbDateText(raw.cardText);
  if (!dateInfo) return null;

  const { title, venue, description } = parseCardText(raw.cardText);
  if (!title) return null;

  const combinedText = `${title} ${description ?? ''}`;

  return {
    id: makeEventId([SOURCE, raw.fbId]),
    title,
    description,
    imageUrl: raw.imageUrl || undefined,
    time: dateInfo.time,
    venue,
    start: dateInfo.start,
    url: `https://www.facebook.com/events/${raw.fbId}`,
    source: SOURCE,
    sourceLabel: `${raw.pageLabel} (Facebook)`,
    category: inferEventCategory(combinedText),
  };
}

function runScript(): Promise<RawFbCard[]> {
  const scriptPath = join(process.cwd(), 'scripts', 'scrape-facebook.mjs');
  return new Promise((resolve) => {
    execFile('node', [scriptPath], { timeout: SCRIPT_TIMEOUT, maxBuffer: 5 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (stderr) console.log(stderr.trimEnd());
      if (err) {
        console.error('[facebook] script failed:', err.message);
        resolve([]);
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch {
        console.error('[facebook] invalid JSON output from script');
        resolve([]);
      }
    });
  });
}

export async function fetchFacebookEvents(): Promise<AggregatedEvent[]> {
  const rawCards = await runScript();
  const events: AggregatedEvent[] = [];
  for (const raw of rawCards) {
    const ev = rawToEvent(raw);
    if (ev) events.push(ev);
  }
  return events;
}
