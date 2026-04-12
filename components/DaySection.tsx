import { Text, View } from 'react-native';
import EventCard from './EventCard';
import { dayHeadingPrague } from '@/lib/formatting';

type EventRow = Parameters<typeof EventCard>[0]['event'];

export default function DaySection({
  dayIso,
  events,
}: {
  dayIso: string;
  events: EventRow[];
}) {
  return (
    <View className="gap-4">
      <Text className="text-lg font-semibold text-amber-100/90">
        {dayHeadingPrague(dayIso)}
      </Text>
      {events.map((e) => (
        <EventCard key={e.id} event={e} />
      ))}
    </View>
  );
}
