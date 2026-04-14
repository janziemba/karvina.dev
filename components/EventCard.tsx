import { Platform, Pressable, Text, View, Image } from 'react-native';
import { router } from 'expo-router';
import type { EventCategory, TargetAudience } from '@/lib/types';
import { categoryLabel, categoryBadgeClasses, categoryIcon } from '@/lib/eventCategory';
import { audienceLabel, audienceBadgeClasses, audienceIcon } from '@/lib/targetAudience';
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
};

export default function EventCard({ event }: Props) {
  const cat = event.category as EventCategory;
  const aud = (event.targetAudience || 'dospeli') as TargetAudience;
  const badgeCls = categoryBadgeClasses(cat);
  const audBadgeCls = audienceBadgeClasses(aud);
  const vClean = event.venue ? stripVenueNoise(event.venue) : '';
  const when = event.isLongRunning
    ? formatWhenLine(event.start, event.time || undefined, event.end || undefined, true)
    : event.time || undefined;

  return (
    <Pressable
      onPress={() => router.push(`/udalost/${event.slug}` as never)}
      className="flex-1 border border-slate-800 bg-slate-900/60 overflow-hidden"
    >
      {event.imageUrl ? (
        <View className="aspect-square overflow-hidden bg-slate-950/40">
          <Image
            source={{ uri: event.imageUrl }}
            className="h-full w-full"
            resizeMode="contain"
          />
        </View>
      ) : null}

      <View className="px-5 pb-5">
        <View className="flex-row flex-wrap gap-1.5 mt-5">
          <View className={`flex-row items-center gap-1 border px-2.5 py-0.5 ${badgeCls}`}>
            {(() => { const Icon = categoryIcon(cat); return <Icon size={12} color="currentColor" />; })()}
            <Text className="text-xs font-medium" style={{ color: 'inherit' }}>
              {categoryLabel(cat)}
            </Text>
          </View>
          {aud !== 'dospeli' && (
            <View className={`flex-row items-center gap-1 border px-2.5 py-0.5 ${audBadgeCls}`}>
              {(() => { const Icon = audienceIcon(aud); return <Icon size={12} color="currentColor" />; })()}
              <Text className="text-xs font-medium" style={{ color: 'inherit' }}>
                {audienceLabel(aud)}
              </Text>
            </View>
          )}
        </View>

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
          <Text className="mt-2 text-sm font-medium text-amber-400">
            Hodnocení na ČSFD.cz: {event.csfdRating} %
          </Text>
        ) : null}

        {event.iDivadloRating ? (
          <Text className="mt-2 text-sm font-medium text-amber-400">
            Hodnocení na i-divadlo.cz: {event.iDivadloRating} %
          </Text>
        ) : null}

        {when ? <Text className="mt-3 text-sm text-slate-300">{when}</Text> : null}

        {event.price ? (
          <Text className="mt-1 text-sm text-emerald-400">
            {event.price}
          </Text>
        ) : null}
      </View>

    </Pressable>
  );
}
