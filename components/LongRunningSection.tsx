import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import EventCard from './EventCard';
import TileGrid from './TileGrid';
import type { EventRow } from '@/lib/types';

/**
 * Exhibitions and other long-running events. Collapsed to one line so the list leads with what is on
 * soon; `forceOpen` keeps it open when it is all the current filter leaves.
 */
export default function LongRunningSection({
  events,
  forceOpen,
}: {
  events: EventRow[];
  forceOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (events.length === 0) return null;

  const expanded = open || !!forceOpen;
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        aria-expanded={expanded}
        accessibilityLabel={`Dlouhodobé akce, ${events.length}`}
        className="min-h-11 flex-row items-center justify-between border border-slate-800 bg-slate-900/40 px-4"
      >
        <Text className="text-base font-semibold text-slate-100">
          Dlouhodobé akce · {events.length}
        </Text>
        <Chevron size={20} color="#f59e0b" />
      </Pressable>

      {expanded ? (
        <View className="mt-3 gap-3">
          <Text className="text-sm text-slate-300">Výstavy a podobné akce na delší období.</Text>
          <TileGrid label="Dlouhodobé akce">
            {events.map((item) => (
              <EventCard key={item.id} event={item} />
            ))}
          </TileGrid>
        </View>
      ) : null}
    </View>
  );
}
