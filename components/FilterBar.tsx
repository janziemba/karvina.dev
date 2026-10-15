import { useId, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View, Platform } from 'react-native';
import { ChevronDown, ChevronUp, Search, SlidersHorizontal, X } from 'lucide-react-native';
import type { DateRange, EventCategory, TargetAudience } from '@/lib/types';
import { categoryLabel, categoryIcon, ALL_CATEGORIES } from '@/lib/eventCategory';
import { audienceLabel, audienceIcon, ALL_AUDIENCES } from '@/lib/targetAudience';
import { dateRangeLabel } from '@/lib/dateRange';
import { BLUE, INK_2, INK_3, RED } from '@/lib/theme';

type Filters = {
  search: string;
  category: EventCategory | '';
  targetAudience: TargetAudience | '';
  dateRange: DateRange | '';
};

type Props = {
  filters: Filters;
  onChange: (f: Filters) => void;
  totalCount: number;
  visibleCount: number;
};

const QUICK_DATES: DateRange[] = ['dnes', 'zitra', 'tento-vikend', 'tento-tyden'];
const QUICK_DATE_LABEL: Partial<Record<DateRange, string>> = { 'tento-vikend': 'Víkend' };

const CHIP = 'min-h-11 flex-row items-center gap-1.5 rounded-full border px-4';
const IDLE_CHIP = 'border-line-strong bg-surface hover:border-blue-200 active:bg-muted';
const ACTIVE_CHIP = 'border-blue-600 bg-linear-to-b from-blue-500 to-blue-600';

const HIDDEN = { 'aria-hidden': true } as object;

type ChipProps = {
  label: string;
  a11yLabel: string;
  active: boolean;
  onPress: () => void;
  icon?: (color: string) => ReactNode;
};

/** A toggle: tap to switch on, tap again to switch off. */
function Chip({ label, a11yLabel, active, onPress, icon }: ChipProps) {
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

export default function FilterBar({ filters, onChange, totalCount, visibleCount }: Props) {
  const searchLabelId = useId();
  const catLabelId = useId();
  const audLabelId = useId();

  const secondaryCount =
    (filters.search ? 1 : 0) + (filters.category ? 1 : 0) + (filters.targetAudience ? 1 : 0);
  const anyActive = secondaryCount > 0 || filters.dateRange !== '';

  // null = follow the filters (open while a category/audience/search is on); a tap pins it either way.
  const [pinnedOpen, setPinnedOpen] = useState<boolean | null>(null);
  const expanded = pinnedOpen ?? secondaryCount > 0;
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const filtersOn = secondaryCount > 0;

  const extraDate =
    filters.dateRange && !QUICK_DATES.includes(filters.dateRange) ? filters.dateRange : null;
  const dateChips = extraDate ? [...QUICK_DATES, extraDate] : QUICK_DATES;

  return (
    <View>
      <View
        className="flex-row flex-wrap gap-2"
        role="group"
        aria-label="Datum"
        accessibilityLabel="Datum"
      >
        {dateChips.map((r) => {
          const active = filters.dateRange === r;
          const label = QUICK_DATE_LABEL[r] ?? dateRangeLabel(r);
          return (
            <Chip
              key={r}
              label={label}
              a11yLabel={`Datum: ${dateRangeLabel(r)}`}
              active={active}
              onPress={() => onChange({ ...filters, dateRange: active ? '' : r })}
            />
          );
        })}

        <Pressable
          onPress={() => setPinnedOpen(!expanded)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          aria-expanded={expanded}
          accessibilityLabel={
            secondaryCount > 0 ? `Další filtry, aktivních ${secondaryCount}` : 'Další filtry'
          }
          className={`${CHIP} ${
            filtersOn ? 'border-blue-200 bg-blue-50 active:bg-blue-100' : IDLE_CHIP
          }`}
        >
          <SlidersHorizontal size={16} color={filtersOn ? BLUE : INK_2} {...HIDDEN} />
          <Text className={`font-sans-medium text-[15px] ${filtersOn ? 'text-blue-700' : 'text-ink'}`}>
            Filtry
          </Text>
          {filtersOn ? (
            <View className="h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5">
              <Text className="font-sans-bold text-xs leading-4 text-white">{secondaryCount}</Text>
            </View>
          ) : null}
          <Chevron size={16} color={filtersOn ? BLUE : INK_2} {...HIDDEN} />
        </Pressable>
      </View>

      {expanded ? (
        <View className="mt-3 gap-5 rounded-2xl border border-line bg-canvas p-4">
          <View>
            <Text className="mb-2 font-sans-semibold text-sm text-ink-2" nativeID={searchLabelId}>
              Hledat
            </Text>
            <View className="justify-center">
              <TextInput
                value={filters.search}
                onChangeText={(t) => onChange({ ...filters, search: t })}
                placeholder="název, místo, kategorie…"
                placeholderTextColor={INK_3}
                className="min-h-12 rounded-xl border border-field bg-surface py-2 pl-11 pr-12 font-sans text-base text-ink"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Hledat podle názvu, místa, kategorie nebo zdroje"
                aria-labelledby={searchLabelId}
                accessibilityLabelledBy={searchLabelId}
                returnKeyType="search"
                {...(Platform.OS === 'web' ? { inputMode: 'search' as const } : {})}
              />
              {/* After the input so it paints on top of the field; taps fall through to the input. */}
              <View className="pointer-events-none absolute left-3.5" {...HIDDEN}>
                <Search size={18} color={INK_3} />
              </View>
              {filters.search ? (
                <Pressable
                  onPress={() => onChange({ ...filters, search: '' })}
                  accessibilityRole="button"
                  accessibilityLabel="Smazat hledání"
                  className="absolute right-0 h-12 w-12 items-center justify-center"
                >
                  <X size={18} color={INK_2} />
                </Pressable>
              ) : null}
            </View>
          </View>

          <View role="group" aria-labelledby={catLabelId} accessibilityLabelledBy={catLabelId}>
            <Text className="mb-2 font-sans-semibold text-sm text-ink-2" nativeID={catLabelId}>
              Kategorie
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {ALL_CATEGORIES.map((c) => {
                const Icon = categoryIcon(c);
                const active = filters.category === c;
                const label = categoryLabel(c);
                return (
                  <Chip
                    key={c}
                    label={label}
                    a11yLabel={`Kategorie: ${label}`}
                    active={active}
                    onPress={() => onChange({ ...filters, category: active ? '' : c })}
                    icon={(color) => <Icon size={15} color={color} {...HIDDEN} />}
                  />
                );
              })}
            </View>
          </View>

          <View role="group" aria-labelledby={audLabelId} accessibilityLabelledBy={audLabelId}>
            <Text className="mb-2 font-sans-semibold text-sm text-ink-2" nativeID={audLabelId}>
              Pro koho
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {ALL_AUDIENCES.map((a) => {
                const Icon = audienceIcon(a);
                const active = filters.targetAudience === a;
                const label = audienceLabel(a);
                return (
                  <Chip
                    key={a}
                    label={label}
                    a11yLabel={`Cílová skupina: ${label}`}
                    active={active}
                    onPress={() => onChange({ ...filters, targetAudience: active ? '' : a })}
                    icon={(color) => <Icon size={15} color={color} {...HIDDEN} />}
                  />
                );
              })}
            </View>
          </View>
        </View>
      ) : null}

      <View accessibilityLiveRegion="polite" aria-live="polite">
        {anyActive ? (
          <View className="mt-2 flex-row flex-wrap items-center gap-x-4">
            <Text className="font-sans text-sm text-ink-2">
              Zobrazeno {visibleCount} z {totalCount}
            </Text>
            <Pressable
              onPress={() => onChange({ search: '', category: '', targetAudience: '', dateRange: '' })}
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
    </View>
  );
}
