/** Topics of the news section. The ids are stored in `news.category`; the scraper assigns them. */
export const NEWS_CATEGORIES = [
  'politika',
  'mesto',
  'doprava',
  'krimi',
  'ekonomika',
  'skolstvi',
  'zdravi',
  'kultura',
  'sport',
  'ostatni',
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export function isNewsCategory(v: unknown): v is NewsCategory {
  return typeof v === 'string' && (NEWS_CATEGORIES as readonly string[]).includes(v);
}

const LABELS: Record<NewsCategory, string> = {
  politika: 'Politika a volby',
  mesto: 'Město a rozvoj',
  doprava: 'Doprava',
  krimi: 'Krimi a nehody',
  ekonomika: 'Ekonomika a práce',
  skolstvi: 'Školy a vzdělávání',
  zdravi: 'Zdraví a sociální péče',
  kultura: 'Kultura a volný čas',
  sport: 'Sport',
  ostatni: 'Ostatní',
};

export function newsCategoryLabel(c: NewsCategory): string {
  return LABELS[c] ?? c;
}
