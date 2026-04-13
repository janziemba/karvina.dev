import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import db from '@/lib/db';
import type { DateRange, EventCategory, TargetAudience } from '@/lib/types';
import { ymdPragueFromIso } from '@/lib/formatting';
import { dateRangeBounds } from '@/lib/dateRange';
import FilterBar from '@/components/FilterBar';
import DaySection from '@/components/DaySection';
import LongRunningSection from '@/components/LongRunningSection';

type Filters = {
  search: string;
  category: EventCategory | '';
  targetAudience: TargetAudience | '';
  dateRange: DateRange | '';
  freeOnly: boolean;
};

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

function applyFilters(events: EventRow[], filters: Filters): EventRow[] {
  const q = filters.search.trim().toLowerCase();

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
    if (filters.freeOnly) {
      const p = (e.price ?? '').toLowerCase();
      if (!p.includes('zdarma') && !p.includes('free') && p !== '0 kč' && p !== '0' && p !== '') return false;
    }
    if (q) {
      const hay =
        `${e.title} ${e.description} ${e.venue} ${e.sourceLabel}`.toLowerCase();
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
  const scrollRef = useRef<ScrollView>(null);
  const { isLoading, error, data } = db.useQuery({ events: {} });
  const [filters, setFilters] = useState<Filters>({ search: '', category: '', targetAudience: '', dateRange: '', freeOnly: false });
  const [scraping, setScraping] = useState(false);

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

  useEffect(() => {
    setVisibleDayCount(DAYS_PER_PAGE);
  }, [filters]);

  const visibleDayGroups = useMemo(
    () => dayGroups.slice(0, visibleDayCount),
    [dayGroups, visibleDayCount],
  );
  const hasMoreDays = visibleDayCount < dayGroups.length;

  const handleFilterCategory = useCallback(
    (c: EventCategory) => {
      setFilters((f) => ({ ...f, category: f.category === c ? '' : c }));
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    },
    [],
  );
  const handleFilterAudience = useCallback(
    (a: TargetAudience) => {
      setFilters((f) => ({ ...f, targetAudience: f.targetAudience === a ? '' : a }));
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    },
    [],
  );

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

  const handleScrape = useCallback(async () => {
    setScraping(true);
    try {
      await fetch('/api/scrape', { method: 'POST' });
    } catch {
      /* ignore – data refreshes via InstantDB */
    } finally {
      setScraping(false);
    }
  }, []);

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#020617', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color="#f59e0b" />
        <Text style={{ marginTop: 16, color: '#94a3b8' }}>Načítám události…</Text>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#020617', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        <Text style={{ color: '#f87171', textAlign: 'center' }}>
          Chyba: {error.message}
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#020617' }} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerClassName="max-w-5xl w-full self-center px-4 pb-20 pt-6"
        onScroll={handleScroll}
        scrollEventThrottle={200}
      >
        <View className="border-b border-slate-800 pb-6">
          <Text className="text-sm font-medium uppercase tracking-wider text-amber-500/90">
            kamvkarvine.cz
          </Text>
          <Text className="mt-2 text-3xl font-bold tracking-tight text-white">
            Kam v Karviné
          </Text>
          <Text className="mt-3 text-sm leading-relaxed text-slate-400">
            Přehled nadcházejících akcí v Karviné z více zdrojů. Data se
            pravidelně aktualizují automaticky.
          </Text>
        </View>

        <View className="mt-6">
          <FilterBar
            filters={filters}
            onChange={(f) => setFilters(f)}
            totalCount={totalCount}
            visibleCount={visibleCount}
          />
        </View>

        {allEvents.length === 0 ? (
          <View className="py-16">
            <Text className="text-center text-slate-400">
              Zatím nejsou žádné události. Spusťte scrape endpoint.
            </Text>
            <Text className="mt-2 text-center text-xs text-slate-600">
              data keys: {JSON.stringify(Object.keys(data ?? {}))}
              {' | '}count: {data?.events?.length ?? 'nil'}
            </Text>
          </View>
        ) : visibleCount === 0 ? (
          <Text className="py-16 text-center text-slate-400">
            Žádné akce nevyhovují filtru.
          </Text>
        ) : (
          <View className="mt-8 gap-10">
            <LongRunningSection
              events={longRunning}
              onFilterCategory={handleFilterCategory}
              onFilterAudience={handleFilterAudience}
            />

            {longRunning.length > 0 && dayGroups.length > 0 && (
              <View className="border-t border-slate-800" />
            )}

            {visibleDayGroups.map((g) => (
              <DaySection
                key={g.day}
                dayIso={g.events[0]?.start ?? g.day}
                events={g.events}
                onFilterCategory={handleFilterCategory}
                onFilterAudience={handleFilterAudience}
              />
            ))}

            {hasMoreDays && (
              <ActivityIndicator size="small" color="#f59e0b" style={{ marginTop: 8 }} />
            )}
          </View>
        )}

        <View className="mt-16 border-t border-slate-800 pt-8">
          <Text className="text-center text-xs text-slate-500">
            Neoficiální agregátor · odkazy vedou na stránky pořadatelů
          </Text>
          <Text className="mt-2 text-center text-xs text-slate-500">
            Chybu můžete nahlásit na ziemba.jan@icloud.com
          </Text>
          <Pressable
            onPress={handleScrape}
            disabled={scraping}
            className="mt-4 self-center"
          >
            <Text className={`text-xs ${scraping ? 'text-slate-600' : 'text-slate-500 underline'}`}>
              {scraping ? 'Aktualizuji…' : 'Aktualizovat data'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
