import { useId, type ReactNode } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { ChevronDown, ChevronUp, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { BLUE, INK_2, INK_3, RED } from '@/lib/theme';

/** Building blocks of the filter bars of the events and the news. */

export const CHIP = 'min-h-11 flex-row items-center gap-1.5 rounded-full border px-4';
export const IDLE_CHIP = 'border-line-strong bg-surface hover:border-blue-200 active:bg-muted';
export const ACTIVE_CHIP = 'border-blue-600 bg-linear-to-b from-blue-500 to-blue-600';

/** `list` with `item` removed if it is in there, added at the end otherwise. */
export function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export const HIDDEN = { 'aria-hidden': true } as object;

type ChipProps = {
  label: string;
  a11yLabel: string;
  active: boolean;
  onPress: () => void;
  icon?: (color: string) => ReactNode;
};

/** A toggle: tap to switch on, tap again to switch off. Chips of one group are independent of each other. */
export function Chip({ label, a11yLabel, active, onPress, icon }: ChipProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      className={`${CHIP} ${active ? ACTIVE_CHIP : IDLE_CHIP}`}
    >
      {icon?.(active ? '#ffffff' : INK_3)}
      <Text className={`font-sans-medium text-[15px] ${active ? 'text-white' : 'text-ink'}`}>{label}</Text>
    </Pressable>
  );
}

/** The "Filtry" button that opens the panel with the secondary filters; `count` of them are on. */
export function FilterToggle({
  count,
  expanded,
  onPress,
}: {
  count: number;
  expanded: boolean;
  onPress: () => void;
}) {
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const on = count > 0;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      aria-expanded={expanded}
      accessibilityLabel={on ? `Další filtry, aktivních ${count}` : 'Další filtry'}
      className={`${CHIP} ${on ? 'border-blue-200 bg-blue-50 active:bg-blue-100' : IDLE_CHIP}`}
    >
      <SlidersHorizontal size={16} color={on ? BLUE : INK_2} {...HIDDEN} />
      <Text className={`font-sans-medium text-[15px] ${on ? 'text-blue-700' : 'text-ink'}`}>Filtry</Text>
      {on ? (
        <View className="h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5">
          <Text className="font-sans-bold text-xs leading-4 text-white">{count}</Text>
        </View>
      ) : null}
      <Chevron size={16} color={on ? BLUE : INK_2} {...HIDDEN} />
    </Pressable>
  );
}

/** The grey panel under the chips that holds the secondary filters. */
export function FilterPanel({ children }: { children: ReactNode }) {
  return <View className="mt-3 gap-5 rounded-2xl border border-line bg-canvas p-4">{children}</View>;
}

/** A titled group of chips. */
export function FilterSection({ label, children }: { label: string; children: ReactNode }) {
  const labelId = useId();
  return (
    <View role="group" aria-labelledby={labelId} accessibilityLabelledBy={labelId}>
      <Text className="mb-2 font-sans-semibold text-sm text-ink-2" nativeID={labelId}>
        {label}
      </Text>
      <View className="flex-row flex-wrap gap-2">{children}</View>
    </View>
  );
}

type SearchProps = {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  a11yLabel: string;
};

export function SearchField({ value, onChange, placeholder, a11yLabel }: SearchProps) {
  const labelId = useId();
  return (
    <View>
      <Text className="mb-2 font-sans-semibold text-sm text-ink-2" nativeID={labelId}>
        Hledat
      </Text>
      <View className="justify-center">
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={INK_3}
          className="min-h-12 rounded-xl border border-field bg-surface py-2 pl-11 pr-12 font-sans text-base text-ink"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={a11yLabel}
          aria-labelledby={labelId}
          accessibilityLabelledBy={labelId}
          returnKeyType="search"
          {...(Platform.OS === 'web' ? { inputMode: 'search' as const } : {})}
        />
        {/* After the input so it paints on top of the field; taps fall through to the input. */}
        <View className="pointer-events-none absolute left-3.5" {...HIDDEN}>
          <Search size={18} color={INK_3} />
        </View>
        {value ? (
          <Pressable
            onPress={() => onChange('')}
            accessibilityRole="button"
            accessibilityLabel="Smazat hledání"
            className="absolute right-0 h-12 w-12 items-center justify-center"
          >
            <X size={18} color={INK_2} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** "Zobrazeno 3 z 40" with the reset button; empty while no filter is on. */
export function ActiveSummary({
  active,
  visibleCount,
  totalCount,
  onReset,
}: {
  active: boolean;
  visibleCount: number;
  totalCount: number;
  onReset: () => void;
}) {
  return (
    <View accessibilityLiveRegion="polite" aria-live="polite">
      {active ? (
        <View className="mt-2 flex-row flex-wrap items-center gap-x-4">
          <Text className="font-sans text-sm text-ink-2">
            Zobrazeno {visibleCount} z {totalCount}
          </Text>
          <Pressable
            onPress={onReset}
            accessibilityRole="button"
            accessibilityLabel="Zrušit všechny filtry"
            className="min-h-11 flex-row items-center gap-1"
          >
            <X size={16} color={RED} {...HIDDEN} />
            <Text className="font-sans-semibold text-sm text-red-600">Zrušit filtry</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
