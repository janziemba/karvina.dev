import { Platform, Pressable, Text, View, Image } from 'react-native';
import { ImageOff } from 'lucide-react-native';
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
  compact?: boolean;
  showDate?: boolean;
  replace?: boolean;
};

export default function EventCard({ event, compact, showDate, replace }: Props) {
  const navigate = () => {
    const href = `/udalost/${event.slug}` as never;
    if (replace) router.replace(href); else router.push(href);
  };
  const cat = event.category as EventCategory;
  const aud = (event.targetAudience || 'dospeli') as TargetAudience;
  const badgeCls = categoryBadgeClasses(cat);
  const audBadgeCls = audienceBadgeClasses(aud);
  const vClean = event.venue ? stripVenueNoise(event.venue) : '';
  const when = (event.isLongRunning || showDate)
    ? formatWhenLine(event.start, event.time || undefined, event.end || undefined, true)
    : event.time || undefined;

  if (compact) {
    return (
      <Pressable
        onPress={navigate}
        className="flex-1 flex-row border border-slate-800 bg-slate-900/60 overflow-hidden"
      >
        <View className="w-24 overflow-hidden bg-slate-950/40 items-center justify-center">
          {event.imageUrl ? (
            <Image
              source={{ uri: event.imageUrl }}
              className="h-full w-full"
              resizeMode="cover"
            />
          ) : (
            <ImageOff size={24} color="#334155" />
          )}
        </View>

        <View className="flex-1 px-3 py-3 justify-center">
          <View className="flex-row flex-wrap gap-1">
            <View className={`flex-row items-center gap-1 border px-1.5 py-0.5 ${badgeCls}`}>
              {(() => { const Icon = categoryIcon(cat); return <Icon size={10} color="currentColor" />; })()}
              <Text className="text-[10px] font-medium" style={{ color: 'inherit' }}>
                {categoryLabel(cat)}
              </Text>
            </View>
          </View>

          <Text className="mt-1.5 text-sm font-semibold leading-tight text-white" numberOfLines={2}>
            {event.title}
          </Text>

          {when ? <Text className="mt-1 text-xs text-slate-400">{when}</Text> : null}
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={navigate}
      className="flex-1 border border-slate-800 bg-slate-900/60 overflow-hidden"
    >
      <View className="aspect-square overflow-hidden bg-slate-950/40 items-center justify-center">
        {event.imageUrl ? (
          <Image
            source={{ uri: event.imageUrl }}
            className="h-full w-full"
            resizeMode="contain"
          />
        ) : (
          <ImageOff size={48} color="#334155" />
        )}
      </View>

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

        {when ? <Text className="mt-3 text-sm text-slate-300">{when}</Text> : null}
      </View>

    </Pressable>
  );
}
