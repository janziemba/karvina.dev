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
import {
  isDateRange,
  isEventCategory,
  isTargetAudience,
  type DateRange,
  type EventCategory,
  type EventRow,
  type TargetAudience,
} from '@/lib/types';
import {
  ymdPragueFromIso,
  monthLabelPrague,
  todayPragueYmd,
  formatUpdatedAt,
  isFreshUpdate,
} from '@/lib/formatting';
import { dateRangeBounds } from '@/lib/dateRange';
import FilterBar from '@/components/FilterBar';
import DaySection from '@/components/DaySection';
import LongRunningSection from '@/components/LongRunningSection';
import { categoryLabel } from '@/lib/eventCategory';
import { audienceLabel } from '@/lib/targetAudience';
import { BLUE, CANVAS, SURFACE } from '@/lib/theme';

type Filters = {
  search: string;
  category: EventCategory | '';
  targetAudience: TargetAudience | '';
  dateRange: DateRange | '';
};

const NO_EVENTS: EventRow[] = [];

function filtersFromParams(params: Record<string, string | string[]>): Filters {
  const str = (key: string) => {
    const v = params[key];
    return typeof v === 'string' ? v : '';
  };
  const kategorie = str('kategorie');
  const cilovka = str('cilovka');
  const datum = str('datum');
  return {
    search: str('hledat'),
    category: isEventCategory(kategorie) ? kategorie : '',
    targetAudience: isTargetAudience(cilovka) ? cilovka : '',
    dateRange: isDateRange(datum) ? datum : '',
  };
}

function filtersToParams(f: Filters): Record<string, string> {
  const p: Record<string, string> = {};
  if (f.search) p.hledat = f.search;
  if (f.category) p.kategorie = f.category;
  if (f.targetAudience) p.cilovka = f.targetAudience;
  if (f.dateRange) p.datum = f.dateRange;
  return p;
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function applyFilters(events: EventRow[], filters: Filters): EventRow[] {
  const q = normalize(filters.search.trim());

  let startBound: string | undefined;
  let endBound: string | undefined;
  if (filters.dateRange) {
    [startBound, endBound] = dateRangeBounds(filters.dateRange);
  }

  return events.filter((e) => {
    if (filters.category && e.category !== filters.category) return false;
    if (filters.targetAudience && e.targetAudience !== filters.targetAudience)
      return false;
    if (startBound && endBound) {
      const eventDay = ymdPragueFromIso(e.start);
      if (eventDay < startBound || eventDay > endBound) return false;
    }
    if (q) {
      const hay = normalize(
        `${e.title} ${e.description ?? ''} ${e.venue ?? ''} ${e.sourceLabel} ${categoryLabel(e.category)} ${audienceLabel(e.targetAudience)}`,
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function isNotPast(e: EventRow, today: string): boolean {
  return ymdPragueFromIso(e.end || e.start) >= today;
}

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
    () => setFilters({ search: '', category: '', targetAudience: '', dateRange: '' }),
    [setFilters],
  );

  const allEvents = data ?? NO_EVENTS;

  const lastUpdated = useMemo(
    () => allEvents.reduce((latest, e) => (e.updatedAt > latest ? e.updatedAt : latest), ''),
    [allEvents],
  );

  const { regular, longRunning, totalCount, visibleCount } = useMemo(() => {
    const today = todayPragueYmd();
    const current = allEvents.filter((e) => isNotPast(e, today));
    const reg = current.filter((e) => !e.isLongRunning);
    const lr = current.filter((e) => e.isLongRunning);
    const filteredReg = applyFilters(reg, filters);
    const filteredLr = applyFilters(lr, filters);
    return {
      regular: filteredReg,
      longRunning: filteredLr,
      totalCount: current.length,
      visibleCount: filteredReg.length + filteredLr.length,
    };
  }, [allEvents, filters]);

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

  if (isLoading) {
    return (
      <SafeAreaView
        style={{ flex: 1, backgroundColor: CANVAS, alignItems: 'center', justifyContent: 'center' }}
      >
        <View
          role="status"
          accessibilityLiveRegion="polite"
          aria-live="polite"
          style={{ alignItems: 'center' }}
        >
          <ActivityIndicator size="large" color={BLUE} accessibilityLabel="Načítám" />
          <Text className="mt-4 font-sans text-base text-ink-2">Načítám události…</Text>
        </View>
      </SafeAreaView>
    );
  }

  // A failed background refresh must not hide events we already have.
  if (error && !data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: CANVAS, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        <View accessibilityRole="alert" accessibilityLiveRegion="assertive" aria-live="assertive">
          <Text className="max-w-md text-center font-sans-medium text-base text-red-600">
            Události se nepodařilo načíst. Zkontrolujte připojení k internetu a zkuste to znovu.
          </Text>
        </View>
        <Pressable
          onPress={() => refetch()}
          disabled={isRefetching}
          accessibilityRole="button"
          accessibilityLabel="Zkusit načíst události znovu"
          className={`mt-4 min-h-11 justify-center rounded-xl border border-line-strong bg-surface px-5 active:bg-muted ${isRefetching ? 'opacity-60' : ''}`}
        >
          <Text className="font-sans-semibold text-base text-blue-600">
            {isRefetching ? 'Načítám…' : 'Zkusit znovu'}
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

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
        <View className="w-full border-b border-line bg-surface">
          <View className="w-full max-w-5xl self-center px-4 pb-4 pt-6">
            <Text
              accessibilityRole="header"
              aria-level={1}
              className="font-sans-bold text-[32px] leading-9 tracking-tight text-ink"
            >
              Kam v Karviné
            </Text>
            <Text className="mt-1.5 font-sans text-base text-ink-2">
              Akce z celé Karviné na jednom místě.
            </Text>
            {lastUpdated ? (
              <View className="mt-1.5 flex-row items-center gap-2">
                <View
                  className={`h-2 w-2 rounded-full ${isFreshUpdate(lastUpdated) ? 'bg-green-600' : 'bg-red-500'}`}
                  {...({ 'aria-hidden': true } as object)}
                />
                <Text className="font-sans text-sm text-ink-3">
                  Naposledy aktualizováno {formatUpdatedAt(lastUpdated)}
                </Text>
              </View>
            ) : null}

            <View
              className="mt-5"
              role="region"
              aria-label="Filtry událostí"
              accessibilityLabel="Filtry událostí"
            >
              <FilterBar
                filters={filters}
                onChange={(f) => setFilters(f)}
                totalCount={totalCount}
                visibleCount={visibleCount}
              />
            </View>
          </View>
        </View>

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
                    forceOpen={dayGroups.length === 0 || filters.category === 'vystavy'}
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
