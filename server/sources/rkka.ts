import * as cheerio from 'cheerio';
import { inferEventCategory } from '../lib/eventCategory';
import { extractOgImageFromHtml } from '../lib/extractOgImage';
import { fetchText } from '../lib/http';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const LIST_URL = 'https://www.rkka.cz/events/';
const BASE = 'https://www.rkka.cz';
const SOURCE = 'rkka';
const LABEL = 'Regionální knihovna Karviná';
const DEFAULT_VENUE = 'Regionální knihovna Karviná';
const MAX_PAGES = 12;

type ParsedLine = {
  d1: number;
  m1: number;
  y1: number;
  d2: number;
  m2: number;
  y2: number;
  th?: number;
  tm?: number;
  eh?: number;
  em?: number;
  blurb: string;
};

function parseRkkaLine(text: string): ParsedLine | null {
  const t = text.replace(/\s+/g, ' ').trim();
  const rangeAt =
    /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*-\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*@\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})(?:\s*-\s*(.*))?$/.exec(
      t,
    );
  if (rangeAt) {
    return {
      d1: Number(rangeAt[1]),
      m1: Number(rangeAt[2]),
      y1: Number(rangeAt[3]),
      d2: Number(rangeAt[4]),
      m2: Number(rangeAt[5]),
      y2: Number(rangeAt[6]),
      th: Number(rangeAt[7]),
      tm: Number(rangeAt[8]),
      eh: Number(rangeAt[9]),
      em: Number(rangeAt[10]),
      blurb: (rangeAt[11] ?? '').trim(),
    };
  }
  const singleAt =
    /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*@\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})(?:\s*-\s*(.*))?$/.exec(t);
  if (singleAt) {
    const d = Number(singleAt[1]);
    const m = Number(singleAt[2]);
    const y = Number(singleAt[3]);
    return {
      d1: d,
      m1: m,
      y1: y,
      d2: d,
      m2: m,
      y2: y,
      th: Number(singleAt[4]),
      tm: Number(singleAt[5]),
      eh: Number(singleAt[6]),
      em: Number(singleAt[7]),
      blurb: (singleAt[8] ?? '').trim(),
    };
  }
  const rangePlain =
    /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*-\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*-\s*(.*)$/.exec(t);
  if (rangePlain) {
    return {
      d1: Number(rangePlain[1]),
      m1: Number(rangePlain[2]),
      y1: Number(rangePlain[3]),
      d2: Number(rangePlain[4]),
      m2: Number(rangePlain[5]),
      y2: Number(rangePlain[6]),
      blurb: rangePlain[7].trim(),
    };
  }
  const singleDash = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s*-\s*(.+)$/.exec(t);
  if (singleDash) {
    const d = Number(singleDash[1]);
    const m = Number(singleDash[2]);
    const y = Number(singleDash[3]);
    return {
      d1: d,
      m1: m,
      y1: y,
      d2: d,
      m2: m,
      y2: y,
      blurb: singleDash[4].trim(),
    };
  }
  return null;
}

function parseEntryDateSpan(text: string): { d: number; m: number; y: number } | null {
  const m = /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/.exec(text.replace(/\s+/g, ' ').trim());
  if (!m) {
    return null;
  }
  return { d: Number(m[1]), m: Number(m[2]), y: Number(m[3]) };
}

function padHm(h: number, min: number): string {
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function sameCalendarDay(p: ParsedLine): boolean {
  return p.d1 === p.d2 && p.m1 === p.m2 && p.y1 === p.y2;
}

function isSkippableRkkaDetailImageSrc(src: string): boolean {
  const x = src.toLowerCase();
  if (!x.includes('/wp-content/uploads/')) {
    return true;
  }
  if (x.includes('thmbnail')) {
    return true;
  }
  if (x.includes('emoji') || x.includes('smiley')) {
    return true;
  }
  return false;
}

function parseRkkaDetailDescription(html: string): string | undefined {
  const $ = cheerio.load(html);
  const $text = $('#content-ts .text, .news_details .text').first();
  if (!$text.length) return undefined;
  const $clone = $text.clone();
  $clone.find('strong').each((_, el) => {
    const t = $(el).text();
    if (/datum|čas|místo|organizátor|vstupné|kontakt|e-?mail|telefon/i.test(t)) {
      $(el).closest('p').remove();
    }
  });
  $clone.find('img, script, style, iframe').remove();
  const text = $clone.text().replace(/\s+/g, ' ').trim();
  return text.length > 20 ? text.slice(0, 2000) : undefined;
}

function parseRkkaDetailVenue(html: string): string | undefined {
  const $ = cheerio.load(html);
  const venueStrong = $('strong')
    .toArray()
    .find((el) => $(el).text().includes('Místo konání'));
  if (!venueStrong) return undefined;
  const next = $(venueStrong).next('a');
  if (next.length) {
    const text = next.text().replace(/\s+/g, ' ').trim();
    if (text) return text;
  }
  const parent = $(venueStrong).parent();
  const raw = parent.text().replace(/\s+/g, ' ').trim();
  const after = raw.replace(/^.*Místo\s+konání\s*:?\s*/i, '').trim();
  return after || undefined;
}

function parseRkkaDetailImage(html: string): string | undefined {
  const og = extractOgImageFromHtml(html);
  if (og && !isSkippableRkkaDetailImageSrc(og)) {
    try {
      return new URL(og, BASE).href;
    } catch {
      // continue to body images
    }
  }
  const $ = cheerio.load(html);
  const selectors = ['#content-ts .text img', '.news_details .text img'];
  for (const sel of selectors) {
    const found = $(sel).toArray();
    for (const el of found) {
      const raw = $(el).attr('src') ?? $(el).attr('data-src');
      if (!raw || isSkippableRkkaDetailImageSrc(raw)) {
        continue;
      }
      try {
        return new URL(raw, BASE).href;
      } catch {
        continue;
      }
    }
  }
  return undefined;
}

function eventSlugPath(href: string): string | null {
  try {
    const u = new URL(href, BASE);
    if (u.hostname.replace(/^www\./, '') !== 'rkka.cz') {
      return null;
    }
    const p = u.pathname.replace(/\/$/, '');
    if (!p.startsWith('/events/')) {
      return null;
    }
    const rest = p.slice('/events/'.length);
    if (!rest || rest.startsWith('page')) {
      return null;
    }
    return p;
  } catch {
    return null;
  }
}

function parsePage($: cheerio.CheerioAPI): AggregatedEvent[] {
  const pageOut: AggregatedEvent[] = [];
  $('.main-cat-box').each((_, el) => {
    const $box = $(el);
    const $link = $box.prev('a');
    const href = $link.attr('href');
    if (!href) {
      return;
    }
    if (!eventSlugPath(href)) {
      return;
    }
    const url = new URL(href, BASE).href;
    const title = $box.find('h4.event-name').first().text().replace(/\s+/g, ' ').trim();
    if (!title) {
      return;
    }
    const lineText = $box.find('.overlay p').first().text().replace(/\s+/g, ' ').trim();
    const entryDateText = $box.find('.entry-date').first().text().replace(/\s+/g, ' ').trim();
    const parsed = lineText ? parseRkkaLine(lineText) : null;
    let d1: number;
    let m1: number;
    let y1: number;
    let d2: number;
    let m2: number;
    let y2: number;
    let blurb = '';
    if (parsed) {
      d1 = parsed.d1;
      m1 = parsed.m1;
      y1 = parsed.y1;
      d2 = parsed.d2;
      m2 = parsed.m2;
      y2 = parsed.y2;
      blurb = parsed.blurb;
    } else {
      const ed = parseEntryDateSpan(entryDateText);
      if (!ed) {
        return;
      }
      d1 = ed.d;
      m1 = ed.m;
      y1 = ed.y;
      d2 = ed.d;
      m2 = ed.m;
      y2 = ed.y;
      blurb = lineText;
    }
    const start = toIsoUtcNoon(y1, m1, d1);
    const endSame =
      d1 === d2 && m1 === m2 && y1 === y2 ? undefined : toIsoUtcNoon(y2, m2, d2);
    let time: string | undefined;
    let durationMinutes: number | undefined;
    if (parsed && parsed.th !== undefined && parsed.tm !== undefined && sameCalendarDay(parsed)) {
      time = padHm(parsed.th, parsed.tm);
      if (
        parsed.eh !== undefined &&
        parsed.em !== undefined &&
        (parsed.eh > parsed.th || (parsed.eh === parsed.th && parsed.em > parsed.tm))
      ) {
        durationMinutes = parsed.eh * 60 + parsed.em - (parsed.th * 60 + parsed.tm);
        if (durationMinutes < 30) {
          durationMinutes = 30;
        }
      }
    } else if (parsed && parsed.th !== undefined && parsed.tm !== undefined && !sameCalendarDay(parsed)) {
      const eh = parsed.eh ?? parsed.th;
      const em = parsed.em ?? parsed.tm;
      blurb = `${padHm(parsed.th, parsed.tm)}–${padHm(eh, em)} · ${blurb}`.trim();
    }
    const description = blurb.length > 0 ? blurb.slice(0, 2000) : undefined;
    const id = makeEventId([SOURCE, url, start, endSame ?? '']);
    let imageUrl: string | undefined;
    const $listImg = $box.find('.box-image img.wp-post-image').first();
    const imgSrc = $listImg.attr('src') ?? $listImg.attr('data-src');
    if (imgSrc) {
      try {
        imageUrl = new URL(imgSrc, BASE).href;
      } catch {
        imageUrl = undefined;
      }
    }
    pageOut.push({
      id,
      title,
      description,
      imageUrl,
      time,
      venue: DEFAULT_VENUE,
      durationMinutes,
      start,
      end: endSame,
      url,
      source: SOURCE,
      sourceLabel: LABEL,
      category: inferEventCategory(`${title} ${blurb}`),
    });
  });
  return pageOut;
}

async function fetchWithRetry(url: string, ms = 30000, retries = 3): Promise<string> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchText(url, ms);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const cause = err instanceof Error && err.cause
        ? (err.cause instanceof Error ? err.cause.message : String(err.cause))
        : '';
      const detail = cause ? `${msg} — ${cause}` : msg;
      if (attempt === retries) {
        console.error(`[rkka] Failed after ${retries + 1} attempts: ${url} — ${detail}`);
        throw err;
      }
      const wait = 3000 * (attempt + 1);
      console.log(`[rkka] Attempt ${attempt + 1} failed for ${url}: ${detail} — retrying in ${wait}ms`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw new Error('unreachable');
}

export async function fetchRkkaEvents(): Promise<AggregatedEvent[]> {
  console.log(`[rkka] Fetching listing from ${LIST_URL}`);
  const byId = new Map<string, AggregatedEvent>();
  let url: string | undefined = LIST_URL;
  for (let page = 0; page < MAX_PAGES && url; page++) {
    console.log(`[rkka] Page ${page + 1}: ${url}`);
    const html = await fetchWithRetry(url);
    console.log(`[rkka] Page ${page + 1}: got ${html.length} bytes`);
    const $ = cheerio.load(html);
    const pageEvents = parsePage($);
    console.log(`[rkka] Page ${page + 1}: parsed ${pageEvents.length} events`);
    for (const ev of pageEvents) {
      byId.set(ev.id, ev);
    }
    const nextHref = $('a.next.page-numbers').attr('href');
    url = nextHref ? new URL(nextHref, BASE).href : undefined;
  }
  console.log(`[rkka] Listing done: ${byId.size} unique events, fetching details…`);
  const merged = [...byId.values()];
  const DETAIL_BATCH = 5;
  const results: AggregatedEvent[] = [];
  for (let i = 0; i < merged.length; i += DETAIL_BATCH) {
    const batch = merged.slice(i, i + DETAIL_BATCH);
    const enriched = await Promise.all(
      batch.map(async (ev) => {
        try {
          const detailHtml = await fetchWithRetry(ev.url, 15000, 1);
          const imageUrl = ev.imageUrl || parseRkkaDetailImage(detailHtml);
          const venue = parseRkkaDetailVenue(detailHtml) || ev.venue;
          const description = parseRkkaDetailDescription(detailHtml) || ev.description;
          return { ...ev, ...(imageUrl ? { imageUrl } : {}), venue, description };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(`[rkka] Detail failed for "${ev.title}": ${msg}`);
          return ev;
        }
      }),
    );
    results.push(...enriched);
  }
  console.log(`[rkka] Done: ${results.length} events`);
  return results;
}
