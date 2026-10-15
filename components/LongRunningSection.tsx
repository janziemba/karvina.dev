import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import EventCard from './EventCard';
import TileGrid from './TileGrid';
import type { EventRow } from '@/lib/types';
import { BLUE } from '@/lib/theme';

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
        className="min-h-14 flex-row items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 hover:border-blue-200 active:bg-blue-50"
      >
        <View className="flex-row items-center gap-2">
          <Text className="font-sans-semibold text-base text-ink">Dlouhodobé akce</Text>
          <View className="min-w-6 items-center rounded-full bg-muted px-2 py-0.5">
            <Text className="font-sans-semibold text-[13px] leading-4 text-ink-2">{events.length}</Text>
          </View>
        </View>
        <Chevron size={20} color={BLUE} />
      </Pressable>

      {expanded ? (
        <View className="mt-3 gap-3">
          <Text className="font-sans text-sm text-ink-2">Výstavy a podobné akce na delší období.</Text>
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
