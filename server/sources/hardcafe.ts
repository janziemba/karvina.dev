import * as cheerio from 'cheerio';
import { inferEventCategory } from '../lib/eventCategory';
import { fetchText } from '../lib/http';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const PAGE_URL = 'https://hardcafe.cz/program.html';
const BASE = 'https://hardcafe.cz';
const SOURCE = 'hardcafe';
const LABEL = 'Hard Cafe Klub';
const VENUE = 'Hard Cafe Klub';

const CZECH_MONTHS: Record<string, number> = {
  leden: 1, únor: 2, unor: 2, březen: 3, brezen: 3, duben: 4,
  květen: 5, kveten: 5, červen: 6, cerven: 6, červenec: 7, cervenec: 7,
  srpen: 8, září: 9, zari: 9, říjen: 10, rijen: 10, listopad: 11, prosinec: 12,
};

const DAY_NAMES = 'pondělí|úterý|středa|čtvrtek|pátek|sobota|neděle';
const DATE_SPLIT_RE = new RegExp(
  `(?=(?:${DAY_NAMES})\\s+\\d{1,2}\\.)`,
  'i',
);

function parseCzechDate(day: string, monthName: string, year: string): string | null {
  const d = Number(day);
  const y = Number(year);
  const m = CZECH_MONTHS[monthName.toLowerCase()];
  if (!m || d < 1 || d > 31 || y < 2000) return null;
  return toIsoUtcNoon(y, m, d);
}

function parseTime(text: string): string | undefined {
  const m = text.match(/START:\s*(\d{1,2}):(\d{2})/);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return undefined;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function findDetailUrl(blockHtml: string): string {
  const $ = cheerio.load(blockHtml);
  const links: string[] = [];
  $('a[href]').each((_, a) => {
    const href = $(a).attr('href') ?? '';
    if (href && href !== PAGE_URL && href !== `${BASE}/program.html`) {
      links.push(href);
    }
  });
  return links[0] ?? PAGE_URL;
}

export async function fetchHardCafeEvents(): Promise<AggregatedEvent[]> {
  const html = await fetchText(PAGE_URL);
  const $ = cheerio.load(html);
  const contentText = $('#content').text().replace(/\s+/g, ' ').trim();
  const contentHtml = $('#content').html() ?? '';

  const textBlocks = contentText.split(DATE_SPLIT_RE);
  const htmlBlocks = contentHtml.split(
    new RegExp(`(?=<h1[^>]*>\\s*<font[^>]*>(?:${DAY_NAMES}))`, 'i'),
  );

  const out: AggregatedEvent[] = [];

  for (let i = 0; i < textBlocks.length; i++) {
    const text = textBlocks[i].replace(/\s+/g, ' ').trim();
    const dateMatch = text.match(
      /^(?:pondělí|úterý|středa|čtvrtek|pátek|sobota|neděle)\s+(\d{1,2})\.(\S+)\s+(\d{4})/i,
    );
    if (!dateMatch) continue;

    const start = parseCzechDate(dateMatch[1], dateMatch[2], dateMatch[3]);
    if (!start) continue;

    const rest = text.slice(dateMatch[0].length).trim();
    const titlePart = rest.split(/\s*(?:PRODEJ|START:)/)[0].trim();
    if (!titlePart) continue;

    const time = parseTime(rest);
    const priceMatch = rest.match(/VSTUPNÉ:\s*(.+?)(?:\s*klub|$)/i);
    const price = priceMatch?.[1]?.replace(/\s+/g, ' ').trim() || undefined;
    const url = i < htmlBlocks.length ? findDetailUrl(htmlBlocks[i]) : PAGE_URL;

    const id = makeEventId([SOURCE, titlePart, start]);
    out.push({
      id,
      title: titlePart,
      time,
      venue: VENUE,
      price,
      start,
      url,
      source: SOURCE,
      sourceLabel: LABEL,
      category: inferEventCategory(titlePart),
    });
  }

  return out;
}
