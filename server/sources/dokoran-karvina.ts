import * as cheerio from 'cheerio';
import { inferEventCategory } from '../lib/eventCategory';
import { fetchText } from '../lib/http';
import { makeEventId } from '../lib/id';
import { parseDokoranRange, stripHtml } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const PAGE_URL = 'https://www.karvina.cz/calendar/karvina-dokoran';
const SOURCE = 'lodicky-dokoran';
const LABEL = 'Lodičky Dokořán (kalendář města)';

export async function fetchDokoranEvents(): Promise<AggregatedEvent[]> {
  const html = await fetchText(PAGE_URL);
  const $ = cheerio.load(html);
  const $root = $('#calendar-detail');
  if (!$root.length) return [];
  const title = $root.find('h2').first().text().replace(/\s+/g, ' ').trim();
  if (!title) return [];
  const strongBlocks = $root.find('> p > strong').toArray();
  let dateText = '';
  if (strongBlocks[0]) {
    dateText = $(strongBlocks[0]).text();
  }
  const range = parseDokoranRange(dateText);
  const descHtml = $root.find('.description').first().html() ?? '';
  const description = stripHtml(descHtml).slice(0, 2000) || undefined;
  let imageUrl: string | undefined;
  const imgSrc = $root.find('.description img').first().attr('src');
  if (imgSrc && !imgSrc.includes('hit.php') && !imgSrc.includes('1x1')) {
    try {
      imageUrl = new URL(imgSrc, 'https://www.karvina.cz').href;
    } catch {
      imageUrl = undefined;
    }
  }
  const start = range?.start ?? new Date().toISOString();
  const end = range?.end;
  const id = makeEventId([SOURCE, PAGE_URL, title]);
  return [
    {
      id,
      title,
      description,
      imageUrl,
      start,
      end,
      venue: 'Lodičky Dokořán',
      url: PAGE_URL,
      source: SOURCE,
      sourceLabel: LABEL,
      category: inferEventCategory(`${title} ${description ?? ''}`),
    },
  ];
}
