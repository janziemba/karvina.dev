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
import { useLocalSearchParams, router } from 'expo-router';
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
      />
    ),
    [],
  );

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#020617', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color="#f59e0b" />
      </SafeAreaView>
    );
  }

  if (!event) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#020617', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#94a3b8' }}>Událost nenalezena</Text>
        <Pressable
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
          style={{ marginTop: 16 }}
        >
          <Text style={{ color: '#f59e0b' }}>Zpět</Text>
        </Pressable>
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
      <PageScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerClassName="max-w-5xl w-full self-center px-4 pb-20 pt-4"
      >
        <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/')} className="mb-4 self-start">
          <Text className="text-sm text-amber-500">← Zpět na seznam</Text>
        </Pressable>

        <View className="flex-row flex-wrap gap-1.5">
          <Pressable onPress={() => router.replace(`/?kat=${cat}`)}>
            <View className={`flex-row items-center gap-1 rounded-full border px-2.5 py-0.5 ${categoryBadgeClasses(cat)}`}>
              {(() => { const Icon = categoryIcon(cat); return <Icon size={12} color="currentColor" />; })()}
              <Text className="text-xs font-medium" style={{ color: 'inherit' }}>
                {categoryLabel(cat)}
              </Text>
            </View>
          </Pressable>
          {aud !== 'dospeli' && (
            <Pressable onPress={() => router.replace(`/?pro=${aud}`)}>
              <View className={`flex-row items-center gap-1 rounded-full border px-2.5 py-0.5 ${audienceBadgeClasses(aud)}`}>
                {(() => { const Icon = audienceIcon(aud); return <Icon size={12} color="currentColor" />; })()}
                <Text className="text-xs font-medium" style={{ color: 'inherit' }}>
                  {audienceLabel(aud)}
                </Text>
              </View>
            </Pressable>
          )}
        </View>

        <Text className="mt-4 text-2xl font-bold tracking-tight text-white">
          {title}
        </Text>

        <Text className="mt-1 text-xs text-slate-500">Zdroj: {sourceLabel}</Text>

        <Pressable onPress={() => imageUrl && setImageOpen(true)} disabled={!imageUrl}>
          <View className={`mt-4 aspect-square self-center items-center justify-center overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950/40 ${Platform.OS === 'web' ? 'w-1/2' : 'w-full'}`}>
            {imageUrl ? (
              <Image
                source={{ uri: imageUrl }}
                className="h-full w-full"
                resizeMode="contain"
              />
            ) : (
              <ImageOff size={64} color="#334155" />
            )}
          </View>
        </Pressable>
        {imageUrl ? (
          <Modal visible={imageOpen} transparent animationType="fade">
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
              style={{
                position: 'absolute',
                top: 48,
                right: 16,
                width: 40,
                height: 40,
                borderRadius: 20,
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
            <View className="flex-row items-start gap-2">
              <MapPin size={16} color="#64748b" style={{ marginTop: 2 }} />
              <Text className="text-sm text-slate-500">Místo:</Text>
              <Pressable className="flex-1" onPress={() => Linking.openURL(venueMapsUrl(venue))}>
                <Text className="text-sm text-amber-400">{venue}</Text>
              </Pressable>
            </View>
          ) : null}

          <View className="flex-row items-start gap-2">
            <Calendar size={16} color="#64748b" style={{ marginTop: 2 }} />
            <Text className="text-sm text-slate-500">Datum:</Text>
            <Text className="flex-1 text-sm text-slate-200">{when}</Text>
          </View>

          {price ? (
            <View className="flex-row items-start gap-2">
              <Ticket size={16} color="#64748b" style={{ marginTop: 2 }} />
              <Text className="text-sm text-slate-500">Vstupné:</Text>
              <Text className="flex-1 text-sm font-medium text-emerald-400">{price}</Text>
            </View>
          ) : null}

          {isKino && movieFormat ? (
            <View className="flex-row items-start gap-2">
              <Film size={16} color="#64748b" style={{ marginTop: 2 }} />
              <Text className="text-sm text-slate-500">Formát:</Text>
              <Text className="flex-1 text-sm text-slate-200">{movieFormat}</Text>
            </View>
          ) : null}

          {isKino && movieLanguage ? (
            <View className="flex-row items-start gap-2">
              <Languages size={16} color="#64748b" style={{ marginTop: 2 }} />
              <Text className="text-sm text-slate-500">Znění:</Text>
              <Text className="flex-1 text-sm text-slate-200">{movieLanguage}</Text>
            </View>
          ) : null}

          {isKino && movieAccessibility ? (
            <View className="flex-row items-start gap-2">
              <ShieldCheck size={16} color="#64748b" style={{ marginTop: 2 }} />
              <Text className="text-sm text-slate-500">Přístupnost:</Text>
              <Text className="flex-1 text-sm text-slate-200">{movieAccessibility}</Text>
            </View>
          ) : null}

          {csfdRating ? (
            <View className="flex-row items-start gap-2">
              <Star size={16} color="#64748b" style={{ marginTop: 2 }} />
              <Text className="text-sm text-slate-500">ČSFD:</Text>
              <Pressable className="flex-1" onPress={() => csfdUrl && Linking.openURL(csfdUrl)} disabled={!csfdUrl}>
                <Text className="text-sm font-medium text-amber-400">
                  {csfdRating} %
                </Text>
              </Pressable>
            </View>
          ) : null}

          {iDivadloRating ? (
            <View className="flex-row items-start gap-2">
              <Star size={16} color="#64748b" style={{ marginTop: 2 }} />
              <Text className="text-sm text-slate-500">i-divadlo:</Text>
              <Pressable className="flex-1" onPress={() => iDivadloUrl && Linking.openURL(iDivadloUrl)} disabled={!iDivadloUrl}>
                <Text className="text-sm font-medium text-amber-400">
                  {iDivadloRating} %
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {description ? (
          <View className="mt-6">
            <Text className="mb-2 text-sm font-medium text-slate-400">Popis</Text>
            <Text className="text-sm leading-relaxed text-slate-300">
              {description}
            </Text>
          </View>
        ) : null}

        <View className="mt-8 flex-row flex-wrap gap-3">
          <Pressable
            onPress={() => Linking.openURL(url)}
            className="flex-row items-center gap-2 rounded-lg border border-amber-500/70 bg-amber-500/15 px-5 py-3"
          >
            <ExternalLink size={14} color="#fde68a" />
            <Text className="text-sm font-semibold text-amber-200">
              Podrobnosti
            </Text>
          </Pressable>
          <Pressable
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
                  // Fallback: try without charset
                  Linking.openURL(`data:text/calendar,${encodeURIComponent(ics)}`);
                });
              }
            }}
            className="flex-row items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/60 px-5 py-3"
          >
            <CalendarPlus size={14} color="#cbd5e1" />
            <Text className="text-sm font-semibold text-slate-200">
              Do kalendáře
            </Text>
          </Pressable>
        </View>

        {relatedEvents.length > 0 ? (
          <View className="mt-10">
            <Text className="mb-3 text-sm font-medium text-slate-400">Další termíny</Text>
            <View className="gap-2">
              {relatedEvents.map((e: Record<string, unknown>) => (
                <EventCard key={e.id as string} event={e as never} compact showDate replace />
              ))}
            </View>
          </View>
        ) : null}
      </PageScrollView>
    </SafeAreaView>
  );
}
