import { useCallback, useState } from 'react';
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
import { useLocalSearchParams, router } from 'expo-router';
import { GestureViewer } from 'react-native-gesture-image-viewer';
import db from '@/lib/db';
import type { EventCategory, TargetAudience } from '@/lib/types';
import { categoryLabel, categoryBadgeClasses } from '@/lib/eventCategory';
import { audienceLabel, audienceBadgeClasses } from '@/lib/targetAudience';
import { formatWhenLine, stripVenueNoise } from '@/lib/formatting';

export default function EventDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { isLoading, data } = db.useQuery({ events: {} });
  const [imageOpen, setImageOpen] = useState(false);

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
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}>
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
  );
  const price = event.price as string | undefined;
  const sourceLabel = event.sourceLabel as string;
  const url = event.url as string;
  const csfdRating = event.csfdRating as number | undefined;
  const csfdUrl = event.csfdUrl as string | undefined;
  const iDivadloRating = event.iDivadloRating as number | undefined;
  const iDivadloUrl = event.iDivadloUrl as string | undefined;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#020617' }} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerClassName="max-w-5xl w-full self-center px-4 pb-20 pt-4"
      >
        <Pressable onPress={() => router.back()} className="mb-4 self-start">
          <Text className="text-sm text-amber-500">← Zpět na seznam</Text>
        </Pressable>

        <View className="flex-row flex-wrap gap-1.5">
          <Text
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${categoryBadgeClasses(cat)}`}
          >
            {categoryLabel(cat)}
          </Text>
          {aud !== 'dospeli' && (
            <Text
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${audienceBadgeClasses(aud)}`}
            >
              {audienceLabel(aud)}
            </Text>
          )}
        </View>

        <Text className="mt-4 text-2xl font-bold tracking-tight text-white">
          {title}
        </Text>

        <Text className="mt-1 text-xs text-slate-500">{sourceLabel}</Text>

        {imageUrl ? (
          <>
            <Pressable onPress={() => setImageOpen(true)}>
              <View className={`mt-4 aspect-square self-center overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950/40 ${Platform.OS === 'web' ? 'w-1/2' : 'w-full'}`}>
                <Image
                  source={{ uri: imageUrl }}
                  className="h-full w-full"
                  resizeMode="contain"
                />
              </View>
            </Pressable>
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
          </>
        ) : null}

        <View className="mt-6 gap-3">
          {venue ? (
            <View className="flex-row gap-2">
              <Text className="text-sm text-slate-500">Místo:</Text>
              <Text className="flex-1 text-sm text-slate-200">{venue}</Text>
            </View>
          ) : null}

          <View className="flex-row gap-2">
            <Text className="text-sm text-slate-500">Kdy:</Text>
            <Text className="flex-1 text-sm text-slate-200">{when}</Text>
          </View>

          {price ? (
            <View className="flex-row gap-2">
              <Text className="text-sm text-slate-500">Vstupné:</Text>
              <Text className="flex-1 text-sm text-emerald-400">{price}</Text>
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

        {csfdRating ? (
          <Pressable
            onPress={() => csfdUrl && Linking.openURL(csfdUrl)}
            disabled={!csfdUrl}
            className="mt-4"
          >
            <Text className="text-sm font-medium text-amber-400">
              Hodnocení na ČSFD.cz: {csfdRating} %
            </Text>
          </Pressable>
        ) : null}

        {iDivadloRating ? (
          <Pressable
            onPress={() => iDivadloUrl && Linking.openURL(iDivadloUrl)}
            disabled={!iDivadloUrl}
            className="mt-2"
          >
            <Text className="text-sm font-medium text-amber-400">
              Hodnocení na i-divadlo.cz: {iDivadloRating} %
            </Text>
          </Pressable>
        ) : null}

        <View className="mt-8 flex-row flex-wrap gap-3">
          <Pressable
            onPress={() => Linking.openURL(url)}
            className="rounded-lg border border-amber-500/70 bg-amber-500/15 px-5 py-3"
          >
            <Text className="text-sm font-semibold text-amber-200">
              Podrobnosti u pořadatele
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
