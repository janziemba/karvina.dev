import { useQuery } from '@tanstack/react-query';
import type { Tables } from './database.types';
import { toError } from './events';
import { ymdPragueFromIso, todayPragueYmd } from './formatting';
import { isNewsCategory, newsCategoryLabel, type NewsCategory } from './newsCategory';
import { getSupabase } from './supabase';
import { ZPRAVODAJ_ISSUES, ZPRAVODAJ_SOURCE } from './zpravodaj';

export type NewsItem = {
  id: string;
  title: string;
  summary?: string;
  imageUrl?: string;
  url: string;
  /** ISO timestamp. */
  publishedAt: string;
  source: string;
  sourceLabel: string;
  /** Rows the scraper has not classified yet count as "ostatni". */
  category: NewsCategory;
  /** About the city itself, or about a nearby town. */
  scope: 'karvina' | 'okoli';
  updatedAt: string;
};

/** The newest articles are what matters; older ones are pruned by the scraper anyway. */
const MAX_ROWS = 100;

export function rowToNews(r: Tables<'news'>): NewsItem {
  return {
    id: r.id,
    title: r.title,
    summary: r.summary || undefined,
    imageUrl: r.image_url || undefined,
    url: r.url,
    publishedAt: r.published_at,
    source: r.source,
    sourceLabel: r.source_label,
    category: isNewsCategory(r.category) ? r.category : 'ostatni',
    scope: r.scope === 'okoli' ? 'okoli' : 'karvina',
    updatedAt: r.updated_at,
  };
}

/** Articles only: the zpravodaj issues are monthly, so they would fall out of the newest rows and are fetched on their own. */
export async function fetchNews(): Promise<NewsItem[]> {
  const { data, error } = await getSupabase()
    .from('news')
    .select('*')
    .neq('source', ZPRAVODAJ_SOURCE)
    .order('published_at', { ascending: false })
    .range(0, MAX_ROWS - 1);
  if (error) throw toError(error);
  return data.map(rowToNews);
}

export function useNews() {
  return useQuery({ queryKey: ['news'], queryFn: fetchNews });
}

/** The newest issues of Karvinský zpravodaj, newest first; each `url` is the PDF. */
export async function fetchZpravodaj(): Promise<NewsItem[]> {
  const { data, error } = await getSupabase()
    .from('news')
    .select('*')
    .eq('source', ZPRAVODAJ_SOURCE)
    .order('published_at', { ascending: false })
    .limit(ZPRAVODAJ_ISSUES);
  if (error) throw toError(error);
  return data.map(rowToNews);
}

export function useZpravodaj() {
  return useQuery({ queryKey: ['zpravodaj'], queryFn: fetchZpravodaj });
}

/** Whole calendar days (Prague) from `fromYmd` to `toYmd`. */
function daysBetween(fromYmd: string, toYmd: string): number {
  return Math.round((Date.parse(`${toYmd}T12:00:00Z`) - Date.parse(`${fromYmd}T12:00:00Z`)) / 86_400_000);
}

/**
 * How long ago an article appeared: "před 25 min" / "před 3 h" today, "včera", the weekday ("středa") for
 * the days before that up to six days back, then the date ("10. 10.", with the year when it is not this one).
 */
export function formatNewsAge(iso: string, now: Date = new Date()): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';

  const daysAgo = daysBetween(ymdPragueFromIso(iso), todayPragueYmd(now));
  if (daysAgo <= 0) {
    const minutes = Math.max(0, Math.round((now.getTime() - t.getTime()) / 60_000));
    if (minutes < 1) return 'právě teď';
    if (minutes < 60) return `před ${minutes} min`;
    return `před ${Math.floor(minutes / 60)} h`;
  }
  if (daysAgo === 1) return 'včera';
  if (daysAgo < 7) return t.toLocaleDateString('cs-CZ', { weekday: 'long', timeZone: 'Europe/Prague' });

  const sameYear = ymdPragueFromIso(iso).slice(0, 4) === todayPragueYmd(now).slice(0, 4);
  return t.toLocaleDateString('cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: sameYear ? undefined : 'numeric',
    timeZone: 'Europe/Prague',
  });
}

export const NEWS_DATE_RANGES = ['dnes', 'vcera', 'tyden'] as const;
export type NewsDateRange = (typeof NEWS_DATE_RANGES)[number];

export function newsDateRangeLabel(r: NewsDateRange): string {
  return { dnes: 'Dnes', vcera: 'Včera', tyden: 'Posledních 7 dní' }[r];
}

export type NewsFilters = {
  search: string;
  /** Several can be on at once: an article matches when it has any of them. */
  category: NewsCategory[];
  /** Source ids, e.g. "polar". */
  source: string[];
  dateRange: NewsDateRange | '';
  /** Also show news about the towns around Karviná; off by default. */
  nearby: boolean;
};

export const NO_NEWS_FILTERS: NewsFilters = { search: '', category: [], source: [], dateRange: '', nearby: false };

/** Filters live in the URL (`hledat`, `kategorie`, `zdroj`, `datum`, `okoli=1`) so a filtered view can be linked. */
export function newsFiltersFromParams(params: Record<string, string | string[]>): NewsFilters {
  const str = (key: string) => {
    const v = params[key];
    return typeof v === 'string' ? v : '';
  };
  const list = (key: string) => [...new Set(str(key).split(',').filter(Boolean))];
  const datum = str('datum');
  return {
    search: str('hledat'),
    category: list('kategorie').filter(isNewsCategory),
    source: list('zdroj'),
    dateRange: (NEWS_DATE_RANGES as readonly string[]).includes(datum) ? (datum as NewsDateRange) : '',
    nearby: str('okoli') === '1',
  };
}

export function newsFiltersToParams(f: NewsFilters): Record<string, string> {
  const p: Record<string, string> = {};
  if (f.search) p.hledat = f.search;
  if (f.category.length) p.kategorie = f.category.join(',');
  if (f.source.length) p.zdroj = f.source.join(',');
  if (f.dateRange) p.datum = f.dateRange;
  if (f.nearby) p.okoli = '1';
  return p;
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** `YYYY-MM-DD` shifted by whole days (calendar arithmetic in UTC, so no daylight-saving surprises). */
function shiftDay(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dateBounds(r: NewsDateRange, today: string): [string, string] {
  if (r === 'dnes') return [today, today];
  if (r === 'vcera') return [shiftDay(today, -1), shiftDay(today, -1)];
  return [shiftDay(today, -6), today];
}

export function applyNewsFilters(items: NewsItem[], filters: NewsFilters, today = todayPragueYmd()): NewsItem[] {
  const q = normalize(filters.search.trim());
  const bounds = filters.dateRange ? dateBounds(filters.dateRange, today) : undefined;

  return items.filter((n) => {
    if (!filters.nearby && n.scope === 'okoli') return false;
    if (filters.category.length && !filters.category.includes(n.category)) return false;
    if (filters.source.length && !filters.source.includes(n.source)) return false;
    if (bounds) {
      const day = ymdPragueFromIso(n.publishedAt);
      if (day < bounds[0] || day > bounds[1]) return false;
    }
    if (q) {
      const hay = normalize(`${n.title} ${n.summary ?? ''} ${n.sourceLabel} ${newsCategoryLabel(n.category)}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
