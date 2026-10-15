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

/** A new release is already listed with a synopsis but has no rating yet. */
type CsfdResult = { rating?: number; url: string; description?: string };

function extractYear(text: string): number | undefined {
  const m = text.match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : undefined;
}

/**
 * Titles to search for, most specific first. Cinemas append a festival or an edition that ČSFD does
 * not know ("Fjord – Tady Vary", "Auta – obnovená premiéra"), so the part before the last dash is
 * the fallback. Colon subtitles stay: they belong to real film titles.
 */
export function filmTitleVariants(raw: string): string[] {
  const full = cleanFilmTitle(raw);
  if (!full) return [];
  const head = full.replace(/\s+[–—-]\s+[^–—-]+$/, '').trim();
  return head.length >= 3 && head !== full ? [full, head] : [full];
}

/**
 * Picks the film from ČSFD's fuzzy search results. Only results whose title really resembles ours
 * count, otherwise a film we know nothing about would get the rating of whatever ČSFD lists first;
 * an exact title wins over a merely similar one ("Dune" over "Dune: Part Two"), and then the year.
 * `exactOnly` is for shortened fallback titles, which are too generic to accept a look-alike.
 */
export function pickFilm<T extends { title: string; year?: number }>(
  results: readonly T[],
  title: string,
  year: number | undefined,
  exactOnly = false,
): T | undefined {
  const wanted = normalizeTitle(title);
  const similar = results.filter((m) => titlesLookSimilar(wanted, normalizeTitle(m.title)));
  const exact = similar.filter((m) => normalizeTitle(m.title) === wanted);
  const pool = exact.length > 0 ? exact : exactOnly ? [] : similar;
  return (year ? pool.find((m) => m.year === year) : undefined) ?? pool[0];
}

async function lookupCsfd(rawTitle: string, description?: string): Promise<CsfdResult | undefined> {
  const year = extractYear(rawTitle) ?? (description ? extractYear(description) : undefined);
  try {
    for (const [i, title] of filmTitleVariants(rawTitle).entries()) {
      const results = await csfd.search(year ? `${title} ${year}` : title);
      const film = pickFilm(results.movies ?? [], title, year, i > 0);
      if (!film) continue;
      const detail = await csfd.movie(film.id);
      const descriptions = detail.descriptions ?? [];
      const desc = descriptions.find((d) => d.length > 30) ?? descriptions[0];
      if (!detail.rating && !desc) return undefined;
      return { rating: detail.rating || undefined, url: detail.url || film.url, description: desc };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** The rating and link only exist for a rated film; the synopsis is taken whenever ČSFD has one. */
export function applyCsfdResult(e: AggregatedEvent, result: CsfdResult): AggregatedEvent {
  return {
    ...e,
    ...(result.rating ? { csfdRating: result.rating, csfdUrl: result.url } : {}),
    ...(result.description ? { description: result.description } : {}),
  };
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
          console.log(`[csfd]   ✓ "${title}" → ${result.rating ? `${result.rating}%` : 'not rated yet, synopsis only'}`);
          csfdByTitle.set(title, result);
        } else {
          console.log(`[csfd]   ✗ "${title}" → not found`);
        }
      }),
    );
  }

  console.log(`[csfd] Matched ${csfdByTitle.size}/${uniqueTitles.length} titles`);

  if (csfdByTitle.size === 0) return events;

  return events.map((e) => {
    if (e.category !== 'kino' || e.csfdRating) return e;
    const result = csfdByTitle.get(e.title);
    return result ? applyCsfdResult(e, result) : e;
  });
}
