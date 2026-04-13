import { useCallback, useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, Text, View, Image } from 'react-native';
import { router } from 'expo-router';
import { GestureViewer } from 'react-native-gesture-image-viewer';
import type { EventCategory, TargetAudience } from '@/lib/types';
import { categoryLabel, categoryBadgeClasses } from '@/lib/eventCategory';
import { audienceLabel, audienceBadgeClasses } from '@/lib/targetAudience';
import { formatWhenLine, stripVenueNoise } from '@/lib/formatting';

type EventRow = {
  id: string;
  eventId: string;
  slug: string;
  title: string;
  description?: string;
  imageUrl?: string;
  time?: string;
  venue?: string;
  start: string;
  end?: string;
  url: string;
  source: string;
  sourceLabel: string;
  category: string;
  targetAudience: string;
  csfdRating?: number;
  csfdUrl?: string;
  iDivadloRating?: number;
  iDivadloUrl?: string;
  price?: string;
  isLongRunning: boolean;
};

type Props = {
  event: EventRow;
  onFilterCategory?: (c: EventCategory) => void;
  onFilterAudience?: (a: TargetAudience) => void;
};

export default function EventCard({ event, onFilterCategory, onFilterAudience }: Props) {
  const [imageOpen, setImageOpen] = useState(false);

  const cat = event.category as EventCategory;
  const aud = (event.targetAudience || 'dospeli') as TargetAudience;
  const badgeCls = categoryBadgeClasses(cat);
  const audBadgeCls = audienceBadgeClasses(aud);
  const vClean = event.venue ? stripVenueNoise(event.venue) : '';
  const when = event.isLongRunning
    ? formatWhenLine(event.start, event.time || undefined, event.end || undefined, true)
    : event.time || undefined;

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

  return (
    <View className="flex-1 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
      <View className="flex-row flex-wrap items-start justify-between gap-2">
        <View className="flex-row flex-wrap gap-1.5">
          <Pressable
            onPress={() => onFilterCategory?.(cat)}
            accessibilityLabel="Filtrovat tuto kategorii"
            accessibilityRole="button"
            {...(Platform.OS === 'web' ? { title: 'Filtrovat tuto kategorii' } as never : {})}
          >
            <Text
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeCls}`}
            >
              {categoryLabel(cat)}
            </Text>
          </Pressable>
          {aud !== 'dospeli' && (
            <Pressable
              onPress={() => onFilterAudience?.(aud)}
              accessibilityLabel="Filtrovat tuto cílovou skupinu"
              accessibilityRole="button"
              {...(Platform.OS === 'web' ? { title: 'Filtrovat tuto cílovou skupinu' } as never : {})}
            >
              <Text
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${audBadgeCls}`}
              >
                {audienceLabel(aud)}
              </Text>
            </Pressable>
          )}
        </View>
        <Text className="text-xs text-slate-500">{event.sourceLabel}</Text>
      </View>

      {event.imageUrl ? (
        <>
          <Pressable onPress={() => setImageOpen(true)}>
            <View className={`mt-3 aspect-square self-center overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950/40 ${Platform.OS === 'web' ? 'w-1/2' : 'w-full'}`}>
              <Image
                source={{ uri: event.imageUrl }}
                className="h-full w-full"
                resizeMode="contain"
              />
            </View>
          </Pressable>
          <Modal visible={imageOpen} transparent animationType="fade">
            <GestureViewer
              data={[event.imageUrl]}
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

      <Text className="mt-3 text-lg font-semibold leading-snug text-white">
        {event.title}
      </Text>

      {vClean ? (
        <Text className="mt-2 text-sm text-slate-400">{vClean}</Text>
      ) : null}

      {event.description ? (
        <Text className="mt-2 text-sm text-slate-400" numberOfLines={3}>
          {event.description}
        </Text>
      ) : null}

      {event.csfdRating ? (
        <Pressable
          onPress={() => event.csfdUrl && Linking.openURL(event.csfdUrl)}
          disabled={!event.csfdUrl}
        >
          <Text className="mt-2 text-sm font-medium text-amber-400">
            Hodnocení na ČSFD.cz: {event.csfdRating} %
          </Text>
        </Pressable>
      ) : null}

      {event.iDivadloRating ? (
        <Pressable
          onPress={() => event.iDivadloUrl && Linking.openURL(event.iDivadloUrl)}
          disabled={!event.iDivadloUrl}
        >
          <Text className="mt-2 text-sm font-medium text-amber-400">
            Hodnocení na i-divadlo.cz: {event.iDivadloRating} %
          </Text>
        </Pressable>
      ) : null}

      {when ? <Text className="mt-3 text-sm text-slate-300">{when}</Text> : null}

      {event.price ? (
        <Text className="mt-1 text-sm text-emerald-400">
          {event.price}
        </Text>
      ) : null}

      <View className="mt-4 flex-row flex-wrap gap-2">
        <Pressable
          onPress={() => router.push(`/udalost/${event.slug}` as never)}
          className="rounded-lg border border-amber-500/70 bg-amber-500/15 px-4 py-2.5"
        >
          <Text className="text-sm font-semibold text-amber-200">
            Detail
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
