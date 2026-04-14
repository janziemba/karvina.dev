import { execFile } from 'child_process';
import { join } from 'path';
import { inferEventCategory } from '../lib/eventCategory';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const SOURCE = 'facebook';
const SCRIPT_TIMEOUT = 55_000;

const CZ_MONTHS: Record<string, number> = {
  ledna: 1, února: 2, března: 3, dubna: 4, května: 5, června: 6,
  července: 7, srpna: 8, září: 9, října: 10, listopadu: 11, prosince: 12,
};

const EN_MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

type ParsedDate = { start: string; time?: string };

function parseFbDateText(text: string): ParsedDate | null {
  const t = text.replace(/\u00a0/g, ' ');

  const czm = t.match(/(\d{1,2})\.\s+([a-záéíóúůěřťďňšžčý]+)\s+(\d{4})/i);
  if (czm) {
    const day = Number(czm[1]);
    const month = CZ_MONTHS[czm[2].toLowerCase()];
    const year = Number(czm[3]);
    if (month && day >= 1 && day <= 31) {
      const tm = t.match(/(?:v|,)\s*(\d{1,2}):(\d{2})/);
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
      const tm = t.match(/(?:v|,)\s*(\d{1,2}):(\d{2})/);
      const time = tm ? `${String(Number(tm[1])).padStart(2, '0')}:${tm[2]}` : undefined;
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

const VENUE_SKIP = /^(Informace|Diskuze?|Pozvat|Podrobnosti|Další|Nadcházející|Uplynulé|Právě probíhá|Po\s|Út\s|St\s|Čt\s|Pá\s|So\s|Ne\s|\d+\s*(lidé|lidi|osob)|Událost\s)/i;

function extractVenue(lines: string[], titleIdx: number): string | undefined {
  for (let i = titleIdx + 1; i < Math.min(titleIdx + 4, lines.length); i++) {
    const l = lines[i].trim();
    if (!l || l.length < 3) continue;
    if (VENUE_SKIP.test(l)) continue;
    if (/^\d{1,2}\.\s/.test(l)) continue;
    if (/^·\s/.test(l)) continue;
    return l.slice(0, 200);
  }
  return undefined;
}

function extractDescription(text: string): string | undefined {
  for (const startMarker of [
    /Veřejná\s*\n\s*·?\s*Kdokoli[^\n]*/i,
    /Public\s*\n\s*·?\s*Anyone[^\n]*/i,
    /Soukromá\s*\n/i,
  ]) {
    const m = text.match(startMarker);
    if (!m) continue;
    const after = text.slice((m.index ?? 0) + m[0].length).trim();
    const endIdx = after.search(/\n(?:Navrhované události|Suggested events|Soukromí|Privacy)/i);
    const desc = (endIdx > 0 ? after.slice(0, endIdx) : after.slice(0, 2000)).trim();
    if (desc.length > 10) return desc.replace(/\s+/g, ' ').slice(0, 2000);
  }
  return undefined;
}

function extractDuration(text: string): number | undefined {
  const m = text.match(/Trvání:\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/i)
    ?? text.match(/Duration:\s*(?:(\d+)\s*hr?)?\s*(?:(\d+)\s*min)?/i);
  if (!m) return undefined;
  const total = Number(m[1] || 0) * 60 + Number(m[2] || 0);
  return total > 0 ? total : undefined;
}

type RawFbEvent = {
  fbId: string;
  title: string;
  ogDesc: string;
  imageUrl: string | null;
  bodyText: string;
  pageLabel: string;
};

function rawToEvent(raw: RawFbEvent): AggregatedEvent | null {
  const dateInfo = parseFbDateText(raw.bodyText) ?? parseFbDateText(raw.ogDesc);
  if (!dateInfo) return null;

  const lines = raw.bodyText.split('\n').map((l) => l.trim());
  const titleIdx = lines.findIndex((l) => l === raw.title);

  const venue = extractVenue(lines, titleIdx >= 0 ? titleIdx : 0);
  const description = extractDescription(raw.bodyText);
  const durationMinutes = extractDuration(raw.bodyText);
  const combinedText = `${raw.title} ${description ?? ''}`;

  return {
    id: makeEventId([SOURCE, raw.fbId]),
    title: raw.title,
    description,
    imageUrl: raw.imageUrl || undefined,
    time: dateInfo.time,
    venue,
    durationMinutes,
    start: dateInfo.start,
    url: `https://www.facebook.com/events/${raw.fbId}`,
    source: SOURCE,
    sourceLabel: `${raw.pageLabel} (Facebook)`,
    category: inferEventCategory(combinedText),
  };
}

function runScript(): Promise<RawFbEvent[]> {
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
  const rawEvents = await runScript();
  const events: AggregatedEvent[] = [];
  for (const raw of rawEvents) {
    const ev = rawToEvent(raw);
    if (ev) events.push(ev);
  }
  return events;
}
