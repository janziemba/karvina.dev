import { Pressable, Text, View } from 'react-native';
import { Link } from 'expo-router';
import type { EventRow } from '@/lib/types';
import { categoryLabel, categoryIcon } from '@/lib/eventCategory';
import { audienceLabel, audienceIcon } from '@/lib/targetAudience';
import { formatWhenLine, stripVenueNoise, visibleTime } from '@/lib/formatting';
import { rememberScroll } from '@/lib/listPosition';
import Badge from './Badge';
import Poster from './Poster';

type Props = {
  event: EventRow;
  showDate?: boolean;
  replace?: boolean;
};

const HIDDEN_FROM_READERS = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** One event as a horizontal card: poster, then when and where, title, badges. */
export default function EventCard({ event, showDate, replace }: Props) {
  const cat = event.category;
  const aud = event.targetAudience;
  const CategoryIcon = categoryIcon(cat);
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
        onPressIn={rememberScroll}
        className="min-h-30 flex-1 flex-row overflow-hidden rounded-2xl border border-line bg-surface hover:border-blue-200 active:bg-blue-50"
      >
        <Poster uri={event.imageUrl} fallbackIcon={CategoryIcon} className="w-28" {...HIDDEN_FROM_READERS} />

        <View className="flex-1 justify-center px-4 py-3" {...HIDDEN_FROM_READERS}>
          {when || vClean ? (
            <Text className="font-sans text-sm text-ink-3" numberOfLines={2}>
              {when ? <Text className="font-sans-semibold text-blue-600 tabular-nums">{when}</Text> : null}
              {when && vClean ? ' · ' : ''}
              {vClean}
            </Text>
          ) : null}

          <Text className="mt-1 font-sans-semibold text-[17px] leading-5.5 text-ink" numberOfLines={3}>
            {event.title}
          </Text>

          <View className="mt-2.5 flex-row flex-wrap gap-1.5">
            <Badge icon={CategoryIcon} label={categoryLabel(cat)} />
            {aud !== 'dospeli' && <Badge icon={audienceIcon(aud)} label={audienceLabel(aud)} tone="green" />}
          </View>
        </View>
      </Pressable>
    </Link>
  );
}
