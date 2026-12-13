'use client';

import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import type { EventRow } from '@lib/types';
import { todayPragueYmd } from '@lib/formatting';
import { NO_FILTERS, filtersFromParams, filtersToParams, type Filters } from '@lib/filters';
import { addMonths, buildCalendarModel, monthOf, type CalendarModel } from '@/app/karvinok/_lib/calendarModel';
import { lastUpdatedOf } from '@/app/karvinok/_lib/listModel';
import { PATHS } from '@/app/karvinok/_lib/paths';
import PageHeader from './PageHeader';
import CalendarToolbar from './CalendarToolbar';
import MonthCalendar from './MonthCalendar';
import DaySection from './DaySection';
import LongRunningSection from './LongRunningSection';

const NO_EVENTS: EventRow[] = [];

type Go = (next: { filters?: Filters; month?: string; day?: string }) => void;

function CalendarView({
  filters,
  go,
  lastUpdated,
  model,
}: {
  filters: Filters;
  go: Go;
  lastUpdated: string;
  model: CalendarModel;
}) {
  const { today, month, currentMonth, maxMonth, selected, days, monthLongRunning, totalCount, visibleCount } = model;

  return (
    <main id="obsah" className="w-full pb-20">
      <PageHeader
        section="akce"
        view="kalendar"
        filters={filters}
        onFiltersChange={(f) => go({ filters: f, month, day: selected })}
        totalCount={totalCount}
        visibleCount={visibleCount}
        lastUpdated={lastUpdated}
      />

      <div className="mx-auto w-full max-w-5xl px-4">
        {totalCount === 0 ? (
          <div className="py-16" aria-live="polite">
            <p className="text-center font-sans text-base text-ink-2">Zatím nejsou žádné události.</p>
          </div>
        ) : (
          <>
            <div className="mt-5">
              <CalendarToolbar
                month={month}
                canPrev={month > currentMonth}
                canNext={month < maxMonth}
                onPrev={() => go({ month: addMonths(month, -1) })}
                onNext={() => go({ month: addMonths(month, 1) })}
                onToday={() => go({})}
              />
            </div>

            <div className="mt-3">
              <MonthCalendar
                month={month}
                today={today}
                selected={selected}
                days={days}
                onSelect={(ymd) => go({ month: monthOf(ymd), day: ymd })}
              />
            </div>

            <div className="mt-8">
              <DaySection dayIso={selected} events={days[selected] ?? NO_EVENTS} />
            </div>

            {monthLongRunning.length > 0 ? (
              <div className="mt-8">
                <LongRunningSection events={monthLongRunning} />
              </div>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}

/**
 * The live calendar. The shown month (`mesic=YYYY-MM`) and the selected day (`den=YYYY-MM-DD`) live in the URL next to
 * the shared filters, so a month can be linked. Like the list, it is drawn afresh in the browser; the server sends the
 * current month without filters (`CalendarStatic`). Changes go through the History API: no navigation, no refetch.
 */
export default function CalendarScreen({ events }: { events: EventRow[] }) {
  const searchParams = useSearchParams();
  const paramsKey = searchParams.toString();
  const params = useMemo(() => Object.fromEntries(new URLSearchParams(paramsKey)), [paramsKey]);
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const lastUpdated = useMemo(() => lastUpdatedOf(events), [events]);
  const model = useMemo(
    () => buildCalendarModel(events, filters, { mesic: params.mesic, den: params.den }, todayPragueYmd()),
    [events, filters, params.mesic, params.den],
  );

  const go = useCallback<Go>(
    (next) => {
      const query = new URLSearchParams({
        ...filtersToParams({ ...(next.filters ?? filters), dateRange: '' }),
        ...(next.month ? { mesic: next.month } : {}),
        ...(next.day ? { den: next.day } : {}),
      }).toString();
      window.history.replaceState(null, '', query ? `${PATHS.calendar}?${query}` : PATHS.calendar);
    },
    [filters],
  );

  return <CalendarView filters={filters} go={go} lastUpdated={lastUpdated} model={model} />;
}

/** What the server sends as HTML: this month without filters (a cached page cannot read the URL). */
export function CalendarStatic({ model, lastUpdated }: { model: CalendarModel; lastUpdated: string }) {
  return <CalendarView filters={NO_FILTERS} go={() => {}} lastUpdated={lastUpdated} model={model} />;
}
