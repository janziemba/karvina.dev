import { FlatList, Text, View } from 'react-native';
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
  const heading = dayHeadingPrague(dayIso);
  return (
    <View className="gap-3">
      <Text
        className="text-lg font-semibold text-amber-100/90"
        accessibilityRole="header"
        aria-level={2}
      >
        {heading}
      </Text>
      <FlatList
        data={events}
        keyExtractor={(e) => e.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, alignItems: 'stretch' }}
        accessibilityRole="list"
        aria-label={`Události ${heading}`}
        accessibilityLabel={`Události ${heading}`}
        renderItem={({ item }) => (
          <View
            style={{ width: 300 }}
            role="listitem"
            {...({ role: 'listitem' } as object)}
          >
            <EventCard event={item} />
          </View>
        )}
      />
    </View>
  );
}
