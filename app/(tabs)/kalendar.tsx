import { useCallback, useMemo } from 'react';
import { Platform, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { PageScrollView } from '@/components/PageScrollView';
import PageHeader from '@/components/PageHeader';
import CalendarToolbar from '@/components/CalendarToolbar';
import MonthCalendar from '@/components/MonthCalendar';
import DaySection from '@/components/DaySection';
import LongRunningSection from '@/components/LongRunningSection';
import { LoadErrorScreen, LoadingScreen } from '@/components/ScreenState';
import { useUpcomingEvents } from '@/lib/events';
import { todayPragueYmd } from '@/lib/formatting';
import {
  addMonths,
  eventsByDay,
  isMonthKey,
  isYmd,
  lastDayOfMonth,
  lastEventMonth,
  monthOf,
  monthWeeks,
  overlapsDays,
} from '@/lib/calendar';
import {
  filtersFromParams,
  filtersToParams,
  splitUpcoming,
  type Filters,
} from '@/lib/filters';
import type { EventRow } from '@/lib/types';
import { CANVAS, SURFACE } from '@/lib/theme';

const NO_EVENTS: EventRow[] = [];

/**
 * Month calendar of the upcoming events. The shown month (`mesic=YYYY-MM`) and the selected day
 * (`den=YYYY-MM-DD`) live in the URL next to the shared filters, so a month can be linked and the
 * detail page's back button returns to it.
 */
export default function CalendarScreen() {
  const { isLoading, error, data, refetch, isRefetching } = useUpcomingEvents();
  const params = useLocalSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const allEvents = data ?? NO_EVENTS;

  const today = todayPragueYmd();
  const currentMonth = monthOf(today);

  const { regular, longRunning, unfilteredRegular, totalCount, visibleCount } = useMemo(
    () => splitUpcoming(allEvents, { ...filters, dateRange: '' }, today),
    [allEvents, filters, today],
  );

  const lastUpdated = useMemo(
    () => allEvents.reduce((latest, e) => (e.updatedAt > latest ? e.updatedAt : latest), ''),
    [allEvents],
  );

  // The data holds nothing before today, so earlier months would only look empty.
  const maxMonth = useMemo(
    () => lastEventMonth(unfilteredRegular, currentMonth),
    [unfilteredRegular, currentMonth],
  );

  const mesic = typeof params.mesic === 'string' ? params.mesic : '';
  const den = typeof params.den === 'string' ? params.den : '';
  const requested = isMonthKey(mesic) ? mesic : isYmd(den) ? monthOf(den) : currentMonth;
  const month = requested < currentMonth ? currentMonth : requested > maxMonth ? maxMonth : requested;
  const selected =
    isYmd(den) && monthOf(den) === month && den >= today
      ? den
      : month === currentMonth
        ? today
        : `${month}-01`;

  const go = useCallback((next: { filters?: Filters; month?: string; day?: string }) => {
    const query = new URLSearchParams({
      ...filtersToParams({ ...(next.filters ?? filters), dateRange: '' }),
      ...(next.month ? { mesic: next.month } : {}),
      ...(next.day ? { den: next.day } : {}),
    }).toString();
    router.replace((query ? `/kalendar?${query}` : '/kalendar') as never);
  }, [filters]);

  const monthStart = `${month}-01`;
  const monthEnd = lastDayOfMonth(month);

  // The grid also shows the neighbouring months' days at its edges, so look up those too.
  const days = useMemo(() => {
    const weeks = monthWeeks(month);
    const first = weeks[0][0];
    return eventsByDay(regular, first < today ? today : first, weeks[weeks.length - 1][6]);
  }, [regular, month, today]);

  const monthLongRunning = useMemo(
    () => longRunning.filter((e) => overlapsDays(e, monthStart, monthEnd)),
    [longRunning, monthStart, monthEnd],
  );

  if (isLoading) return <LoadingScreen />;
  if (error && !data) return <LoadErrorScreen onRetry={() => refetch()} retrying={isRefetching} />;

  return (
    <SafeAreaView
      style={Platform.OS === 'web'
        ? { minHeight: '100dvh' as never, backgroundColor: CANVAS, overflow: 'visible' as never }
        : { flex: 1, backgroundColor: SURFACE }}
      edges={['top']}
    >
      <PageScrollView
        style={{ flex: 1, backgroundColor: CANVAS }}
        contentContainerClassName="w-full pb-20"
        role="main"
        nativeID="obsah"
      >
        <PageHeader
          section="akce"
          view="kalendar"
          filters={filters}
          onFiltersChange={(f) => go({ filters: f, month, day: selected })}
          totalCount={totalCount}
          visibleCount={visibleCount}
          lastUpdated={lastUpdated}
        />

        <View className="w-full max-w-5xl self-center px-4">
          {allEvents.length === 0 ? (
            <View className="py-16" accessibilityLiveRegion="polite" aria-live="polite">
              <Text className="text-center font-sans text-base text-ink-2">
                Zatím nejsou žádné události.
              </Text>
            </View>
          ) : (
            <>
              <View className="mt-5">
                <CalendarToolbar
                  month={month}
                  canPrev={month > currentMonth}
                  canNext={month < maxMonth}
                  onPrev={() => go({ month: addMonths(month, -1) })}
                  onNext={() => go({ month: addMonths(month, 1) })}
                  onToday={() => go({})}
                />
              </View>

              <View className="mt-3">
                <MonthCalendar
                  month={month}
                  today={today}
                  selected={selected}
                  days={days}
                  onSelect={(ymd) => go({ month: monthOf(ymd), day: ymd })}
                />
              </View>

              <View className="mt-8">
                <DaySection dayIso={selected} events={days.get(selected) ?? NO_EVENTS} />
              </View>

              {monthLongRunning.length > 0 ? (
                <View className="mt-8">
                  <LongRunningSection events={monthLongRunning} />
                </View>
              ) : null}
            </>
          )}
        </View>
      </PageScrollView>
    </SafeAreaView>
  );
}
