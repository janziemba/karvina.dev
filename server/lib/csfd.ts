import { csfd } from 'node-csfd-api';
import { normalizeTitle, titlesLookSimilar } from '../../lib/titleMatch';
import type { AggregatedEvent } from '../types';

const TITLE_PREFIXES = [
  /^filmov[ýy]\s*klub\s*[:–\-·]\s*/i,
  /^FK\s*[:–\-·]\s*/i,
  /^kino\s*[:–\-·]\s*/i,
  /^film\s*[:–\-·]\s*/i,
];

function cleanFilmTitle(raw: string): string {
  let t = raw.trim();
  for (const re of TITLE_PREFIXES) {
    t = t.replace(re, '');
  }
  return t.trim();
}

type CsfdResult = { rating: number; url: string; description?: string };

function extractYear(text: string): number | undefined {
  const m = text.match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : undefined;
}

async function lookupCsfd(rawTitle: string, description?: string): Promise<CsfdResult | undefined> {
  const title = cleanFilmTitle(rawTitle);
  if (!title) return undefined;
  const year = extractYear(rawTitle) ?? (description ? extractYear(description) : undefined);
  try {
    const results = await csfd.search(year ? `${title} ${year}` : title);
    // The search is fuzzy: only accept results whose title really resembles ours, otherwise a
    // film we know nothing about would get the rating of whatever ČSFD happens to list first.
    const wanted = normalizeTitle(title);
    const candidates = (results.movies ?? []).filter((m) => titlesLookSimilar(wanted, normalizeTitle(m.title)));
    const film = (year ? candidates.find((m) => m.year === year) : undefined) ?? candidates[0];
    if (!film) return undefined;
    const detail = await csfd.movie(film.id);
    if (!detail.rating) return undefined;
    const descriptions = detail.descriptions ?? [];
    const desc = descriptions.find((d) => d.length > 30) ?? descriptions[0];
    return { rating: detail.rating, url: detail.url || film.url, description: desc };
  } catch {
    return undefined;
  }
}

export async function enrichCsfdRatings(
  events: AggregatedEvent[],
): Promise<AggregatedEvent[]> {
  const kinoEvents = events.filter((e) => e.category === 'kino' && !e.csfdRating);
  if (kinoEvents.length === 0) {
    console.log('[csfd] No kino events to enrich');
    return events;
  }

  const titleDesc = new Map<string, string | undefined>();
  for (const e of kinoEvents) {
    if (!titleDesc.has(e.title)) titleDesc.set(e.title, e.description);
  }

  const uniqueTitles = [...titleDesc.keys()];
  console.log(`[csfd] Looking up ${uniqueTitles.length} unique film titles…`);

  const csfdByTitle = new Map<string, CsfdResult>();

  const BATCH = 5;
  for (let i = 0; i < uniqueTitles.length; i += BATCH) {
    const slice = uniqueTitles.slice(i, i + BATCH);
    await Promise.all(
      slice.map(async (title) => {
        const result = await lookupCsfd(title, titleDesc.get(title));
        if (result) {
          console.log(`[csfd]   ✓ "${title}" → ${result.rating}%`);
          csfdByTitle.set(title, result);
        } else {
          console.log(`[csfd]   ✗ "${title}" → not found`);
        }
      }),
    );
  }

  console.log(`[csfd] Found ratings for ${csfdByTitle.size}/${uniqueTitles.length} titles`);

  if (csfdByTitle.size === 0) return events;

  return events.map((e) => {
    if (e.category !== 'kino' || e.csfdRating) return e;
    const result = csfdByTitle.get(e.title);
    if (!result) return e;
    return {
      ...e,
      csfdRating: result.rating,
      csfdUrl: result.url,
      ...(result.description ? { description: result.description } : {}),
    };
  });
}
