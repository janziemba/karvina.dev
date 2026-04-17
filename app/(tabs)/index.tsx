import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { PageScrollView, type PageScrollRef } from '@/components/PageScrollView';
import db from '@/lib/db';
import type { DateRange, EventCategory, TargetAudience } from '@/lib/types';
import { ymdPragueFromIso, monthLabelPrague } from '@/lib/formatting';
import { dateRangeBounds } from '@/lib/dateRange';
import FilterBar from '@/components/FilterBar';
import DaySection from '@/components/DaySection';
import LongRunningSection from '@/components/LongRunningSection';

type Filters = {
  search: string;
  category: EventCategory | '';
  targetAudience: TargetAudience | '';
  dateRange: DateRange | '';
};

const VALID_CATEGORIES = new Set<string>([
  'koncerty', 'divadlo', 'predstaveni-show', 'kino', 'sport', 'vystavy',
  'prednasky-besedy', 'kurzy-workshopy', 'ostatni',
]);
const VALID_AUDIENCES = new Set<string>(['deti', 'mladistvi', 'dospeli', 'seniori']);
const VALID_DATE_RANGES = new Set<string>([
  'dnes', 'zitra', 'tento-vikend', 'pristi-vikend', 'tento-tyden', 'pristi-tyden',
]);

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
    category: VALID_CATEGORIES.has(kategorie) ? (kategorie as EventCategory) : '',
    targetAudience: VALID_AUDIENCES.has(cilovka) ? (cilovka as TargetAudience) : '',
    dateRange: VALID_DATE_RANGES.has(datum) ? (datum as DateRange) : '',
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

type EventRow = {
  id: string;
  eventId: string;
  slug: string;
  title: string;
  description: string;
  imageUrl: string;
  time: string;
  venue: string;
  start: string;
  end: string;
  url: string;
  source: string;
  sourceLabel: string;
  category: string;
  targetAudience: string;
  csfdRating: number;
  iDivadloRating: number;
  price: string;
  isLongRunning: boolean;
  durationMinutes: number;
};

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
        `${e.title} ${e.description} ${e.venue} ${e.sourceLabel}`,
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function isNotPast(e: EventRow): boolean {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const endDay = ymdPragueFromIso(e.end || e.start);
  return endDay >= today;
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
  const { isLoading, error, data } = db.useQuery({ events: {} });
  const params = useLocalSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);

  const setFilters = useCallback((next: Filters) => {
    const qs = new URLSearchParams(filtersToParams(next)).toString();
    router.replace(qs ? `/?${qs}` : '/' );
  }, []);

  const allEvents = (data?.events ?? []) as unknown as EventRow[];

  const { regular, longRunning, totalCount, visibleCount } = useMemo(() => {
    const current = allEvents.filter(isNotPast);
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
  const [visibleDayCount, setVisibleDayCount] = useState(DAYS_PER_PAGE);

  const paramsKey = JSON.stringify(params);
  const prevParamsKey = useRef(paramsKey);
  if (prevParamsKey.current !== paramsKey) {
    prevParamsKey.current = paramsKey;
    if (visibleDayCount !== DAYS_PER_PAGE) setVisibleDayCount(DAYS_PER_PAGE);
  }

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
        style={{ flex: 1, backgroundColor: '#020617', alignItems: 'center', justifyContent: 'center' }}
      >
        <View
          role="status"
          accessibilityLiveRegion="polite"
          aria-live="polite"
          style={{ alignItems: 'center' }}
        >
          <ActivityIndicator size="large" color="#f59e0b" accessibilityLabel="Načítám" />
          <Text style={{ marginTop: 16, color: '#cbd5e1' }}>Načítám události…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#020617', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        <View accessibilityRole="alert" accessibilityLiveRegion="assertive" aria-live="assertive">
          <Text style={{ color: '#fca5a5', textAlign: 'center' }}>
            Chyba: {error.message}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={Platform.OS === 'web'
        ? { minHeight: '100dvh' as never, backgroundColor: '#020617', overflow: 'visible' as never }
        : { flex: 1, backgroundColor: '#020617' }}
      edges={['top']}
    >
      <PageScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerClassName="max-w-5xl w-full self-center px-4 pb-20 pt-6"
        onScroll={handleScroll}
        scrollEventThrottle={200}
        role="main"
        nativeID="obsah"
      >
        <View className="border-b border-slate-800 pb-6">
          <Text className="text-sm font-medium uppercase tracking-wider text-amber-500/90">
            kamvkarvine.cz
          </Text>
          <Text
            accessibilityRole="header"
            aria-level={1}
            className="mt-2 text-3xl font-bold tracking-tight text-white"
          >
            Kam v Karviné
          </Text>
          <Text className="mt-3 text-sm leading-relaxed text-slate-300">
            Přehled nadcházejících akcí v Karviné z více zdrojů. Data se
            pravidelně aktualizují automaticky.
          </Text>
        </View>

        <View
          className="mt-6"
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

        {allEvents.length === 0 ? (
          <View className="py-16" accessibilityLiveRegion="polite" aria-live="polite">
            <Text className="text-center text-slate-300">
              Zatím nejsou žádné události.
            </Text>
          </View>
        ) : visibleCount === 0 ? (
          <View accessibilityLiveRegion="polite" aria-live="polite">
            <Text className="py-16 text-center text-slate-300">
              Žádné akce nevyhovují filtru.
            </Text>
          </View>
        ) : (
          <View className="mt-8 gap-10">
            <LongRunningSection events={longRunning} />

            {longRunning.length > 0 && dayGroups.length > 0 && (
              <View className="border-t border-slate-800" />
            )}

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
                    <View className="mb-4 mt-2 border-b border-slate-700 pb-2">
                      <Text className="text-base font-semibold tracking-wide text-slate-300">
                        {monthLabelPrague(iso)}
                      </Text>
                    </View>
                  )}
                  <DaySection dayIso={iso} events={g.events} />
                </View>
              );
            })}

            {hasMoreDays && (
              <ActivityIndicator size="small" color="#f59e0b" style={{ marginTop: 8 }} />
            )}
          </View>
        )}
      </PageScrollView>
    </SafeAreaView>
  );
}
