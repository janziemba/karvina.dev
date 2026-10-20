import { Text, View } from 'react-native';
import { Umbrella } from 'lucide-react-native';
import type { Nowcast } from '@/lib/weather';
import { INK_3 } from '@/lib/theme';

const HIDDEN = { 'aria-hidden': true } as object;
/** Tall enough to show how heavy the rain is; a dry stretch only needs a thin baseline. */
const BAR_HEIGHT = 36;
const DRY_BAR_HEIGHT = 6;
/** Rain at or above this (mm in 15 minutes) fills the bar; lighter rain is drawn in proportion. */
const FULL_BAR_MM = 1.5;

/** One plain sentence about the next two hours, with the 15-minute steps drawn as small bars under it. */
export default function RainNowcast({ nowcast }: { nowcast: Nowcast }) {
  const height = nowcast.steps.some((s) => s.precipitation >= 0.1) ? BAR_HEIGHT : DRY_BAR_HEIGHT;
  return (
    <View
      role="region"
      aria-label="Déšť v příštích dvou hodinách"
      accessibilityLabel="Déšť v příštích dvou hodinách"
      className="rounded-2xl border border-line bg-surface p-4"
    >
      <View className="flex-row items-center gap-3" accessibilityLiveRegion="polite" aria-live="polite">
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted" {...HIDDEN}>
          <Umbrella size={18} color={INK_3} />
        </View>
        <Text className="flex-1 font-sans-semibold text-[17px] leading-6 text-ink">{nowcast.text}</Text>
      </View>

      <View {...HIDDEN}>
        <View className="mt-3 flex-row items-end gap-1" style={{ height }}>
          {nowcast.steps.map((s) => (
            <View
              key={s.time}
              className={`flex-1 rounded-sm ${s.precipitation >= 0.1 ? 'bg-ink-2' : 'bg-line-strong'}`}
              style={{ height: Math.max(3, Math.round(height * Math.min(1, s.precipitation / FULL_BAR_MM))) }}
            />
          ))}
        </View>
        <View className="mt-1 flex-row justify-between">
          <Text className="font-sans text-[13px] leading-4 text-ink-3">teď</Text>
          <Text className="font-sans text-[13px] leading-4 text-ink-3">za 2 h</Text>
        </View>
      </View>
    </View>
  );
}
