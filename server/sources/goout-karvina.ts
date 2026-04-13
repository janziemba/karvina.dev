import * as cheerio from 'cheerio';
import { inferEventCategory } from '../lib/eventCategory';
import { fetchWithTimeout } from '../lib/http';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const LIST_URL = 'https://goout.net/cs/karvina/akce/leztyvlkk/';
const SOURCE = 'goout-karvina';
const LABEL = 'GoOut (Karviná)';
const BASE = 'https://goout.net';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

function stripDiacriticsLower(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function localityIsKarvina(raw: string): boolean {
  const x = stripDiacriticsLower(raw);
  if (x === 'karvina') {
    return true;
  }
  return /^karvina(\s|,|-|\/|\(|$)/.test(x);
}

function flattenLdEvents(node: unknown): Record<string, unknown>[] {
  if (!node || typeof node !== 'object') {
    return [];
  }
  const o = node as Record<string, unknown>;
  const t = o['@type'];
  const out: Record<string, unknown>[] = [];
  const isEvent =
    t === 'Event' ||
    (Array.isArray(t) && t.some((x) => x === 'Event')) ||
    t === 'MusicEvent' ||
    (Array.isArray(t) && t.some((x) => x === 'MusicEvent'));
  if (isEvent) {
    out.push(o);
  }
  const g = o['@graph'];
  if (Array.isArray(g)) {
    for (const x of g) {
      out.push(...flattenLdEvents(x));
    }
  }
  return out;
}

function readAddressLocality(loc: unknown): string | null {
  if (!loc || typeof loc !== 'object') {
    return null;
  }
  const place = loc as Record<string, unknown>;
  const addr = place.address;
  if (!addr || typeof addr !== 'object') {
    return null;
  }
  const local = (addr as Record<string, unknown>).addressLocality;
  return typeof local === 'string' ? local : null;
}

function absoluteGooutUrl(href: string): string {
  try {
    return new URL(href, BASE).href;
  } catch {
    return LIST_URL;
  }
}

function pragueHmFromDate(d: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Prague',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

function parseStartDate(raw: unknown): Date | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    return null;
  }
  return d;
}

function ldImageUrl(raw: unknown): string | undefined {
  if (typeof raw === 'string') {
    return absoluteGooutUrl(raw);
  }
  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'string') {
    return absoluteGooutUrl(raw[0]);
  }
  if (raw && typeof raw === 'object' && typeof (raw as { url?: string }).url === 'string') {
    return absoluteGooutUrl((raw as { url: string }).url);
  }
  return undefined;
}

function eventFromLd(ld: Record<string, unknown>): AggregatedEvent | null {
  if (ld.eventStatus === 'https://schema.org/EventCancelled' || ld.eventStatus === 'EventCancelled') {
    return null;
  }
  const mode = ld.eventAttendanceMode;
  if (
    mode === 'https://schema.org/OnlineEventAttendanceMode' ||
    mode === 'OnlineEventAttendanceMode'
  ) {
    return null;
  }
  const locality = readAddressLocality(ld.location);
  if (!locality || !localityIsKarvina(locality)) {
    return null;
  }
  const name = ld.name;
  if (typeof name !== 'string' || !name.trim()) {
    return null;
  }
  const urlRaw = ld.url;
  const url = typeof urlRaw === 'string' ? absoluteGooutUrl(urlRaw) : LIST_URL;
  const startD = parseStartDate(ld.startDate);
  if (!startD) {
    return null;
  }
  const ymdPrague = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(startD);
  const [yy, mo, dd] = ymdPrague.split('-').map(Number);
  if (yy === undefined || mo === undefined || dd === undefined) {
    return null;
  }
  const start = toIsoUtcNoon(yy, mo, dd);
  const descRaw = ld.description;
  const description =
    typeof descRaw === 'string' ? descRaw.replace(/\s+/g, ' ').trim().slice(0, 2000) : undefined;
  const placeName =
    ld.location && typeof ld.location === 'object'
      ? String((ld.location as Record<string, unknown>).name ?? '').trim()
      : '';
  const venue = placeName || undefined;

  let price: string | undefined;
  const offers = ld.offers;
  if (Array.isArray(offers) && offers.length > 0) {
    const o = offers[0] as Record<string, unknown>;
    if (o.price !== undefined) {
      price = `${o.price} ${o.priceCurrency ?? 'Kč'}`;
    }
  } else if (offers && typeof offers === 'object') {
    const o = offers as Record<string, unknown>;
    if (o.price !== undefined) {
      price = `${o.price} ${o.priceCurrency ?? 'Kč'}`;
    }
  }

  const id = makeEventId([SOURCE, url, startD.toISOString()]);
  return {
    id,
    title: name.replace(/\s+/g, ' ').trim(),
    description,
    imageUrl: ldImageUrl(ld.image),
    time: pragueHmFromDate(startD),
    venue,
    price,
    start,
    url,
    source: SOURCE,
    sourceLabel: LABEL,
    category: inferEventCategory(`${name} ${description ?? ''}`),
  };
}

export async function fetchGooutKarvinaEvents(): Promise<AggregatedEvent[]> {
  const res = await fetchWithTimeout(LIST_URL, 18000, {
    headers: { 'user-agent': BROWSER_UA },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${LIST_URL}`);
  }
  const html = await res.text();
  const $ = cheerio.load(html);
  const byId = new Map<string, AggregatedEvent>();
  $('script[type="application/ld+json"]').each((_, el) => {
    const txt = $(el).text().trim();
    if (!txt) {
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(txt) as unknown;
    } catch {
      return;
    }
    for (const node of flattenLdEvents(parsed)) {
      const ev = eventFromLd(node);
      if (ev) {
        byId.set(ev.id, ev);
      }
    }
  });
  return [...byId.values()];
}
