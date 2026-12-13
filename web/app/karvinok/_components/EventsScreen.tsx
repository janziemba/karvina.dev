'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import type { EventRow } from '@lib/types';
import { monthLabelPrague, todayPragueYmd } from '@lib/formatting';
import { NO_FILTERS, filtersFromParams, filtersToParams, type Filters } from '@lib/filters';
import { BLUE } from '@lib/theme';
import { DAYS_PER_PAGE, buildListModel, type ListModel } from '@/app/karvinok/_lib/listModel';
import { rememberDays, rememberScroll, savedDays, savedScroll } from '@/app/karvinok/_lib/listPosition';
import PageHeader from './PageHeader';
import DaySection from './DaySection';
import LongRunningSection from './LongRunningSection';

type ViewProps = {
  /** The URL's query string; the loaded days and the scroll position are remembered per query. */
  paramsKey: string;
  filters: Filters;
  onFiltersChange: (f: Filters) => void;
  lastUpdated: string;
  model: ListModel;
};

/** The whole screen as a pure view of its model. The live screen and the server's static copy both draw this. */
function EventsView({ paramsKey, filters, onFiltersChange, lastUpdated, model }: ViewProps) {
  const { dayGroups, totalDays, longRunning, totalCount, visibleCount } = model;
  const [visibleDayCount, setVisibleDayCount] = useState(() => savedDays(paramsKey, DAYS_PER_PAGE));
  const sentinelRef = useRef<HTMLDivElement>(null);

  // A different query (another filter) starts again at the top with the first days.
  const [prevKey, setPrevKey] = useState(paramsKey);
  if (prevKey !== paramsKey) {
    setPrevKey(paramsKey);
    if (visibleDayCount !== DAYS_PER_PAGE) setVisibleDayCount(DAYS_PER_PAGE);
  }

  useEffect(() => {
    rememberDays(paramsKey, visibleDayCount);
  }, [paramsKey, visibleDayCount]);

  // Coming back from a detail: put the page where it was (the days are already loaded, see the initial state).
  useLayoutEffect(() => {
    const y = savedScroll(paramsKey);
    if (y) window.scrollTo({ top: y, behavior: 'instant' });
    // Only on arrival; later changes of the query start at the top.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasMoreDays = visibleDayCount < totalDays;

  // Load the next days when the end of the list comes within 600 px of the viewport. A new observer after every batch
  // reports the sentinel's state at once, so a batch that did not push it out of range loads the next one.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMoreDays) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisibleDayCount((n) => Math.min(n + DAYS_PER_PAGE, totalDays));
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMoreDays, visibleDayCount, totalDays]);

  const visibleDayGroups = dayGroups.slice(0, visibleDayCount);
  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit' }).format(
    new Date(),
  );

  return (
    <main id="obsah" className="w-full pb-20">
      <PageHeader
        section="akce"
        view="seznam"
        filters={filters}
        onFiltersChange={onFiltersChange}
        totalCount={totalCount}
        visibleCount={visibleCount}
        lastUpdated={lastUpdated}
      />

      <div className="mx-auto w-full max-w-5xl px-4">
        {totalCount === 0 ? (
          <div className="py-16" aria-live="polite">
            <p className="text-center font-sans text-base text-ink-2">Zatím nejsou žádné události.</p>
          </div>
        ) : visibleCount === 0 ? (
          <div className="flex flex-col items-center gap-4 py-16" aria-live="polite">
            <p className="text-center font-sans text-base text-ink-2">Žádné akce nevyhovují filtru.</p>
            <button
              type="button"
              onClick={() => onFiltersChange(NO_FILTERS)}
              aria-label="Zrušit všechny filtry"
              className="min-h-11 rounded-xl border border-line-strong bg-surface px-5 active:bg-muted"
            >
              <span className="font-sans-semibold text-base text-red-600">Zrušit filtry</span>
            </button>
          </div>
        ) : (
          <>
            {longRunning.length > 0 && (
              <div className="mt-5">
                <LongRunningSection
                  events={longRunning}
                  forceOpen={totalDays === 0 || filters.category.includes('vystavy')}
                  onOpenEvent={rememberScroll}
                />
              </div>
            )}

            <div className="mt-7 flex flex-col gap-10">
              {visibleDayGroups.map((g, i) => {
                const iso = g.events[0]?.start ?? g.day;
                const month = iso.slice(0, 7);
                const prevMonth =
                  i > 0 ? (visibleDayGroups[i - 1].events[0]?.start ?? visibleDayGroups[i - 1].day).slice(0, 7) : null;
                const showMonthHeader = month !== prevMonth && !(i === 0 && month === currentMonth);

                return (
                  <div key={g.day}>
                    {showMonthHeader && (
                      <div className="mt-2 mb-5 flex items-center gap-3">
                        <p className="font-sans-semibold text-base text-ink-2">{monthLabelPrague(iso)}</p>
                        <div className="h-px flex-1 bg-line-strong" />
                      </div>
                    )}
                    <DaySection dayIso={iso} events={g.events} onOpenEvent={rememberScroll} />
                  </div>
                );
              })}

              {hasMoreDays ? (
                <div ref={sentinelRef} role="status" aria-label="Načítám další dny" className="flex justify-center">
                  <Loader2 size={20} color={BLUE} className="animate-spin" aria-hidden="true" />
                </div>
              ) : totalDays > 0 ? (
                <p className="pb-4 text-center font-sans text-sm text-ink-3">To je všechno, co zatím víme.</p>
              ) : null}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

/**
 * The live screen. The filters are the URL's query string, read with `useSearchParams`, so the server renders a copy
 * without filters (`EventsStatic`, as the Suspense fallback in `app/page.tsx`) and the browser draws this one afresh,
 * with the real filters and the real "today". Filter changes go through the History API, which Next folds into
 * `useSearchParams`; the page does not navigate or refetch.
 */
export default function EventsScreen({ events, lastUpdated }: { events: EventRow[]; lastUpdated: string }) {
  const searchParams = useSearchParams();
  const paramsKey = searchParams.toString();
  const filters = useMemo(() => filtersFromParams(Object.fromEntries(new URLSearchParams(paramsKey))), [paramsKey]);

  const setFilters = useCallback((next: Filters) => {
    const qs = new URLSearchParams(filtersToParams(next)).toString();
    window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  }, []);

  const model = useMemo(() => buildListModel(events, filters, todayPragueYmd()), [events, filters]);

  return <EventsView paramsKey={paramsKey} filters={filters} onFiltersChange={setFilters} lastUpdated={lastUpdated} model={model} />;
}

/** What the server sends as HTML: no filters (the server cannot know them on a cached page) and only the first days. */
export function EventsStatic({ model, lastUpdated }: { model: ListModel; lastUpdated: string }) {
  return <EventsView paramsKey="" filters={NO_FILTERS} onFiltersChange={() => {}} lastUpdated={lastUpdated} model={model} />;
}
