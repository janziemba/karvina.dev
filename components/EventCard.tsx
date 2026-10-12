import { Image, Pressable, Text, View } from 'react-native';
import { ImageOff } from 'lucide-react-native';
import { Link } from 'expo-router';
import type { EventRow } from '@/lib/types';
import { categoryLabel, categoryBadgeClasses, categoryIcon } from '@/lib/eventCategory';
import { audienceLabel, audienceBadgeClasses, audienceIcon } from '@/lib/targetAudience';
import { formatWhenLine, stripVenueNoise, visibleTime } from '@/lib/formatting';

type Props = {
  event: EventRow;
  showDate?: boolean;
  replace?: boolean;
};

const HIDDEN_FROM_READERS = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** One event as a horizontal tile: poster well, then when and where, title, badges. */
export default function EventCard({ event, showDate, replace }: Props) {
  const cat = event.category;
  const aud = event.targetAudience;
  const CategoryIcon = categoryIcon(cat);
  const AudienceIcon = audienceIcon(aud);
  const vClean = event.venue ? stripVenueNoise(event.venue) : '';
  const when =
    event.isLongRunning || showDate
      ? formatWhenLine(event.start, event.time || undefined, event.end || undefined, true)
      : visibleTime(event.time || undefined);

  const href = `/udalost/${event.slug}` as never;
  const labelParts: string[] = [event.title, categoryLabel(cat)];
  if (aud !== 'dospeli') labelParts.push(audienceLabel(aud));
  if (when) labelParts.push(when);
  if (vClean) labelParts.push(vClean);
  const a11yLabel = labelParts.join(', ');

  return (
    <Link href={href} asChild replace={replace} accessibilityLabel={a11yLabel}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={a11yLabel}
        className="min-h-30 flex-1 flex-row overflow-hidden border border-slate-800 bg-slate-900/60"
      >
        <View className="relative w-28 bg-slate-950/40 items-center justify-center" {...HIDDEN_FROM_READERS}>
          {event.imageUrl ? (
            <Image
              source={{ uri: event.imageUrl }}
              style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              alt=""
            />
          ) : (
            <ImageOff size={28} color="#475569" />
          )}
        </View>

        <View className="flex-1 justify-center px-4 py-3" {...HIDDEN_FROM_READERS}>
          {when || vClean ? (
            <Text className="text-sm text-slate-300" numberOfLines={2}>
              {when ? <Text className="font-semibold text-slate-100">{when}</Text> : null}
              {when && vClean ? ' · ' : ''}
              {vClean}
            </Text>
          ) : null}

          <Text className="mt-1 text-lg font-semibold leading-snug text-white" numberOfLines={3}>
            {event.title}
          </Text>

          <View className="mt-2 flex-row flex-wrap gap-1.5">
            <View className={`flex-row items-center gap-1 border px-2 py-0.5 ${categoryBadgeClasses(cat)}`}>
              <CategoryIcon size={12} color="currentColor" />
              <Text className="text-xs font-medium" style={{ color: 'inherit' }}>
                {categoryLabel(cat)}
              </Text>
            </View>
            {aud !== 'dospeli' && (
              <View className={`flex-row items-center gap-1 border px-2 py-0.5 ${audienceBadgeClasses(aud)}`}>
                <AudienceIcon size={12} color="currentColor" />
                <Text className="text-xs font-medium" style={{ color: 'inherit' }}>
                  {audienceLabel(aud)}
                </Text>
              </View>
            )}
          </View>
        </View>
      </Pressable>
    </Link>
  );
}
