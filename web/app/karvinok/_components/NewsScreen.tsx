'use client';

import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  NO_NEWS_FILTERS,
  applyNewsFilters,
  newsFiltersFromParams,
  newsFiltersToParams,
  type NewsFilters,
  type NewsItem,
} from '@lib/news';
import { PAGE_SIZE } from '@/app/karvinok/_lib/newsModel';
import { PATHS } from '@/app/karvinok/_lib/paths';
import PageHeader from './PageHeader';
import NewsCard from './NewsCard';
import TileGrid from './TileGrid';
import ZpravodajSection from './ZpravodajSection';

type ViewProps = {
  paramsKey: string;
  filters: NewsFilters;
  onFiltersChange: (f: NewsFilters) => void;
  news: NewsItem[];
  issues: NewsItem[];
  lastUpdated: string;
};

/** Local news, newest first. Each card links to the article on the publisher's site. */
function NewsView({ paramsKey, filters, onFiltersChange, news, issues, lastUpdated }: ViewProps) {
  const [shown, setShown] = useState(PAGE_SIZE);
  // A different filter starts again from the newest articles.
  const [prevKey, setPrevKey] = useState(paramsKey);
  if (prevKey !== paramsKey) {
    setPrevKey(paramsKey);
    setShown(PAGE_SIZE);
  }

  const inScope = useMemo(() => (filters.nearby ? news : news.filter((n) => n.scope === 'karvina')), [news, filters.nearby]);
  const filtered = useMemo(() => applyNewsFilters(news, filters), [news, filters]);
  // The magazine is not an article with a topic or a source, so a search or filter hides it (like the long-running events).
  const showZpravodaj = !filters.search && !filters.category.length && !filters.source.length && !filters.dateRange;

  return (
    <main id="obsah" className="w-full pb-20">
      <PageHeader
        section="zpravy"
        lastUpdated={lastUpdated}
        filters={filters}
        onFiltersChange={onFiltersChange}
        inScope={inScope}
        visibleCount={filtered.length}
      />

      <div className="mx-auto w-full max-w-5xl px-4">
        {showZpravodaj && issues.length ? (
          <div className="mt-5">
            <ZpravodajSection issues={issues} />
          </div>
        ) : null}

        {news.length === 0 ? (
          <div className="py-16" aria-live="polite">
            <p className="text-center font-sans text-base text-ink-2">Zatím nejsou žádné zprávy.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-16" aria-live="polite">
            <p className="text-center font-sans text-base text-ink-2">Žádné zprávy nevyhovují filtru.</p>
            <button
              type="button"
              onClick={() => onFiltersChange(NO_NEWS_FILTERS)}
              aria-label="Zrušit všechny filtry"
              className="min-h-11 rounded-xl border border-line-strong bg-surface px-5 active:bg-muted"
            >
              <span className="font-sans-semibold text-base text-red-600">Zrušit filtry</span>
            </button>
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-5">
            <TileGrid label="Zprávy z Karviné">
              {filtered.slice(0, shown).map((n) => (
                <NewsCard key={n.id} item={n} />
              ))}
            </TileGrid>

            {shown < filtered.length ? (
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE_SIZE)}
                aria-label="Zobrazit starší zprávy"
                className="min-h-11 self-center rounded-xl border border-line-strong bg-surface px-5 active:bg-muted"
              >
                <span className="font-sans-semibold text-base text-blue-600">Zobrazit starší</span>
              </button>
            ) : null}

            <p className="pb-4 text-center font-sans text-sm text-ink-3">
              Zprávy patří jejich vydavatelům, odkazy vedou na původní články.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

/** The live news page; filters are the URL's query string (see `EventsScreen`). */
export default function NewsScreen({ news, issues, lastUpdated }: { news: NewsItem[]; issues: NewsItem[]; lastUpdated: string }) {
  const searchParams = useSearchParams();
  const paramsKey = searchParams.toString();
  const filters = useMemo(() => newsFiltersFromParams(Object.fromEntries(new URLSearchParams(paramsKey))), [paramsKey]);

  const setFilters = useCallback((next: NewsFilters) => {
    const qs = new URLSearchParams(newsFiltersToParams(next)).toString();
    window.history.replaceState(null, '', qs ? `${PATHS.news}?${qs}` : PATHS.news);
  }, []);

  return <NewsView paramsKey={paramsKey} filters={filters} onFiltersChange={setFilters} news={news} issues={issues} lastUpdated={lastUpdated} />;
}

/** What the server sends as HTML: the newest articles without filters. */
export function NewsStatic({ news, issues, lastUpdated }: { news: NewsItem[]; issues: NewsItem[]; lastUpdated: string }) {
  return <NewsView paramsKey="" filters={NO_NEWS_FILTERS} onFiltersChange={() => {}} news={news} issues={issues} lastUpdated={lastUpdated} />;
}
