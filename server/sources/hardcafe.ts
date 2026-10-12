import * as cheerio from 'cheerio';
import { inferEventCategory } from '../lib/eventCategory';
import { fetchText } from '../lib/http';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const BASE = 'https://hardcafe.cz';
const PROGRAM_URL = `${BASE}/program-akci/`;
const SOURCE = 'hardcafe';
const LABEL = 'Hard Cafe Klub';
const VENUE = 'Hard Cafe Klub';
const MAX_PAGES = 6;

// Month names as they appear in dates like "Pátek 16. října 2026" (genitive).
const MONTHS: Record<string, number> = {
  ledna: 1, února: 2, března: 3, dubna: 4, května: 5, června: 6,
  července: 7, srpna: 8, září: 9, října: 10, listopadu: 11, prosince: 12,
};

const DATE_RE = /(\d{1,2})\.\s*([^\s\d]+)\s+(\d{4})/;
const START_RE = /START:?\s*(\d{1,2}):(\d{2})/i;
const PRICE_RE = /^VSTUPN[ÉE]:?\s*(.+)$/i;
const OPEN_RE = /^Klub otevřen/i;

export type ProgramItem = {
  url: string;
  title: string;
  /** ISO timestamp at noon UTC of the event day. */
  start: string;
  time?: string;
  price?: string;
  subtitle?: string;
  imageUrl?: string;
};

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

function parseDate(text: string): string | null {
  const m = DATE_RE.exec(text);
  if (!m) return null;
  const month = MONTHS[m[2].toLowerCase()];
  const day = Number(m[1]);
  if (!month || day < 1 || day > 31) return null;
  return toIsoUtcNoon(Number(m[3]), month, day);
}

function parseTime(text: string): string | undefined {
  const m = START_RE.exec(text);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return undefined;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** Parses one page of the program (an Elementor loop grid with one `.e-loop-item` per event). */
export function parseProgramPage(html: string): ProgramItem[] {
  const $ = cheerio.load(html);
  const items = new Map<string, ProgramItem>(); // each card is rendered twice (desktop + mobile)

  $('.e-loop-item').each((_, el) => {
    const $item = $(el);
    const href = $item.find('a[href*="/akce/"]').first().attr('href');
    if (!href) return;
    const url = new URL(href, BASE).href;
    if (items.has(url)) return;

    const title = clean($item.find('h3.elementor-heading-title').first().text());
    const texts = [...new Set($item.find('.elementor-heading-title').map((__, t) => clean($(t).text())).get())].filter(Boolean);

    let start: string | null = null;
    let time: string | undefined;
    let price: string | undefined;
    let subtitle: string | undefined;
    for (const text of texts) {
      if (text === title) continue;
      if (!start && DATE_RE.test(text)) {
        start = parseDate(text);
      } else if (START_RE.test(text)) {
        time = parseTime(text);
      } else if (PRICE_RE.test(text)) {
        price = PRICE_RE.exec(text)?.[1].trim();
      } else if (!OPEN_RE.test(text) && !subtitle) {
        subtitle = text;
      }
    }
    if (!title || !start) {
      console.warn(`[hardcafe] skipping item without title/date: ${url}`);
      return;
    }

    const img = $item.find('img').first().attr('src');
    items.set(url, { url, title, start, time, price, subtitle, imageUrl: img ? new URL(img, BASE).href : undefined });
  });

  return [...items.values()];
}

/** The long description on an event's own page, if it has one. */
export function parseEventDetail(html: string): string | undefined {
  const $ = cheerio.load(html);
  const text = $('[data-widget_type="theme-post-content.default"]')
    .first()
    .find('p, li')
    .map((_, el) => clean($(el).text()))
    .get()
    .filter(Boolean)
    .join(' ');
  return text ? text.slice(0, 2000) : undefined;
}

async function fetchProgram(): Promise<ProgramItem[]> {
  const byUrl = new Map<string, ProgramItem>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = page === 1 ? PROGRAM_URL : `${PROGRAM_URL}${page}/`;
    let html: string;
    try {
      html = await fetchText(url);
    } catch (err) {
      if (page === 1) throw err; // the program itself must load; later pages simply end the list
      break;
    }
    const before = byUrl.size;
    for (const item of parseProgramPage(html)) byUrl.set(item.url, item);
    if (byUrl.size === before) break;
  }
  return [...byUrl.values()];
}

export async function fetchHardCafeEvents(): Promise<AggregatedEvent[]> {
  const items = await fetchProgram();

  return Promise.all(
    items.map(async (item): Promise<AggregatedEvent> => {
      let description = item.subtitle;
      try {
        description = parseEventDetail(await fetchText(item.url)) ?? description;
      } catch {
        // The card already has the essentials.
      }
      return {
        id: makeEventId([SOURCE, item.url, item.start]),
        title: item.title,
        description,
        imageUrl: item.imageUrl,
        time: item.time,
        venue: VENUE,
        price: item.price,
        start: item.start,
        url: item.url,
        source: SOURCE,
        sourceLabel: LABEL,
        category: inferEventCategory(`${item.title} ${item.subtitle ?? ''}`),
      };
    }),
  );
}
