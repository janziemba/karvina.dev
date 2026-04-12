import { csfd } from 'node-csfd-api';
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

type CsfdResult = { rating: number; url: string };

async function lookupCsfd(rawTitle: string): Promise<CsfdResult | undefined> {
  const title = cleanFilmTitle(rawTitle);
  if (!title) return undefined;
  try {
    const results = await csfd.search(title);
    const film = results.movies?.[0];
    if (!film) return undefined;
    const detail = await csfd.movie(film.id);
    if (!detail.rating) return undefined;
    return { rating: detail.rating, url: detail.url ?? film.url };
  } catch {
    return undefined;
  }
}

export async function enrichCsfdRatings(
  events: AggregatedEvent[],
): Promise<AggregatedEvent[]> {
  const kinoEvents = events.filter((e) => e.category === 'kino' && !e.csfdRating);
  if (kinoEvents.length === 0) return events;

  const uniqueTitles = [...new Set(kinoEvents.map((e) => e.title))];
  const csfdByTitle = new Map<string, CsfdResult>();

  const BATCH = 5;
  for (let i = 0; i < uniqueTitles.length; i += BATCH) {
    const slice = uniqueTitles.slice(i, i + BATCH);
    await Promise.all(
      slice.map(async (title) => {
        const result = await lookupCsfd(title);
        if (result) csfdByTitle.set(title, result);
      }),
    );
  }

  if (csfdByTitle.size === 0) return events;

  return events.map((e) => {
    if (e.category !== 'kino' || e.csfdRating) return e;
    const result = csfdByTitle.get(e.title);
    return result
      ? { ...e, csfdRating: result.rating, csfdUrl: result.url }
      : e;
  });
}
