import { FlatList, Text, View } from 'react-native';
import EventCard from './EventCard';

type EventRow = Parameters<typeof EventCard>[0]['event'];

export default function LongRunningSection({
  events,
}: {
  events: EventRow[];
}) {
  if (events.length === 0) return null;

  return (
    <View className="gap-3">
      <View>
        <Text className="text-xl font-semibold text-amber-200/90">
          Dlouhodobé akce
        </Text>
        <Text className="mt-1 text-sm text-slate-500">
          Výstavy a podobné akce na delší období.
        </Text>
      </View>
      <FlatList
        data={events}
        keyExtractor={(e) => e.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, alignItems: 'stretch' }}
        renderItem={({ item }) => (
          <View style={{ width: 300 }}>
            <EventCard event={item} />
          </View>
        )}
      />
    </View>
  );
}
