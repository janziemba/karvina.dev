import * as cheerio from 'cheerio';
import { fetchText } from '../lib/http';
import { makeEventId } from '../lib/id';
import { addCalendarDays, ymdFromParts } from '../lib/calendarDays';
import { extractOgImageFromHtml } from '../lib/extractOgImage';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const PROGRAM_URL = 'https://www.kinokarvina.cz/klient-310/kino-82';
const BASE = 'https://www.kinokarvina.cz';
const SOURCE = 'kino-centrum';
const LABEL = 'Kina Karviná (Centrum)';
const PRAGUE_TZ = 'Europe/Prague';

const VENUE_MAP: Record<string, string> = {
  Centr: 'Kino Centrum',
  Ex: 'Kino Ex (malý sál KD)',
};

function todayYmdPrague(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: PRAGUE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

type FilmDetail = { imageUrl?: string; description?: string };

function parseFilmDetailPage(html: string): FilmDetail {
  const $ = cheerio.load(html);
  const imageUrl = extractOgImageFromHtml(html) || undefined;
  const description =
    $('#popis').text().replace(/\s+/g, ' ').trim().slice(0, 2000) || undefined;
  return { imageUrl, description };
}

async function filmDetailsByUrl(urls: string[]): Promise<Map<string, FilmDetail>> {
  const map = new Map<string, FilmDetail>();
  const batch = 5;
  for (let i = 0; i < urls.length; i += batch) {
    const slice = urls.slice(i, i + batch);
    await Promise.all(
      slice.map(async (u) => {
        try {
          const html = await fetchText(u, 6000);
          const detail = parseFilmDetailPage(html);
          if (detail.imageUrl || detail.description) {
            map.set(u, detail);
          }
        } catch {
          return;
        }
      }),
    );
  }
  return map;
}

export async function fetchKinoKarvinaEvents(): Promise<AggregatedEvent[]> {
  const html = await fetchText(PROGRAM_URL);
  const $ = cheerio.load(html);
  const out: AggregatedEvent[] = [];
  const today = todayYmdPrague();
  const [ty, tm, td] = today.split('-').map(Number);
  const tabDenIndices: number[] = [];
  $('#table_days a[data-den]').each((_, a) => {
    const v = $(a).attr('data-den');
    if (v) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) {
        tabDenIndices.push(n);
      }
    }
  });
  const maxDen = tabDenIndices.length > 0 ? Math.max(...tabDenIndices) : 0;
  for (let den = 1; den <= maxDen; den++) {
    const { y, m, d } = addCalendarDays(ty, tm, td, den - 1);
    const ymd = ymdFromParts(y, m, d);
    const startDay = toIsoUtcNoon(y, m, d);
    const $day = $(`#den_${den}`);
    if ($day.length === 0) {
      continue;
    }
    $day.find('.item').each((_, item) => {
      const $item = $(item);
      const $titleA = $item.find('.heading h2 a').first();
      const href = $titleA.attr('href');
      if (!href || !href.includes('film-')) {
        return;
      }
      const clone = $titleA.clone();
      clone.find('small').remove();
      const titleBase = clone.text().replace(/\s+/g, ' ').trim();
      if (!titleBase) {
        return;
      }
      const venueKey = $item.find('.skratenyNazovIkona').first().text().trim();
      const venue = VENUE_MAP[venueKey] ?? 'Kino Centrum';

      let movieFormat: string | undefined;
      let movieLanguage: string | undefined;
      let movieAccessibility: string | undefined;
      $item.find('.icons .btn').each((__, el) => {
        const $el = $(el);
        const cls = $el.attr('class') || '';
        const text = $el.text().replace(/\s+/g, ' ').trim();
        const title = ($el.attr('title') || text).trim();
        if (/\bfrmt_/.test(cls)) {
          movieFormat = text || title;
        } else if (/\bpristupnost_/.test(cls)) {
          movieAccessibility = title;
        } else if (title && title !== text) {
          movieLanguage = title;
        }
      });

      let price: string | undefined;
      const priceMatch = $item
        .find('.iconWrapper a[title]')
        .first()
        .attr('title')
        ?.match(/(\d+),?-?\s*Kč/);
      if (priceMatch) {
        price = `${priceMatch[1]} Kč`;
      }

      const times: string[] = [];
      $item.find('.times a, .times span.disabled-time').each((__, el) => {
        const raw = $(el).text().replace(/\s+/g, ' ').trim();
        const mm = raw.match(/\b(\d{1,2}):(\d{2})\b/);
        if (mm) {
          const h = Number(mm[1]);
          const min = Number(mm[2]);
          if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
            times.push(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
          }
        }
      });
      if (times.length === 0) {
        return;
      }
      const url = new URL(href, BASE).href;
      for (const hm of times) {
        const id = makeEventId([SOURCE, url, ymd, hm]);
        out.push({
          id,
          title: titleBase,
          time: hm,
          venue,
          price,
          start: startDay,
          url,
          source: SOURCE,
          sourceLabel: LABEL,
          category: 'kino',
          ...(movieFormat ? { movieFormat } : {}),
          ...(movieLanguage ? { movieLanguage } : {}),
          ...(movieAccessibility ? { movieAccessibility } : {}),
        });
      }
    });
  }
  const uniqueFilms = [...new Set(out.map((e) => e.url))];
  const details = await filmDetailsByUrl(uniqueFilms);
  return out.map((e) => {
    const d = details.get(e.url);
    return {
      ...e,
      imageUrl: d?.imageUrl ?? e.imageUrl,
      description: d?.description,
    };
  });
}
