import { Pressable, Text, View, Image } from 'react-native';
import { ImageOff } from 'lucide-react-native';
import { Link } from 'expo-router';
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
  const cat = event.category as EventCategory;
  const aud = (event.targetAudience || 'dospeli') as TargetAudience;
  const badgeCls = categoryBadgeClasses(cat);
  const audBadgeCls = audienceBadgeClasses(aud);
  const vClean = event.venue ? stripVenueNoise(event.venue) : '';
  const when = (event.isLongRunning || showDate)
    ? formatWhenLine(event.start, event.time || undefined, event.end || undefined, true)
    : event.time || undefined;

  const href = `/udalost/${event.slug}` as never;
  const labelParts: string[] = [event.title, categoryLabel(cat)];
  if (aud !== 'dospeli') labelParts.push(audienceLabel(aud));
  if (when) labelParts.push(when);
  if (vClean) labelParts.push(vClean);
  const a11yLabel = labelParts.join(', ');

  if (compact) {
    return (
      <Link href={href} asChild replace={replace} accessibilityLabel={a11yLabel}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={a11yLabel}
          className="flex-1 flex-row border border-slate-800 bg-slate-900/60 overflow-hidden"
        >
          <View
            className="w-24 overflow-hidden bg-slate-950/40 items-center justify-center"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {event.imageUrl ? (
              <Image
                source={{ uri: event.imageUrl }}
                className="h-full w-full"
                resizeMode="cover"
                accessibilityIgnoresInvertColors
                alt=""
              />
            ) : (
              <ImageOff size={24} color="#334155" />
            )}
          </View>

          <View className="flex-1 px-3 py-3 justify-center">
            <View
              className="flex-row flex-wrap gap-1"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <View className={`flex-row items-center gap-1 border px-1.5 py-0.5 ${badgeCls}`}>
                {(() => { const Icon = categoryIcon(cat); return <Icon size={10} color="currentColor" />; })()}
                <Text className="text-[10px] font-medium" style={{ color: 'inherit' }}>
                  {categoryLabel(cat)}
                </Text>
              </View>
            </View>

            <Text
              className="mt-1.5 text-sm font-semibold leading-tight text-white"
              numberOfLines={2}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {event.title}
            </Text>

            {when ? (
              <Text
                className="mt-1 text-xs text-slate-300"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {when}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Link>
    );
  }

  return (
    <Link href={href} asChild replace={replace} accessibilityLabel={a11yLabel}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={a11yLabel}
        className="flex-1 border border-slate-800 bg-slate-900/60 overflow-hidden"
      >
        <View
          className="aspect-square overflow-hidden bg-slate-950/40 items-center justify-center"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {event.imageUrl ? (
            <Image
              source={{ uri: event.imageUrl }}
              className="h-full w-full"
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              alt=""
            />
          ) : (
            <ImageOff size={48} color="#334155" />
          )}
        </View>

        <View
          className="px-5 pb-5"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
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
            <Text className="mt-2 text-sm text-slate-300">{vClean}</Text>
          ) : null}

          {event.description ? (
            <Text className="mt-2 text-sm text-slate-300" numberOfLines={3}>
              {event.description}
            </Text>
          ) : null}

          {when ? <Text className="mt-3 text-sm text-slate-200">{when}</Text> : null}
        </View>

      </Pressable>
    </Link>
  );
}
