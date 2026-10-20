import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { PageScrollView } from '@/components/PageScrollView';
import PageHeader from '@/components/PageHeader';
import NewsCard from '@/components/NewsCard';
import TileGrid from '@/components/TileGrid';
import WebHead from '@/components/WebHead';
import ZpravodajSection from '@/components/ZpravodajSection';
import { LoadErrorScreen, LoadingScreen } from '@/components/ScreenState';
import {
  NO_NEWS_FILTERS,
  applyNewsFilters,
  newsFiltersFromParams,
  newsFiltersToParams,
  useNews,
  useZpravodaj,
  type NewsFilters,
  type NewsItem,
} from '@/lib/news';
import { CANVAS, SURFACE } from '@/lib/theme';

const NO_NEWS: NewsItem[] = [];
const PAGE_SIZE = 20;

/** Local news, newest first. Each card links to the article on the publisher's site. */
export default function NewsScreen() {
  const { isLoading, error, data, refetch, isRefetching } = useNews();
  // Not needed to show the page: while it loads, or if it fails, the section is simply absent.
  const { data: issues } = useZpravodaj();
  const [shown, setShown] = useState(PAGE_SIZE);
  const news = data ?? NO_NEWS;
  const params = useLocalSearchParams();
  const filters = useMemo(() => newsFiltersFromParams(params), [params]);
  const paramsKey = JSON.stringify(params);

  const setFilters = useCallback((next: NewsFilters) => {
    const qs = new URLSearchParams(newsFiltersToParams(next)).toString();
    router.replace((qs ? `/zpravy?${qs}` : '/zpravy') as never);
  }, []);

  // A different filter starts again from the newest articles.
  useEffect(() => setShown(PAGE_SIZE), [paramsKey]);

  const inScope = useMemo(
    () => (filters.nearby ? news : news.filter((n) => n.scope === 'karvina')),
    [news, filters.nearby],
  );
  const filtered = useMemo(() => applyNewsFilters(news, filters), [news, filters]);
  // The magazine is not an article with a topic or a source, so a search or filter hides it (like the long-running events).
  const showZpravodaj = !filters.search && !filters.category.length && !filters.source.length && !filters.dateRange;

  const lastUpdated = useMemo(
    () => news.reduce((latest, n) => (n.updatedAt > latest ? n.updatedAt : latest), ''),
    [news],
  );

  if (isLoading) return <LoadingScreen what="zprávy" />;
  // A failed background refresh must not hide the news we already have.
  if (error && !data) return <LoadErrorScreen what="Zprávy" onRetry={() => refetch()} retrying={isRefetching} />;

  return (
    <SafeAreaView
      style={Platform.OS === 'web'
        ? { minHeight: '100dvh' as never, backgroundColor: CANVAS, overflow: 'visible' as never }
        : { flex: 1, backgroundColor: SURFACE }}
      edges={['top']}
    >
      <WebHead>
        <title>Zprávy z Karviné – Kam v Karviné</title>
        <meta
          name="description"
          content="Aktuální zprávy z Karviné a okolí z Karvinského a havířovského deníku a z webu města. Odkazy vedou na původní články."
        />
      </WebHead>
      <PageScrollView
        style={{ flex: 1, backgroundColor: CANVAS }}
        contentContainerClassName="w-full pb-20"
        role="main"
        nativeID="obsah"
      >
        <PageHeader
          section="zpravy"
          lastUpdated={lastUpdated}
          filters={filters}
          onFiltersChange={setFilters}
          inScope={inScope}
          visibleCount={filtered.length}
        />

        <View className="w-full max-w-5xl self-center px-4">
          {showZpravodaj && issues?.length ? (
            <View className="mt-5">
              <ZpravodajSection issues={issues} />
            </View>
          ) : null}

          {news.length === 0 ? (
            <View className="py-16" accessibilityLiveRegion="polite" aria-live="polite">
              <Text className="text-center font-sans text-base text-ink-2">Zatím nejsou žádné zprávy.</Text>
            </View>
          ) : filtered.length === 0 ? (
            <View className="items-center gap-4 py-16" accessibilityLiveRegion="polite" aria-live="polite">
              <Text className="text-center font-sans text-base text-ink-2">Žádné zprávy nevyhovují filtru.</Text>
              <Pressable
                onPress={() => setFilters(NO_NEWS_FILTERS)}
                accessibilityRole="button"
                accessibilityLabel="Zrušit všechny filtry"
                className="min-h-11 justify-center rounded-xl border border-line-strong bg-surface px-5 active:bg-muted"
              >
                <Text className="font-sans-semibold text-base text-red-600">Zrušit filtry</Text>
              </Pressable>
            </View>
          ) : (
            <View className="mt-6 gap-5">
              <TileGrid label="Zprávy z Karviné">
                {filtered.slice(0, shown).map((n) => (
                  <NewsCard key={n.id} item={n} />
                ))}
              </TileGrid>

              {shown < filtered.length ? (
                <Pressable
                  onPress={() => setShown((n) => n + PAGE_SIZE)}
                  accessibilityRole="button"
                  accessibilityLabel="Zobrazit starší zprávy"
                  className="min-h-11 items-center justify-center self-center rounded-xl border border-line-strong bg-surface px-5 active:bg-muted"
                >
                  <Text className="font-sans-semibold text-base text-blue-600">Zobrazit starší</Text>
                </Pressable>
              ) : null}

              <Text className="pb-4 text-center font-sans text-sm text-ink-3">
                Zprávy patří jejich vydavatelům, odkazy vedou na původní články.
              </Text>
            </View>
          )}
        </View>
      </PageScrollView>
    </SafeAreaView>
  );
}
