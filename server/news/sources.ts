import { fetchText } from '../lib/http';
import type { NewsCategory } from '../../lib/newsCategory';
import { parseRss, type RssItem } from './rss';

/** Whether an article is about the city itself or about the towns around it (Havířov, Orlová…). */
export type NewsScope = 'karvina' | 'okoli';

export type NewsSource = {
  id: string;
  label: string;
  feedUrl: string;
  /** A fixed scope for sources that only cover Karviná; others are told apart by the text. */
  scope?: NewsScope;
  /** Keeps what is actually news about Karviná; the feeds also carry unrelated or evergreen entries. */
  accept: (item: RssItem) => boolean;
};

/** Towns and areas of the Karviná region; Deník's feed also reaches Frýdek-Místek and the whole country. */
const REGION = /karvin|havířov|orlov|bohumín|petřvald|těrlick|stonav|dolní lutyn|český těšín/i;

/**
 * Mentions of the city itself (and its districts), matched on the original text because "karvinská" (of
 * Karviná) and "Karvinska" (of the region Karvinsko) differ only by the accent. "Karvinsko" and its
 * other forms mean the whole region and do not count.
 */
const CITY = /karvin(?:á|é|ou|ě|ský|ská|ské|skou|ského|skému|ském|ští|ských|ským|skými)(?![\p{L}])|doubrav|fryštát|darkov|mizerov|permoník/iu;

export function scopeOf(item: RssItem): NewsScope {
  return CITY.test(`${item.title} ${item.summary}`) ? 'karvina' : 'okoli';
}

/** For feeds of the whole Moravian-Silesian Region: keeps only what is about Karviná or a town next to it. */
const aboutKarvinaArea = (item: RssItem) => REGION.test(`${item.title} ${item.summary}`);

/** Karviná's own site mixes press items with permanent pages (market, flag days); only these sections are articles. */
const CITY_ARTICLE_PATHS = ['/deje-se/', '/organizace-mesta/', '/magistrat/odbory-magistratu/'];

export const NEWS_SOURCES: NewsSource[] = [
  {
    id: 'denik',
    label: 'Karvinský a havířovský deník',
    feedUrl: 'https://karvinsky.denik.cz/rss/zpravy.xml',
    accept: (item) => item.categories.some((c) => /^karvinsko$/i.test(c)) || aboutKarvinaArea(item),
  },
  {
    id: 'mesto-karvina',
    label: 'Město Karviná',
    feedUrl: 'https://www.karvina.cz/rss/cs',
    scope: 'karvina',
    accept: (item) => CITY_ARTICLE_PATHS.some((p) => new URL(item.guid).pathname.startsWith(p)),
  },
  {
    id: 'ct24',
    label: 'ČT24',
    // The regional feed of the whole Moravian-Silesian Region, so it is narrowed to the Karviná area like Deník.
    feedUrl: 'https://ct24.ceskatelevize.cz/rss/rubrika/regiony/moravskoslezsky-kraj-14',
    accept: aboutKarvinaArea,
  },
  {
    id: 'irozhlas',
    label: 'iROZHLAS.cz',
    // Articles tagged "Moravskoslezský kraj": the whole region again.
    feedUrl: 'https://www.irozhlas.cz/rss/irozhlas/tag/86021',
    accept: aboutKarvinaArea,
  },
  {
    id: 'idnes',
    label: 'iDNES.cz',
    // Ostrava and the Moravian-Silesian Region (30 items, about a fifth of them concern Karviná).
    feedUrl: 'https://servis.idnes.cz/rss.aspx?c=ostrava',
    accept: aboutKarvinaArea,
  },
  {
    id: 'ceskenoviny',
    label: 'České noviny',
    // ČTK's national feed (50 items): only what is about the city itself, not the nearby towns.
    feedUrl: 'https://www.ceskenoviny.cz/sluzby/rss/cr.php',
    accept: (item) => scopeOf(item) === 'karvina',
  },
  {
    id: 'hn',
    label: 'Hospodářské noviny',
    // The national "Domácí" section: only what is about the city itself, not the nearby towns.
    feedUrl: 'https://domaci.hn.cz/?m=rss',
    accept: (item) => scopeOf(item) === 'karvina',
  },
  {
    id: 'denikn',
    label: 'Deník N',
    // The national "Česko" section: only what is about the city itself, not the nearby towns.
    feedUrl: 'https://denikn.cz/cesko/feed/',
    accept: (item) => scopeOf(item) === 'karvina',
  },
  {
    id: 'lidovky',
    label: 'Lidovky.cz',
    // The national feed (30 items): only what is about the city itself, not the nearby towns.
    feedUrl: 'https://servis.lidovky.cz/rss.aspx?r=ln_lidovky',
    accept: (item) => scopeOf(item) === 'karvina',
  },
  {
    id: 'polar',
    label: 'Polar',
    feedUrl: 'https://polar.cz/rss/karvina.xml',
    scope: 'karvina',
    // Polar publishes this feed per town, so every item is about Karviná.
    accept: () => true,
  },
];

export type NewsRow = {
  guid: string;
  title: string;
  summary: string | null;
  image_url: string | null;
  url: string;
  published_at: string;
  source: string;
  source_label: string;
  scope: NewsScope;
  /** Set by the scraper after the feeds are read; a row without one has not been classified yet. */
  category?: NewsCategory | null;
};

export function toRows(source: NewsSource, items: RssItem[]): NewsRow[] {
  const seen = new Set<string>();
  const rows: NewsRow[] = [];
  for (const item of items) {
    if (!source.accept(item) || seen.has(item.guid)) continue;
    seen.add(item.guid);
    rows.push({
      guid: item.guid,
      title: item.title,
      summary: item.summary || null,
      image_url: item.imageUrl ?? null,
      url: item.guid,
      published_at: item.publishedAt,
      source: source.id,
      source_label: source.label,
      scope: source.scope ?? scopeOf(item),
    });
  }
  return rows;
}

export type NewsCollection = {
  rows: NewsRow[];
  errors: { source: string; message: string }[];
  attempted: string[];
};

/** Fetches every feed; one that fails is reported and the others still count. */
export async function collectNews(sources: NewsSource[] = NEWS_SOURCES): Promise<NewsCollection> {
  const results = await Promise.all(
    sources.map(async (source) => {
      try {
        const items = parseRss(await fetchText(source.feedUrl));
        if (items.length === 0) throw new Error('the feed has no items');
        return { source, rows: toRows(source, items) };
      } catch (e) {
        return { source, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );

  const rows: NewsRow[] = [];
  const errors: NewsCollection['errors'] = [];
  for (const r of results) {
    if ('error' in r && r.error) errors.push({ source: r.source.id, message: r.error });
    else if (r.rows) rows.push(...r.rows);
  }
  return { rows, errors, attempted: sources.map((s) => s.id) };
}
