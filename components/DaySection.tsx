import { Text, View } from 'react-native';
import EventCard from './EventCard';
import TileGrid from './TileGrid';
import { dayHeadingPrague, eventCountLabel } from '@/lib/formatting';
import type { EventRow } from '@/lib/types';

export default function DaySection({
  dayIso,
  events,
}: {
  dayIso: string;
  events: EventRow[];
}) {
  const heading = dayHeadingPrague(dayIso);
  const isToday = heading.startsWith('Dnes · ');
  // Today reads "Dnes v Karviné · čtvrtek 15. října"; "Dnes" is drawn as the red marker.
  const spoken = isToday ? heading.replace(/^Dnes · /, 'Dnes v Karviné · ') : heading;
  // A non-breaking space keeps "15. října" on one line, as Czech typesetting does.
  const shown = (isToday ? heading.replace(/^Dnes · /, 'v Karviné · ') : heading).replace(
    /(\d+\.) /g,
    '$1 ',
  );

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        {isToday ? (
          <View
            className="rounded-full bg-linear-to-b from-red-500 to-red-600 px-2.5 py-1"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            {...({ 'aria-hidden': true } as object)}
          >
            <Text className="font-sans-bold text-sm leading-4 text-white">Dnes</Text>
          </View>
        ) : null}
        <Text
          className="flex-1 font-sans-bold text-xl leading-7 text-ink"
          accessibilityRole="header"
          aria-level={2}
          accessibilityLabel={spoken}
        >
          {shown}
        </Text>
        {events.length > 0 ? (
          <Text className="font-sans text-sm text-ink-3">{eventCountLabel(events.length)}</Text>
        ) : null}
      </View>
      {events.length > 0 ? (
        <TileGrid label={`Události ${heading}`}>
          {events.map((e) => (
            <EventCard key={e.id} event={e} />
          ))}
        </TileGrid>
      ) : (
        <Text className="font-sans text-base text-ink-2">Na tento den zatím nic nemáme.</Text>
      )}
    </View>
  );
}
