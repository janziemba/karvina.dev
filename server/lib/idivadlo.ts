import * as cheerio from 'cheerio';
import { fetchText } from './http';
import type { AggregatedEvent } from '../types';

const BASE = 'https://www.i-divadlo.cz';
const SEARCH_URL = `${BASE}/vysledek-hledani/`;

type IDivadloResult = { rating: number; url: string; description?: string };

function parseRating(text: string): number | undefined {
  const m = text.match(/(\d{1,3})\s*%/);
  return m ? Number(m[1]) : undefined;
}

function parseDetail(html: string): { rating?: number; description?: string } {
  const $ = cheerio.load(html);
  let userRating: number | undefined;
  let editorRating: number | undefined;

  $('.hra_hodnoc_prum_sloupec').each((_, el) => {
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    const rating = parseRating(text);
    if (!rating) return;
    if (text.includes('Uživatel')) {
      userRating = rating;
    } else if (text.includes('Redakce')) {
      editorRating = rating;
    }
  });

  let description: string | undefined;
  const $desc = $('.hra_obsah, .hra_popis, [class*="obsah"]').first();
  if ($desc.length) {
    const text = $desc.text().replace(/\s+/g, ' ').trim();
    if (text.length > 20) description = text.slice(0, 2000);
  }
  if (!description) {
    $('p').each((_, el) => {
      if (description) return;
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text.length > 80 && !text.includes('Hodnocení') && !text.includes('Uživatel')) {
        description = text.slice(0, 2000);
      }
    });
  }

  return { rating: userRating ?? editorRating, description };
}

function parseFirstSearchResultUrl(html: string): string | undefined {
  const $ = cheerio.load(html);
  const $section = $('section')
    .filter((_, el) => $(el).find('h1.page-title').text().includes('Výsledek hledání'));
  if (!$section.length) return undefined;

  let found: string | undefined;
  $section.find('a[href^="/divadlo/"]').each((_, a) => {
    if (found) return;
    const href = $(a).attr('href') ?? '';
    const parts = href.split('/').filter(Boolean);
    if (parts.length >= 3) {
      found = href;
    }
  });
  return found;
}

async function lookupIDivadlo(title: string): Promise<IDivadloResult | undefined> {
  if (!title.trim()) return undefined;
  try {
    const searchHtml = await fetchText(
      `${SEARCH_URL}?search=${encodeURIComponent(title)}&send=Hledat`,
      8000,
    );
    const detailPath = parseFirstSearchResultUrl(searchHtml);
    if (!detailPath) return undefined;

    const detailUrl = `${BASE}${detailPath}`;
    const detailHtml = await fetchText(detailUrl, 8000);
    const { rating, description } = parseDetail(detailHtml);
    if (!rating && !description) return undefined;

    return { rating: rating ?? 0, url: detailUrl, description };
  } catch {
    return undefined;
  }
}

export async function enrichIDivadloRatings(
  events: AggregatedEvent[],
): Promise<AggregatedEvent[]> {
  const divadloEvents = events.filter(
    (e) => e.category === 'divadlo' && !e.iDivadloRating,
  );
  if (divadloEvents.length === 0) {
    console.log('[i-divadlo] No divadlo events to enrich');
    return events;
  }

  const uniqueTitles = [...new Set(divadloEvents.map((e) => e.title))];
  console.log(`[i-divadlo] Looking up ${uniqueTitles.length} unique play titles…`);

  const resultByTitle = new Map<string, IDivadloResult>();

  const BATCH = 3;
  for (let i = 0; i < uniqueTitles.length; i += BATCH) {
    const slice = uniqueTitles.slice(i, i + BATCH);
    await Promise.all(
      slice.map(async (title) => {
        const result = await lookupIDivadlo(title);
        if (result) {
          console.log(`[i-divadlo]   ✓ "${title}" → ${result.rating}%`);
          resultByTitle.set(title, result);
        } else {
          console.log(`[i-divadlo]   ✗ "${title}" → not found`);
        }
      }),
    );
  }

  console.log(`[i-divadlo] Found ratings for ${resultByTitle.size}/${uniqueTitles.length} titles`);

  if (resultByTitle.size === 0) return events;

  return events.map((e) => {
    if (e.category !== 'divadlo' || e.iDivadloRating) return e;
    const result = resultByTitle.get(e.title);
    if (!result) return e;
    return {
      ...e,
      ...(result.rating ? { iDivadloRating: result.rating, iDivadloUrl: result.url } : {}),
      ...(result.description ? { description: result.description } : {}),
    };
  });
}
