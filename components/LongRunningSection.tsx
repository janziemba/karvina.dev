import { Text, View } from 'react-native';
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
        <Text
          className="text-xl font-semibold text-amber-200/90"
          accessibilityRole="header"
          aria-level={2}
        >
          Dlouhodobé akce
        </Text>
        <Text className="mt-1 text-sm text-slate-300">
          Výstavy a podobné akce na delší období.
        </Text>
      </View>
      <View
        className="gap-2"
        accessibilityRole="list"
        aria-label="Dlouhodobé akce"
        accessibilityLabel="Dlouhodobé akce"
      >
        {events.map((item) => (
          <View key={item.id} role="listitem">
            <EventCard event={item} compact />
          </View>
        ))}
      </View>
    </View>
  );
}
