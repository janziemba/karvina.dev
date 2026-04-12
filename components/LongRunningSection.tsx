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
    <View className="gap-4">
      <View>
        <Text className="text-xl font-semibold text-amber-200/90">
          Dlouhodobé akce
        </Text>
        <Text className="mt-1 text-sm text-slate-500">
          Výstavy a podobné akce na delší období.
        </Text>
      </View>
      {events.map((e) => (
        <EventCard key={e.id} event={e} />
      ))}
    </View>
  );
}
