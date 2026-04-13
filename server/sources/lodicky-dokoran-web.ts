import * as cheerio from 'cheerio';
import { inferEventCategory } from '../lib/eventCategory';
import { extractMetaDescriptionFromHtml } from '../lib/extractOgImage';
import { fetchText } from '../lib/http';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const PAGE_URL = 'https://lodickydokoran.cz/udalosti/';
const SOURCE = 'lodickydokoran-web';
const LABEL = 'Lodičky Dokořán (lodickydokoran.cz)';
const BASE = 'https://lodickydokoran.cz';

function parseListDate(text: string): { y: number; mo: number; d: number } | null {
  const m = text.replace(/\s+/g, '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) {
    return null;
  }
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 2000 || y > 2100) {
    return null;
  }
  return { y, mo, d };
}

export async function fetchLodickyDokoranWebEvents(): Promise<AggregatedEvent[]> {
  const html = await fetchText(PAGE_URL);
  const $ = cheerio.load(html);
  const out: AggregatedEvent[] = [];
  $('ul.upcoming-events > li').each((_, li) => {
    const $li = $(li);
    const title = $li.find('h3').first().text().replace(/\s+/g, ' ').trim();
    if (!title) {
      return;
    }
    const dateText = $li.find('.thumbnail span').first().text().replace(/\s+/g, ' ').trim();
    const parsed = parseListDate(dateText);
    if (!parsed) {
      return;
    }
    const start = toIsoUtcNoon(parsed.y, parsed.mo, parsed.d);
    const $img = $li.find('.thumbnail img').first();
    const imgSrc = $img.attr('src') ?? $img.attr('data-src');
    let imageUrl: string | undefined;
    if (imgSrc && !imgSrc.includes('1x1') && !imgSrc.includes('pixel')) {
      try {
        imageUrl = new URL(imgSrc, BASE).href;
      } catch {
        imageUrl = undefined;
      }
    }
    const $link = $li.find('.links a[href]').first();
    const href = $link.attr('href');
    let url = PAGE_URL;
    if (href) {
      try {
        url = new URL(href, BASE).href;
      } catch {
        url = PAGE_URL;
      }
    }
    const id = makeEventId([SOURCE, title, start, url]);
    out.push({
      id,
      title,
      imageUrl,
      venue: 'Lodičky Dokořán',
      start,
      url,
      source: SOURCE,
      sourceLabel: LABEL,
      category: inferEventCategory(title),
    });
  });
  return Promise.all(
    out.map(async (ev) => {
      if (ev.url === PAGE_URL) return ev;
      try {
        const html = await fetchText(ev.url, 6000);
        const description = extractMetaDescriptionFromHtml(html);
        return description ? { ...ev, description } : ev;
      } catch {
        return ev;
      }
    }),
  );
}
