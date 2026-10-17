import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, router } from 'expo-router';
import { rememberDays, savedDays, savedScroll } from '@/lib/listPosition';
import { PageScrollView, type PageScrollRef } from '@/components/PageScrollView';
import { useUpcomingEvents } from '@/lib/events';
import type { EventRow } from '@/lib/types';
import { ymdPragueFromIso, monthLabelPrague, todayPragueYmd } from '@/lib/formatting';
import { NO_FILTERS, filtersFromParams, filtersToParams, splitUpcoming, type Filters } from '@/lib/filters';
import PageHeader from '@/components/PageHeader';
import DaySection from '@/components/DaySection';
import LongRunningSection from '@/components/LongRunningSection';
import { LoadErrorScreen, LoadingScreen } from '@/components/ScreenState';
import { BLUE, CANVAS, SURFACE } from '@/lib/theme';

const NO_EVENTS: EventRow[] = [];

function groupByDay(events: EventRow[]): { day: string; events: EventRow[] }[] {
  const sorted = [...events].sort((a, b) => {
    const cmp = a.start.localeCompare(b.start);
    if (cmp !== 0) return cmp;
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time) return -1;
    if (b.time) return 1;
    return a.title.localeCompare(b.title, 'cs');
  });

  const map = new Map<string, EventRow[]>();
  for (const ev of sorted) {
    const k = ymdPragueFromIso(ev.start);
    const arr = map.get(k) ?? [];
    arr.push(ev);
    map.set(k, arr);
  }

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, evts]) => ({ day, events: evts }));
}

export default function EventsScreen() {
  const scrollRef = useRef<PageScrollRef>(null);
  const { isLoading, error, data, refetch, isRefetching } = useUpcomingEvents();
  const params = useLocalSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);

  const setFilters = useCallback((next: Filters) => {
    const qs = new URLSearchParams(filtersToParams(next)).toString();
    router.replace(qs ? `/?${qs}` : '/' );
  }, []);

  const resetFilters = useCallback(
    () => setFilters(NO_FILTERS),
    [setFilters],
  );

  const allEvents = data ?? NO_EVENTS;

  const lastUpdated = useMemo(
    () => allEvents.reduce((latest, e) => (e.updatedAt > latest ? e.updatedAt : latest), ''),
    [allEvents],
  );

  const { regular, longRunning, totalCount, visibleCount } = useMemo(
    () => splitUpcoming(allEvents, filters, todayPragueYmd()),
    [allEvents, filters],
  );

  const DAYS_PER_PAGE = 5;
  const dayGroups = useMemo(() => groupByDay(regular), [regular]);
  const paramsKey = JSON.stringify(params);
  const [visibleDayCount, setVisibleDayCount] = useState(() =>
    savedDays(paramsKey, DAYS_PER_PAGE),
  );

  const prevParamsKey = useRef(paramsKey);
  if (prevParamsKey.current !== paramsKey) {
    prevParamsKey.current = paramsKey;
    if (visibleDayCount !== DAYS_PER_PAGE) setVisibleDayCount(DAYS_PER_PAGE);
  }

  useEffect(() => {
    rememberDays(paramsKey, visibleDayCount);
  }, [paramsKey, visibleDayCount]);

  // Coming back from a detail: put the page where it was (the days are already loaded above).
  useFocusEffect(
    useCallback(() => {
      const y = savedScroll(paramsKey);
      if (!y) return;
      const id = requestAnimationFrame(() => scrollRef.current?.scrollTo({ y, animated: false }));
      return () => cancelAnimationFrame(id);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const visibleDayGroups = useMemo(
    () => dayGroups.slice(0, visibleDayCount),
    [dayGroups, visibleDayCount],
  );
  const hasMoreDays = visibleDayCount < dayGroups.length;

  const currentMonth = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
      const distanceFromBottom =
        contentSize.height - layoutMeasurement.height - contentOffset.y;
      if (distanceFromBottom < 600) {
        setVisibleDayCount((prev) =>
          Math.min(prev + DAYS_PER_PAGE, dayGroups.length),
        );
      }
    },
    [dayGroups.length],
  );

  if (isLoading) return <LoadingScreen />;

  // A failed background refresh must not hide events we already have.
  if (error && !data) return <LoadErrorScreen onRetry={() => refetch()} retrying={isRefetching} />;

  return (
    <SafeAreaView
      style={Platform.OS === 'web'
        ? { minHeight: '100dvh' as never, backgroundColor: CANVAS, overflow: 'visible' as never }
        : { flex: 1, backgroundColor: SURFACE }}
      edges={['top']}
    >
      <PageScrollView
        ref={scrollRef}
        style={{ flex: 1, backgroundColor: CANVAS }}
        contentContainerClassName="w-full pb-20"
        onScroll={handleScroll}
        scrollEventThrottle={200}
        role="main"
        nativeID="obsah"
      >
        <PageHeader
          section="akce"
          view="seznam"
          filters={filters}
          onFiltersChange={setFilters}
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
          ) : visibleCount === 0 ? (
            <View
              className="items-center gap-4 py-16"
              accessibilityLiveRegion="polite"
              aria-live="polite"
            >
              <Text className="text-center font-sans text-base text-ink-2">
                Žádné akce nevyhovují filtru.
              </Text>
              <Pressable
                onPress={resetFilters}
                accessibilityRole="button"
                accessibilityLabel="Zrušit všechny filtry"
                className="min-h-11 justify-center rounded-xl border border-line-strong bg-surface px-5 active:bg-muted"
              >
                <Text className="font-sans-semibold text-base text-red-600">Zrušit filtry</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {longRunning.length > 0 && (
                <View className="mt-5">
                  <LongRunningSection
                    events={longRunning}
                    forceOpen={dayGroups.length === 0 || filters.category.includes('vystavy')}
                  />
                </View>
              )}

              <View className="mt-7 gap-10">
                {visibleDayGroups.map((g, i) => {
                  const iso = g.events[0]?.start ?? g.day;
                  const month = iso.slice(0, 7);
                  const prevMonth = i > 0
                    ? (visibleDayGroups[i - 1].events[0]?.start ?? visibleDayGroups[i - 1].day).slice(0, 7)
                    : null;
                  const showMonthHeader = month !== prevMonth && !(i === 0 && month === currentMonth);

                  return (
                    <View key={g.day}>
                      {showMonthHeader && (
                        <View className="mb-5 mt-2 flex-row items-center gap-3">
                          <Text className="font-sans-semibold text-base text-ink-2">
                            {monthLabelPrague(iso)}
                          </Text>
                          <View className="h-px flex-1 bg-line-strong" />
                        </View>
                      )}
                      <DaySection dayIso={iso} events={g.events} />
                    </View>
                  );
                })}

                {hasMoreDays ? (
                  <ActivityIndicator
                    size="small"
                    color={BLUE}
                    accessibilityLabel="Načítám další dny"
                  />
                ) : dayGroups.length > 0 ? (
                  <Text className="pb-4 text-center font-sans text-sm text-ink-3">
                    To je všechno, co zatím víme.
                  </Text>
                ) : null}
              </View>
            </>
          )}
        </View>
      </PageScrollView>
    </SafeAreaView>
  );
}
