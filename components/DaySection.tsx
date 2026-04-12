import { Text, View } from 'react-native';
import EventCard from './EventCard';
import { dayHeadingPrague } from '@/lib/formatting';
import type { EventCategory, TargetAudience } from '@/lib/types';

type EventRow = Parameters<typeof EventCard>[0]['event'];

export default function DaySection({
  dayIso,
  events,
  onFilterCategory,
  onFilterAudience,
}: {
  dayIso: string;
  events: EventRow[];
  onFilterCategory?: (c: EventCategory) => void;
  onFilterAudience?: (a: TargetAudience) => void;
}) {
  return (
    <View className="gap-4">
      <Text className="text-lg font-semibold text-amber-100/90">
        {dayHeadingPrague(dayIso)}
      </Text>
      {events.map((e) => (
        <EventCard
          key={e.id}
          event={e}
          onFilterCategory={onFilterCategory}
          onFilterAudience={onFilterAudience}
        />
      ))}
    </View>
  );
}
