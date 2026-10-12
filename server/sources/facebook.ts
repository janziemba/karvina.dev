import { todayPragueYmd } from '../../lib/formatting';
import { inferEventCategory } from '../lib/eventCategory';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import { runNodeScript } from '../lib/runScript';
import type { AggregatedEvent } from '../types';

const SOURCE = 'facebook';
// The script limits itself to ~2 minutes and prints partial results; this is only the safety net.
const SCRIPT_TIMEOUT = 150_000;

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
  const [y, m, d] = todayPragueYmd().split('-').map(Number);
  return toIsoUtcNoon(y, m, d);
}

/**
 * A detail page lists *other* events after the event itself ("Navrhované události"), some of which
 * may be "Právě probíhá" or carry other dates. Only the text above that section describes the event.
 */
export function mainSection(pageText: string): string {
  const cut = pageText.search(/Navrhované události|Suggested events/i);
  return cut > 0 ? pageText.slice(0, cut) : pageText;
}

/**
 * Reads the date (and time) from a listing card or a detail page header.
 * `allowOngoing`: a listing card says "Právě probíhá" instead of a date for events happening now.
 */
export function parseFbDateText(text: string, { allowOngoing = true } = {}): ParsedDate | null {
  const t = text.replace(/\u00a0/g, ' ');

  if (allowOngoing && /Právě probíhá/i.test(t)) {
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

  const description = descParts.join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*Zobrazit víc\s*/gi, ' ')
    .replace(/\s*See more\s*/gi, ' ')
    .replace(/\s*Zobrazit více\s*/gi, ' ')
    .trim().slice(0, 2000) || undefined;
  return { title, venue, description };
}

/**
 * A photo found on an event page, with what is needed to tell the event's own cover from the
 * thumbnails of other events that Facebook shows on the same page.
 */
export type FbPhoto = {
  /** Largest rendition on offer (last `srcset` entry, otherwise `src`). */
  url: string;
  /** Natural size in pixels. */
  width: number;
  height: number;
  /** Id of the event whose link wraps the photo. The cover is not a link; suggested events are links to *other* events. */
  linkedEventId: string | null;
  /** The photo sits below the "Suggested events" heading. */
  belowSuggestions: boolean;
};

type DetailData = {
  photos?: FbPhoto[];
  bodyText: string;
} | null;

export type RawFbCard = {
  fbId: string;
  cardText: string;
  /** Thumbnail from inside this event's own link on the listing page. */
  imageUrl: string | null;
  pageLabel: string;
  detail: DetailData;
};

/** The blurred backdrop Facebook draws behind a cover is 320 px wide; a real cover is larger. */
const MIN_COVER_PX = 400;

/**
 * Only photos from Facebook's image CDN can be shown. Excluded: UI assets (icons, emoji) and the
 * `lookaside.fbsbx.com` links that og:image points to, which answer with an HTML redirect page.
 */
export function isFacebookPhotoUrl(url: string): boolean {
  try {
    const { protocol, hostname, pathname } = new URL(url);
    return protocol === 'https:' && /^scontent[\w.-]*\.fbcdn\.net$/.test(hostname) && !pathname.startsWith('/rsrc.php');
  } catch {
    return false;
  }
}

/** The file name is shared by every rendition (thumbnail, cover…) of one photo; the query string is not. */
export function photoFileName(url: string): string {
  try {
    return new URL(url).pathname.split('/').pop() ?? '';
  } catch {
    return '';
  }
}

/**
 * The image of a Facebook event: its own cover, or nothing.
 *
 * The biggest photo on an event page is not necessarily the cover: the page also lists thumbnails
 * of other events, and a small cover loses against those. So a photo only counts when it is not
 * linked to another event, is not below the suggestions and is large enough to be a cover. The
 * listing thumbnail (taken from inside the event's own link) is the fallback and the referee:
 * if the cover found on the page is another photo than the listing shows, the page is not trusted.
 */
export function pickEventImage(raw: RawFbCard): string | undefined {
  const listing = raw.imageUrl && isFacebookPhotoUrl(raw.imageUrl) ? raw.imageUrl : undefined;

  let cover: FbPhoto | undefined;
  for (const p of raw.detail?.photos ?? []) {
    const own = p.linkedEventId === null || p.linkedEventId === raw.fbId;
    if (!own || p.belowSuggestions || !isFacebookPhotoUrl(p.url)) continue;
    if (Math.max(p.width, p.height) < MIN_COVER_PX) continue;
    if (!cover || p.width * p.height > cover.width * cover.height) cover = p;
  }

  if (!cover) return listing;
  if (listing && photoFileName(listing) !== photoFileName(cover.url)) {
    console.warn(
      `[facebook] fbId=${raw.fbId}: the page's cover (${photoFileName(cover.url)}) is not the photo the listing shows ` +
      `(${photoFileName(listing)}); using the listing's`,
    );
    return listing;
  }
  return cover.url;
}

function extractDescription(text: string): string | undefined {
  for (const marker of [
    /Veřejná\s*\n\s*·?\s*Kdokoli[^\n]*/i,
    /Public\s*\n\s*·?\s*Anyone[^\n]*/i,
    /Soukromá\s*\n/i,
  ]) {
    const m = text.match(marker);
    if (!m) continue;
    const after = text.slice((m.index ?? 0) + m[0].length).trim();
    const endIdx = after.search(/\n(?:Navrhované události|Suggested events|Soukromí|Privacy)/i);
    const desc = (endIdx > 0 ? after.slice(0, endIdx) : after.slice(0, 2000)).trim();
    if (desc.length > 10) {
      return desc
        .replace(/\s+/g, ' ')
        .replace(/\s*Zobrazit víc\s*/gi, ' ')
        .replace(/\s*See more\s*/gi, ' ')
        .replace(/\s*Zobrazit více\s*/gi, ' ')
        .trim()
        .slice(0, 2000);
    }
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

function rawToEvent(raw: RawFbCard): AggregatedEvent | null {
  const dateInfo = parseFbDateText(raw.cardText);
  if (!dateInfo) return null;

  const { title, venue, description: cardDesc } = parseCardText(raw.cardText);
  if (!title) return null;

  // Prefer detail-page data when available
  const detailDesc = raw.detail ? extractDescription(raw.detail.bodyText) : undefined;
  const detailDate = raw.detail
    ? parseFbDateText(mainSection(raw.detail.bodyText), { allowOngoing: false })
    : null;
  const description = detailDesc || cardDesc;
  const imageUrl = pickEventImage(raw);
  const durationMinutes = raw.detail ? extractDuration(mainSection(raw.detail.bodyText)) : undefined;
  const time = detailDate?.time || dateInfo.time;
  const start = detailDate?.start || dateInfo.start;

  const combinedText = `${title} ${description ?? ''}`;

  return {
    id: makeEventId([SOURCE, raw.fbId]),
    title,
    description,
    imageUrl,
    time,
    venue,
    durationMinutes,
    start,
    url: `https://www.facebook.com/events/${raw.fbId}`,
    source: SOURCE,
    sourceLabel: `${raw.pageLabel} (Facebook)`,
    category: inferEventCategory(combinedText),
  };
}

/** Converts the cards scraped by `scripts/scrape-facebook.mjs` into events, logging what had to be dropped. */
export function cardsToEvents(rawCards: RawFbCard[]): AggregatedEvent[] {
  const events: AggregatedEvent[] = [];
  for (const raw of rawCards) {
    const ev = rawToEvent(raw);
    if (ev) {
      events.push(ev);
    } else {
      const dateInfo = parseFbDateText(raw.cardText);
      const { title } = parseCardText(raw.cardText);
      console.warn(
        `[facebook] ✗ dropped event from "${raw.pageLabel}" (fbId=${raw.fbId}): ` +
        `date=${dateInfo ? 'ok' : 'FAILED'} title=${title ? `"${title}"` : 'MISSING'} ` +
        `cardText="${raw.cardText.slice(0, 200).replace(/\n/g, '\\n')}"`,
      );
    }
  }
  return events;
}

export async function fetchFacebookEvents(): Promise<AggregatedEvent[]> {
  const rawCards = await runNodeScript<RawFbCard[]>('scrape-facebook.mjs', {
    label: 'facebook',
    timeoutMs: SCRIPT_TIMEOUT,
    maxBufferBytes: 5 * 1024 * 1024,
  });
  console.log(`[facebook] script returned ${rawCards.length} raw events`);
  return cardsToEvents(rawCards);
}
