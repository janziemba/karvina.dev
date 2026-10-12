import { Text, View } from 'react-native';
import EventCard from './EventCard';
import TileGrid from './TileGrid';
import { dayHeadingPrague } from '@/lib/formatting';
import type { EventRow } from '@/lib/types';

export default function DaySection({
  dayIso,
  events,
}: {
  dayIso: string;
  events: EventRow[];
}) {
  const heading = dayHeadingPrague(dayIso);
  const isToday = heading.startsWith('Dnes');
  const shown = isToday ? heading.replace(/^Dnes · /, 'Dnes v Karviné · ') : heading;

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2.5">
        {isToday ? <View className="h-2.5 w-2.5 bg-amber-500" aria-hidden /> : null}
        <Text
          className="text-xl font-semibold text-white"
          accessibilityRole="header"
          aria-level={2}
        >
          {shown}
        </Text>
      </View>
      <TileGrid label={`Události ${heading}`}>
        {events.map((e) => (
          <EventCard key={e.id} event={e} />
        ))}
      </TileGrid>
    </View>
  );
}
