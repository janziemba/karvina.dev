import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageScrollView, type PageScrollRef } from '@/components/PageScrollView';
import { useLocalSearchParams, router, Link } from 'expo-router';
import Head from 'expo-router/head';
import { GestureViewer } from 'react-native-gesture-image-viewer';
import { useEvent, useRelatedEvents } from '@/lib/events';
import { categoryLabel, categoryIcon } from '@/lib/eventCategory';
import { audienceLabel, audienceIcon } from '@/lib/targetAudience';
import { formatWhenLine, stripVenueNoise } from '@/lib/formatting';
import { venueMapsUrl } from '@/lib/venueAddress';
import {
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ExternalLink,
  Film,
  Languages,
  MapPin,
  ShieldCheck,
  Star,
  Ticket,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { buildIcsEvent, icsFilename } from '@/lib/ics';
import { BLUE, CANVAS, INK_3, SURFACE } from '@/lib/theme';
import Badge from '@/components/Badge';
import EventCard from '@/components/EventCard';
import Poster from '@/components/Poster';
import TileGrid from '@/components/TileGrid';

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

/**
 * `<Head>` (title/meta tags) only matters on the web. On iOS/Android `expo-router/head` throws unless a
 * hosted `origin` is configured for Handoff in the native build, which made every detail screen crash.
 */
function WebHead({ children }: { children: ReactNode }) {
  return Platform.OS === 'web' ? <Head>{children}</Head> : null;
}

const HIDDEN = { 'aria-hidden': true } as object;

/** Opens external links in the system browser on native and in a new tab on the web. */
function openExternal(href: string) {
  if (Platform.OS === 'web') {
    window.open(href, '_blank', 'noopener,noreferrer');
  } else {
    Linking.openURL(href);
  }
}

type InfoRowProps = {
  icon: LucideIcon;
  label: string;
  value: string;
  /** Extra classes for the value, e.g. the green admission price. */
  valueClassName?: string;
  /** Makes the whole row a link to an external page (maps, ČSFD, i-divadlo). */
  href?: string;
  linkLabel?: string;
};

/** One labelled fact in the info card: icon, small label, value. */
function InfoRow({ icon: Icon, label, value, valueClassName = '', href, linkLabel }: InfoRowProps) {
  const content = (
    <>
      <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted" {...HIDDEN}>
        <Icon size={18} color={INK_3} />
      </View>
      <View className="flex-1">
        <Text className="font-sans text-[13px] leading-4 text-ink-3">{label}</Text>
        <Text
          className={`mt-0.5 font-sans-medium text-base ${href ? 'text-blue-600 underline' : 'text-ink'} ${valueClassName}`}
        >
          {value}
        </Text>
      </View>
      {href ? <ExternalLink size={16} color={BLUE} {...HIDDEN} /> : null}
    </>
  );
  const rowClass = 'min-h-16 flex-row items-center gap-3 px-4 py-3';

  if (!href) {
    return (
      <View className={rowClass} role="group">
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={linkLabel}
      className={`${rowClass} hover:bg-blue-50 active:bg-blue-50`}
      onPress={() => openExternal(href)}
    >
      {content}
    </Pressable>
  );
}

export default function EventDetailScreen() {
  const params = useLocalSearchParams<{ slug: string | string[] }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  const { data: event, isLoading, error, refetch } = useEvent(slug);
  const { data: relatedEvents = [] } = useRelatedEvents(event);
  const [imageOpen, setImageOpen] = useState(false);
  const scrollRef = useRef<PageScrollRef>(null);
  // Matches the `md:` breakpoint at which the poster moves beside the info card.
  const wide = useWindowDimensions().width >= 768;

  useEffect(() => {
    if (Platform.OS === 'web') {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    } else {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [slug]);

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
      <SafeAreaView style={{ flex: 1, backgroundColor: CANVAS, alignItems: 'center', justifyContent: 'center' }}>
        <View
          role="status"
          accessibilityLiveRegion="polite"
          aria-live="polite"
          style={{ alignItems: 'center' }}
        >
          <ActivityIndicator size="large" color={BLUE} accessibilityLabel="Načítám" />
          <Text className="mt-3 font-sans text-base text-ink-2">Načítám událost…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error && !event) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: CANVAS, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        <View accessibilityRole="alert" accessibilityLiveRegion="assertive" aria-live="assertive">
          <Text className="max-w-md text-center font-sans-medium text-base text-red-600">
            Událost se nepodařilo načíst. Zkontrolujte připojení k internetu a zkuste to znovu.
          </Text>
        </View>
        <Pressable
          onPress={() => refetch()}
          accessibilityRole="button"
          accessibilityLabel="Zkusit načíst událost znovu"
          className="mt-4 min-h-11 justify-center rounded-xl border border-line-strong bg-surface px-5 active:bg-muted"
        >
          <Text className="font-sans-semibold text-base text-blue-600">Zkusit znovu</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!event) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: CANVAS, alignItems: 'center', justifyContent: 'center' }}>
        <WebHead>
          <title>Událost nenalezena – Kam v Karviné</title>
          <meta name="robots" content="noindex" />
        </WebHead>
        <View accessibilityRole="alert" accessibilityLiveRegion="assertive" aria-live="assertive">
          <Text className="font-sans-semibold text-lg text-ink">Událost nenalezena</Text>
        </View>
        <Link href="/" accessibilityLabel="Zpět na seznam událostí" asChild>
          <Pressable
            accessibilityRole="link"
            className="mt-3 min-h-11 flex-row items-center gap-1 px-3"
          >
            <ChevronLeft size={20} color={BLUE} {...HIDDEN} />
            <Text className="font-sans-semibold text-base text-blue-600">Zpět na seznam</Text>
          </Pressable>
        </Link>
      </SafeAreaView>
    );
  }

  const {
    category: cat,
    targetAudience: aud,
    title,
    description,
    imageUrl,
    price,
    sourceLabel,
    url,
    csfdRating,
    csfdUrl,
    iDivadloRating,
    iDivadloUrl,
    movieFormat,
    movieLanguage,
    movieAccessibility,
  } = event;
  const venue = event.venue ? stripVenueNoise(event.venue) : '';
  const when = formatWhenLine(event.start, event.time, event.end, event.isLongRunning, true);
  const isKino = cat === 'kino';

  const metaDescription = truncate(
    description ? description : `${title}${venue ? ` – ${venue}` : ''}${when ? `, ${when}` : ''}. Zdroj: ${sourceLabel}.`,
    160,
  );
  const pageTitle = `${title} – Kam v Karviné`;
  const externalHost = externalDomain(url);

  const rows: ReactNode[] = [];
  if (venue) {
    rows.push(
      <InfoRow
        key="venue"
        icon={MapPin}
        label="Místo"
        value={venue}
        href={venueMapsUrl(venue)}
        linkLabel={`Otevřít ${venue} v Mapách (nové okno)`}
      />,
    );
  }
  rows.push(<InfoRow key="when" icon={Calendar} label="Datum" value={when} />);
  if (price) rows.push(<InfoRow key="price" icon={Ticket} label="Vstupné" value={price} valueClassName="text-green-700" />);
  if (isKino && movieFormat) rows.push(<InfoRow key="format" icon={Film} label="Formát" value={movieFormat} />);
  if (isKino && movieLanguage) rows.push(<InfoRow key="language" icon={Languages} label="Znění" value={movieLanguage} />);
  if (isKino && movieAccessibility) {
    rows.push(<InfoRow key="access" icon={ShieldCheck} label="Přístupnost" value={movieAccessibility} />);
  }
  if (csfdRating) {
    rows.push(
      <InfoRow
        key="csfd"
        icon={Star}
        label="ČSFD"
        value={`${csfdRating} %`}
        href={csfdUrl}
        linkLabel={`ČSFD hodnocení ${csfdRating} procent, otevřít ČSFD (nové okno)`}
      />,
    );
  }
  if (iDivadloRating) {
    rows.push(
      <InfoRow
        key="idivadlo"
        icon={Star}
        label="i-divadlo"
        value={`${iDivadloRating} %`}
        href={iDivadloUrl}
        linkLabel={`i-divadlo hodnocení ${iDivadloRating} procent, otevřít i-divadlo (nové okno)`}
      />,
    );
  }

  const CategoryIcon = categoryIcon(cat);
  const AudienceIcon = audienceIcon(aud);

  return (
    <SafeAreaView
      style={Platform.OS === 'web'
        ? { minHeight: '100dvh' as never, backgroundColor: CANVAS, overflow: 'visible' as never }
        : { flex: 1, backgroundColor: SURFACE }}
      edges={['top']}
    >
      <WebHead>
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
      </WebHead>
      <PageScrollView
        ref={scrollRef}
        style={{ flex: 1, backgroundColor: CANVAS }}
        contentContainerClassName="w-full pb-20"
        role="main"
        nativeID="obsah"
      >
        <View className="w-full border-b border-line bg-surface">
          <View className="w-full max-w-5xl self-center px-2 py-1.5">
            <Link href="/" asChild accessibilityLabel="Zpět na seznam událostí">
              <Pressable
                accessibilityRole="link"
                onPress={(ev) => {
                  // Go back to the list as it was (same scroll, same loaded days) when we came from it.
                  if (router.canGoBack()) {
                    ev.preventDefault?.();
                    router.back();
                  }
                }}
                className="min-h-11 flex-row items-center gap-1 self-start rounded-full px-2 pr-3 hover:bg-blue-50 active:bg-blue-50"
              >
                <ChevronLeft size={20} color={BLUE} {...HIDDEN} />
                <Text className="font-sans-semibold text-base text-blue-600">Zpět na seznam</Text>
              </Pressable>
            </Link>
          </View>
        </View>

        <View className="w-full max-w-5xl self-center px-4 pt-5">
          <View className="flex-row flex-wrap gap-x-1.5">
            <Link
              href={`/?kategorie=${cat}` as never}
              asChild
              replace
              accessibilityLabel={`Filtrovat akce v kategorii ${categoryLabel(cat)}`}
            >
              <Pressable accessibilityRole="link" className="min-h-11 justify-center">
                <Badge icon={CategoryIcon} label={categoryLabel(cat)} />
              </Pressable>
            </Link>
            {aud !== 'dospeli' && (
              <Link
                href={`/?cilovka=${aud}` as never}
                asChild
                replace
                accessibilityLabel={`Filtrovat akce pro cílovou skupinu ${audienceLabel(aud)}`}
              >
                <Pressable accessibilityRole="link" className="min-h-11 justify-center">
                  <Badge icon={AudienceIcon} label={audienceLabel(aud)} tone="green" />
                </Pressable>
              </Link>
            )}
          </View>

          <Text
            accessibilityRole="header"
            aria-level={1}
            className="mt-1 font-sans-bold text-[28px] leading-8.5 tracking-tight text-ink"
          >
            {title}
          </Text>

          <Text className="mt-1.5 font-sans text-sm text-ink-3">Zdroj: {sourceLabel}</Text>

          <View className="mt-6 gap-5 md:flex-row md:items-start">
            {imageUrl ? (
              <Pressable
                onPress={() => setImageOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`Zvětšit plakát události: ${title}`}
                accessibilityHint="Otevře celoobrazovkový prohlížeč obrázku"
                className="w-full md:w-2/5"
              >
                <Poster
                  uri={imageUrl}
                  fallbackIcon={CategoryIcon}
                  fallbackIconSize={48}
                  alt={`Plakát události: ${title}`}
                  // A portrait poster may stand taller beside the info card than above it on a phone.
                  minAspect={wide ? 3 / 4 : 1}
                  maxAspect={16 / 9}
                  className="w-full rounded-2xl border border-line"
                />
              </Pressable>
            ) : null}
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
                  <X size={22} color="#ffffff" />
                </Pressable>
              </Modal>
            ) : null}

            <View className="gap-5 md:flex-1">
              <View className="overflow-hidden rounded-2xl border border-line bg-surface">
                {rows.map((row, i) => (
                  <View key={i} className={i > 0 ? 'border-t border-line' : ''}>
                    {row}
                  </View>
                ))}
              </View>

              <View className="gap-3 sm:flex-row sm:flex-wrap">
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`Otevřít stránku pořadatele${externalHost ? ` ${externalHost}` : ''} (nové okno)`}
                  accessibilityHint="Otevře zdrojovou stránku v novém okně"
                  onPress={() => openExternal(url)}
                  className="min-h-12 flex-row items-center justify-center gap-2 rounded-xl border border-blue-600 bg-linear-to-b from-blue-500 to-blue-600 px-5 active:opacity-90"
                >
                  <ExternalLink size={18} color="#ffffff" {...HIDDEN} />
                  <Text className="font-sans-semibold text-base text-white">
                    Na stránky pořadatele
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Přidat událost ${title} do kalendáře`}
                  accessibilityHint={Platform.OS === 'web' ? 'Stáhne soubor .ics' : 'Otevře kalendář'}
                  onPress={() => {
                    const ics = buildIcsEvent({
                      uid: event.eventId,
                      title,
                      description,
                      location: venue || undefined,
                      url,
                      startIso: event.start,
                      endIso: event.end,
                      time: event.time,
                      durationMinutes: event.durationMinutes,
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
                  className="min-h-12 flex-row items-center justify-center gap-2 rounded-xl border border-green-700 bg-linear-to-b from-green-600 to-green-700 px-5 active:opacity-90"
                >
                  <CalendarPlus size={18} color="#ffffff" {...HIDDEN} />
                  <Text className="font-sans-semibold text-base text-white">
                    Do kalendáře
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>

          {description ? (
            <View className="mt-8 max-w-2xl">
              <Text
                accessibilityRole="header"
                aria-level={2}
                className="mb-2 font-sans-bold text-lg text-ink"
              >
                Popis
              </Text>
              <Text className="font-sans text-base leading-relaxed text-ink-2">
                {description}
              </Text>
            </View>
          ) : null}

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
                className="mb-3 font-sans-bold text-xl text-ink"
              >
                Další termíny
              </Text>
              <TileGrid label="Další termíny">
                {relatedEvents.map((e) => (
                  <EventCard key={e.id} event={e} showDate replace />
                ))}
              </TileGrid>
            </View>
          ) : null}
        </View>
      </PageScrollView>
    </SafeAreaView>
  );
}
