import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageScrollView, type PageScrollRef } from '@/components/PageScrollView';
import { useLocalSearchParams, router, Link } from 'expo-router';
import Head from 'expo-router/head';
import { GestureViewer } from 'react-native-gesture-image-viewer';
import db from '@/lib/db';
import type { EventCategory, TargetAudience } from '@/lib/types';
import { categoryLabel, categoryBadgeClasses, categoryIcon } from '@/lib/eventCategory';
import { audienceLabel, audienceBadgeClasses, audienceIcon } from '@/lib/targetAudience';
import { formatWhenLine, stripVenueNoise, ymdPragueFromIso } from '@/lib/formatting';
import { venueMapsUrl } from '@/lib/venueAddress';
import { Calendar, CalendarPlus, ExternalLink, Film, ImageOff, Languages, MapPin, ShieldCheck, Star, Ticket } from 'lucide-react-native';
import { buildIcsEvent, icsFilename } from '@/lib/ics';
import { normalizeTitle } from '@/lib/titleMatch';
import EventCard from '@/components/EventCard';

function truncate(s: string, n: number): string {
  const clean = s.replace(/\s+/g, ' ').trim();
  return clean.length <= n ? clean : clean.slice(0, n - 1).trimEnd() + '…';
}

function externalDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export default function EventDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { isLoading, data } = db.useQuery({ events: {} });
  const [imageOpen, setImageOpen] = useState(false);
  const scrollRef = useRef<PageScrollRef>(null);

  useEffect(() => {
    if (Platform.OS === 'web') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    } else {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [slug]);

  const event = (data?.events ?? []).find(
    (e: Record<string, unknown>) => e.slug === slug || e.id === slug,
  ) as Record<string, unknown> | undefined;

  const renderViewerImage = useCallback(
    (uri: string) => (
      <Image
        source={{ uri }}
        style={{ width: '100%', height: '100%' }}
        resizeMode="contain"
        accessibilityLabel="Plakát události"
        alt="Plakát události"
      />
    ),
    [],
  );

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#020617', alignItems: 'center', justifyContent: 'center' }}>
        <View
          role="status"
          accessibilityLiveRegion="polite"
          aria-live="polite"
          style={{ alignItems: 'center' }}
        >
          <ActivityIndicator size="large" color="#f59e0b" accessibilityLabel="Načítám" />
          <Text style={{ marginTop: 12, color: '#cbd5e1' }}>Načítám událost…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!event) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#020617', alignItems: 'center', justifyContent: 'center' }}>
        <Head>
          <title>Událost nenalezena – Kam v Karviné</title>
          <meta name="robots" content="noindex" />
        </Head>
        <View accessibilityRole="alert" accessibilityLiveRegion="assertive" aria-live="assertive">
          <Text style={{ color: '#cbd5e1' }}>Událost nenalezena</Text>
        </View>
        <Link href="/" accessibilityLabel="Zpět na seznam událostí" asChild>
          <Pressable
            accessibilityRole="link"
            style={{ marginTop: 16, paddingVertical: 8, paddingHorizontal: 12 }}
          >
            <Text style={{ color: '#f59e0b' }}>Zpět na seznam</Text>
          </Pressable>
        </Link>
      </SafeAreaView>
    );
  }

  const cat = (event.category as string as EventCategory) ?? 'ostatni';
  const aud = ((event.targetAudience as string) || 'dospeli') as TargetAudience;
  const title = event.title as string;
  const description = event.description as string | undefined;
  const imageUrl = event.imageUrl as string | undefined;
  const venue = event.venue ? stripVenueNoise(event.venue as string) : '';
  const when = formatWhenLine(
    event.start as string,
    (event.time as string) || undefined,
    (event.end as string) || undefined,
    event.isLongRunning as boolean,
    true,
  );
  const price = event.price as string | undefined;
  const sourceLabel = event.sourceLabel as string;
  const url = event.url as string;
  const csfdRating = event.csfdRating as number | undefined;
  const csfdUrl = event.csfdUrl as string | undefined;
  const iDivadloRating = event.iDivadloRating as number | undefined;
  const iDivadloUrl = event.iDivadloUrl as string | undefined;
  const movieFormat = event.movieFormat as string | undefined;
  const movieLanguage = event.movieLanguage as string | undefined;
  const movieAccessibility = event.movieAccessibility as string | undefined;
  const isKino = cat === 'kino';

  const metaDescription = truncate(
    description ? description : `${title}${venue ? ` – ${venue}` : ''}${when ? `, ${when}` : ''}. Zdroj: ${sourceLabel}.`,
    160,
  );
  const pageTitle = `${title} – Kam v Karviné`;
  const externalHost = externalDomain(url);

  const currentNorm = normalizeTitle(title);
  const todayYmd = ymdPragueFromIso(new Date().toISOString());
  const relatedEvents = (data?.events ?? [])
    .filter((e: Record<string, unknown>) => e.id !== event.id)
    .filter((e: Record<string, unknown>) => normalizeTitle((e.title as string) || '') === currentNorm)
    .filter((e: Record<string, unknown>) => ymdPragueFromIso(e.start as string) >= todayYmd)
    .sort((a: Record<string, unknown>, b: Record<string, unknown>) =>
      ((a.start as string) || '').localeCompare((b.start as string) || ''),
    )
    .slice(0, 12);

  return (
    <SafeAreaView
      style={Platform.OS === 'web'
        ? { minHeight: '100dvh' as never, backgroundColor: '#020617', overflow: 'visible' as never }
        : { flex: 1, backgroundColor: '#020617' }}
      edges={['top']}
    >
      <Head>
        <title>{pageTitle}</title>
        <meta name="description" content={metaDescription} />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:type" content="article" />
        {imageUrl ? <meta property="og:image" content={imageUrl} /> : null}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={pageTitle} />
        <meta name="twitter:description" content={metaDescription} />
        {imageUrl ? <meta name="twitter:image" content={imageUrl} /> : null}
      </Head>
      <PageScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerClassName="max-w-5xl w-full self-center px-4 pb-20 pt-4"
        role="main"
        nativeID="obsah"
      >
        <Link href="/" asChild accessibilityLabel="Zpět na seznam událostí">
          <Pressable
            accessibilityRole="link"
            className="mb-4 self-start py-2 pr-3"
          >
            <Text className="text-sm text-amber-400">← Zpět na seznam</Text>
          </Pressable>
        </Link>

        <View className="flex-row flex-wrap gap-1.5">
          <Link
            href={`/?kategorie=${cat}` as never}
            asChild
            replace
            accessibilityLabel={`Filtrovat akce v kategorii ${categoryLabel(cat)}`}
          >
            <Pressable accessibilityRole="link">
              <View className={`flex-row items-center gap-1 rounded-full border px-2.5 py-0.5 ${categoryBadgeClasses(cat)}`}>
                {(() => { const Icon = categoryIcon(cat); return <Icon size={12} color="currentColor" {...({ 'aria-hidden': true } as object)} />; })()}
                <Text className="text-xs font-medium" style={{ color: 'inherit' }}>
                  {categoryLabel(cat)}
                </Text>
              </View>
            </Pressable>
          </Link>
          {aud !== 'dospeli' && (
            <Link
              href={`/?cilovka=${aud}` as never}
              asChild
              replace
              accessibilityLabel={`Filtrovat akce pro cílovou skupinu ${audienceLabel(aud)}`}
            >
              <Pressable accessibilityRole="link">
                <View className={`flex-row items-center gap-1 rounded-full border px-2.5 py-0.5 ${audienceBadgeClasses(aud)}`}>
                  {(() => { const Icon = audienceIcon(aud); return <Icon size={12} color="currentColor" {...({ 'aria-hidden': true } as object)} />; })()}
                  <Text className="text-xs font-medium" style={{ color: 'inherit' }}>
                    {audienceLabel(aud)}
                  </Text>
                </View>
              </Pressable>
            </Link>
          )}
        </View>

        <Text
          accessibilityRole="header"
          aria-level={1}
          className="mt-4 text-2xl font-bold tracking-tight text-white"
        >
          {title}
        </Text>

        <Text className="mt-1 text-xs text-slate-400">Zdroj: {sourceLabel}</Text>

        <Pressable
          onPress={() => imageUrl && setImageOpen(true)}
          disabled={!imageUrl}
          accessibilityRole={imageUrl ? 'button' : undefined}
          accessibilityLabel={imageUrl ? `Zvětšit plakát události: ${title}` : undefined}
          accessibilityHint={imageUrl ? 'Otevře celoobrazovkový prohlížeč obrázku' : undefined}
          accessibilityState={{ disabled: !imageUrl }}
        >
          <View className={`mt-4 aspect-square self-center items-center justify-center overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950/40 ${Platform.OS === 'web' ? 'w-1/2' : 'w-full'}`}>
            {imageUrl ? (
              <Image
                source={{ uri: imageUrl }}
                className="h-full w-full"
                resizeMode="contain"
                accessibilityLabel={`Plakát události: ${title}`}
                alt={`Plakát události: ${title}`}
                accessibilityIgnoresInvertColors
              />
            ) : (
              <ImageOff
                size={64}
                color="#334155"
                {...({ 'aria-hidden': true } as object)}
              />
            )}
          </View>
        </Pressable>
        {imageUrl ? (
          <Modal
            visible={imageOpen}
            transparent
            animationType="fade"
            onRequestClose={() => setImageOpen(false)}
            accessibilityViewIsModal
          >
            <GestureViewer
              data={[imageUrl]}
              renderItem={renderViewerImage}
              ListComponent={ScrollView}
              onDismiss={() => setImageOpen(false)}
              maxZoomScale={4}
              enableDoubleTapZoom
              enablePinchZoom
              backdropStyle={{ backgroundColor: 'rgba(0,0,0,0.95)' }}
            />
            <Pressable
              onPress={() => setImageOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Zavřít plakát"
              style={{
                position: 'absolute',
                top: 48,
                right: 16,
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: 'rgba(0,0,0,0.6)',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 10,
              }}
            >
              <Text style={{ color: '#fff', fontSize: 22, lineHeight: 24 }}>✕</Text>
            </Pressable>
          </Modal>
        ) : null}

        <View className="mt-6 gap-3">
          {venue ? (
            <View className="flex-row items-start gap-2" role="group">
              <MapPin
                size={16}
                color="#94a3b8"
                style={{ marginTop: 2 }}
                {...({ 'aria-hidden': true } as object)}
              />
              <Text className="text-sm text-slate-400">Místo:</Text>
              <Link
                href={venueMapsUrl(venue) as never}
                asChild
                target="_blank"
                rel="noopener noreferrer"
                accessibilityLabel={`Otevřít ${venue} v Mapách (nové okno)`}
              >
                <Pressable
                  accessibilityRole="link"
                  className="flex-1"
                  onPress={(ev) => {
                    if (Platform.OS !== 'web') {
                      ev.preventDefault?.();
                      Linking.openURL(venueMapsUrl(venue));
                    }
                  }}
                >
                  <Text className="text-sm text-amber-400 underline">{venue}</Text>
                </Pressable>
              </Link>
            </View>
          ) : null}

          <View className="flex-row items-start gap-2" role="group">
            <Calendar
              size={16}
              color="#94a3b8"
              style={{ marginTop: 2 }}
              {...({ 'aria-hidden': true } as object)}
            />
            <Text className="text-sm text-slate-400">Datum:</Text>
            <Text className="flex-1 text-sm text-slate-100">{when}</Text>
          </View>

          {price ? (
            <View className="flex-row items-start gap-2" role="group">
              <Ticket
                size={16}
                color="#94a3b8"
                style={{ marginTop: 2 }}
                {...({ 'aria-hidden': true } as object)}
              />
              <Text className="text-sm text-slate-400">Vstupné:</Text>
              <Text className="flex-1 text-sm font-medium text-emerald-300">{price}</Text>
            </View>
          ) : null}

          {isKino && movieFormat ? (
            <View className="flex-row items-start gap-2" role="group">
              <Film
                size={16}
                color="#94a3b8"
                style={{ marginTop: 2 }}
                {...({ 'aria-hidden': true } as object)}
              />
              <Text className="text-sm text-slate-400">Formát:</Text>
              <Text className="flex-1 text-sm text-slate-100">{movieFormat}</Text>
            </View>
          ) : null}

          {isKino && movieLanguage ? (
            <View className="flex-row items-start gap-2" role="group">
              <Languages
                size={16}
                color="#94a3b8"
                style={{ marginTop: 2 }}
                {...({ 'aria-hidden': true } as object)}
              />
              <Text className="text-sm text-slate-400">Znění:</Text>
              <Text className="flex-1 text-sm text-slate-100">{movieLanguage}</Text>
            </View>
          ) : null}

          {isKino && movieAccessibility ? (
            <View className="flex-row items-start gap-2" role="group">
              <ShieldCheck
                size={16}
                color="#94a3b8"
                style={{ marginTop: 2 }}
                {...({ 'aria-hidden': true } as object)}
              />
              <Text className="text-sm text-slate-400">Přístupnost:</Text>
              <Text className="flex-1 text-sm text-slate-100">{movieAccessibility}</Text>
            </View>
          ) : null}

          {csfdRating ? (
            <View className="flex-row items-start gap-2" role="group">
              <Star
                size={16}
                color="#94a3b8"
                style={{ marginTop: 2 }}
                {...({ 'aria-hidden': true } as object)}
              />
              <Text className="text-sm text-slate-400">ČSFD:</Text>
              {csfdUrl ? (
                <Link
                  href={csfdUrl as never}
                  asChild
                  target="_blank"
                  rel="noopener noreferrer"
                  accessibilityLabel={`ČSFD hodnocení ${csfdRating} procent, otevřít ČSFD (nové okno)`}
                >
                  <Pressable
                    accessibilityRole="link"
                    className="flex-1"
                    onPress={(ev) => {
                      if (Platform.OS !== 'web') {
                        ev.preventDefault?.();
                        Linking.openURL(csfdUrl);
                      }
                    }}
                  >
                    <Text className="text-sm font-medium text-amber-400 underline">
                      {csfdRating} %
                    </Text>
                  </Pressable>
                </Link>
              ) : (
                <Text className="text-sm font-medium text-amber-400">{csfdRating} %</Text>
              )}
            </View>
          ) : null}

          {iDivadloRating ? (
            <View className="flex-row items-start gap-2" role="group">
              <Star
                size={16}
                color="#94a3b8"
                style={{ marginTop: 2 }}
                {...({ 'aria-hidden': true } as object)}
              />
              <Text className="text-sm text-slate-400">i-divadlo:</Text>
              {iDivadloUrl ? (
                <Link
                  href={iDivadloUrl as never}
                  asChild
                  target="_blank"
                  rel="noopener noreferrer"
                  accessibilityLabel={`i-divadlo hodnocení ${iDivadloRating} procent, otevřít i-divadlo (nové okno)`}
                >
                  <Pressable
                    accessibilityRole="link"
                    className="flex-1"
                    onPress={(ev) => {
                      if (Platform.OS !== 'web') {
                        ev.preventDefault?.();
                        Linking.openURL(iDivadloUrl);
                      }
                    }}
                  >
                    <Text className="text-sm font-medium text-amber-400 underline">
                      {iDivadloRating} %
                    </Text>
                  </Pressable>
                </Link>
              ) : (
                <Text className="text-sm font-medium text-amber-400">{iDivadloRating} %</Text>
              )}
            </View>
          ) : null}
        </View>

        {description ? (
          <View className="mt-6">
            <Text
              accessibilityRole="header"
              aria-level={2}
              className="mb-2 text-sm font-medium text-slate-300"
            >
              Popis
            </Text>
            <Text className="text-sm leading-relaxed text-slate-200">
              {description}
            </Text>
          </View>
        ) : null}

        <View className="mt-8 flex-row flex-wrap gap-3">
          <Link
            href={url as never}
            asChild
            target="_blank"
            rel="noopener noreferrer"
            accessibilityLabel={`Podrobnosti o události${externalHost ? ` na ${externalHost}` : ''} (nové okno)`}
          >
            <Pressable
              accessibilityRole="link"
              accessibilityHint="Otevře zdrojovou stránku v novém okně"
              onPress={(ev) => {
                if (Platform.OS !== 'web') {
                  ev.preventDefault?.();
                  Linking.openURL(url);
                }
              }}
              className="flex-row items-center gap-2 rounded-lg border border-amber-500/70 bg-amber-500/15 px-5 py-3"
            >
              <ExternalLink
                size={14}
                color="#fde68a"
                {...({ 'aria-hidden': true } as object)}
              />
              <Text className="text-sm font-semibold text-amber-200">
                Podrobnosti
              </Text>
            </Pressable>
          </Link>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Přidat událost ${title} do kalendáře`}
            accessibilityHint={Platform.OS === 'web' ? 'Stáhne soubor .ics' : 'Otevře kalendář'}
            onPress={() => {
              const ics = buildIcsEvent({
                uid: (event.eventId as string) || (event.id as string),
                title,
                description,
                location: venue || undefined,
                url,
                startIso: event.start as string,
                endIso: (event.end as string) || undefined,
                time: (event.time as string) || undefined,
                durationMinutes: (event.durationMinutes as number) || undefined,
              });
              if (Platform.OS === 'web') {
                const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                const href = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = href;
                a.download = icsFilename(title);
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(href), 1000);
              } else {
                const dataUri = `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
                Linking.openURL(dataUri).catch(() => {
                  Linking.openURL(`data:text/calendar,${encodeURIComponent(ics)}`);
                });
              }
            }}
            className="flex-row items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/60 px-5 py-3"
          >
            <CalendarPlus
              size={14}
              color="#cbd5e1"
              {...({ 'aria-hidden': true } as object)}
            />
            <Text className="text-sm font-semibold text-slate-100">
              Do kalendáře
            </Text>
          </Pressable>
        </View>

        {relatedEvents.length > 0 ? (
          <View
            className="mt-10"
            role="region"
            aria-label="Další termíny této události"
            accessibilityLabel="Další termíny této události"
          >
            <Text
              accessibilityRole="header"
              aria-level={2}
              className="mb-3 text-sm font-medium text-slate-300"
            >
              Další termíny
            </Text>
            <View
              className="gap-2"
              accessibilityRole="list"
              aria-label="Další termíny"
              accessibilityLabel="Další termíny"
            >
              {relatedEvents.map((e: Record<string, unknown>) => (
                <View key={e.id as string} role="listitem">
                  <EventCard event={e as never} compact showDate replace />
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </PageScrollView>
    </SafeAreaView>
  );
}
