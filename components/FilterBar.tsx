import { useId, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View, Platform } from 'react-native';
import { ChevronDown, ChevronUp, SlidersHorizontal, X } from 'lucide-react-native';
import type { DateRange, EventCategory, TargetAudience } from '@/lib/types';
import { categoryLabel, categoryIcon, categoryBadgeClasses, ALL_CATEGORIES } from '@/lib/eventCategory';
import { audienceLabel, audienceIcon, audienceBadgeClasses, ALL_AUDIENCES } from '@/lib/targetAudience';
import { dateRangeLabel } from '@/lib/dateRange';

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

const IDLE_CHIP = 'border-slate-700 bg-slate-800';
const ACTIVE_CHIP = 'border-amber-500 bg-amber-500/20';

type ChipProps = {
  label: string;
  a11yLabel: string;
  active: boolean;
  onPress: () => void;
  /** Colour classes for the active state; defaults to the amber wash. */
  activeClass?: string;
  icon?: ReactNode;
};

/** A toggle: tap to switch on, tap again to switch off. */
function Chip({ label, a11yLabel, active, onPress, activeClass, icon }: ChipProps) {
  const activeCls = activeClass ?? ACTIVE_CHIP;
  const inheritColor = activeClass && active;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected: active }}
      aria-pressed={active}
    >
      <View className={`min-h-11 flex-row items-center gap-1.5 border px-3.5 ${active ? activeCls : IDLE_CHIP}`}>
        {icon}
        <Text
          className={`text-sm font-medium ${
            active ? (activeClass ? '' : 'text-amber-200') : 'text-slate-200'
          }`}
          style={inheritColor ? { color: 'inherit' } : undefined}
        >
          {label}
        </Text>
      </View>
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
        >
          <View
            className={`min-h-11 flex-row items-center gap-1.5 border px-3.5 ${
              secondaryCount > 0 ? ACTIVE_CHIP : 'border-slate-600 bg-slate-900'
            }`}
          >
            <SlidersHorizontal size={16} color={secondaryCount > 0 ? '#fde68a' : '#cbd5e1'} />
            <Text
              className={`text-sm font-medium ${
                secondaryCount > 0 ? 'text-amber-200' : 'text-slate-200'
              }`}
            >
              Filtry{secondaryCount > 0 ? ` · ${secondaryCount}` : ''}
            </Text>
            <Chevron size={16} color={secondaryCount > 0 ? '#fde68a' : '#cbd5e1'} />
          </View>
        </Pressable>
      </View>

      {expanded ? (
        <View className="mt-3 gap-4 border border-slate-800 bg-slate-900/40 p-4">
          <View>
            <Text className="mb-1.5 text-sm text-slate-300" nativeID={searchLabelId}>
              Hledat
            </Text>
            <View className="justify-center">
              <TextInput
                value={filters.search}
                onChangeText={(t) => onChange({ ...filters, search: t })}
                placeholder="název, místo, kategorie…"
                placeholderTextColor="#94a3b8"
                className="min-h-11 border border-slate-700 bg-slate-950 py-2 pl-3 pr-12 text-base text-slate-100"
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Hledat podle názvu, místa, kategorie nebo zdroje"
                aria-labelledby={searchLabelId}
                accessibilityLabelledBy={searchLabelId}
                returnKeyType="search"
                {...(Platform.OS === 'web' ? { inputMode: 'search' as const } : {})}
              />
              {filters.search ? (
                <Pressable
                  onPress={() => onChange({ ...filters, search: '' })}
                  accessibilityRole="button"
                  accessibilityLabel="Smazat hledání"
                  className="absolute right-0 h-11 w-11 items-center justify-center"
                >
                  <X size={18} color="#cbd5e1" />
                </Pressable>
              ) : null}
            </View>
          </View>

          <View role="group" aria-labelledby={catLabelId} accessibilityLabelledBy={catLabelId}>
            <Text className="mb-1.5 text-sm text-slate-300" nativeID={catLabelId}>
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
                    activeClass={categoryBadgeClasses(c)}
                    onPress={() => onChange({ ...filters, category: active ? '' : c })}
                    icon={<Icon size={14} color={active ? 'currentColor' : '#cbd5e1'} />}
                  />
                );
              })}
            </View>
          </View>

          <View role="group" aria-labelledby={audLabelId} accessibilityLabelledBy={audLabelId}>
            <Text className="mb-1.5 text-sm text-slate-300" nativeID={audLabelId}>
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
                    activeClass={audienceBadgeClasses(a)}
                    onPress={() => onChange({ ...filters, targetAudience: active ? '' : a })}
                    icon={<Icon size={14} color={active ? 'currentColor' : '#cbd5e1'} />}
                  />
                );
              })}
            </View>
          </View>
        </View>
      ) : null}

      <View accessibilityLiveRegion="polite" aria-live="polite">
        {anyActive ? (
          <View className="mt-1 flex-row flex-wrap items-center gap-x-4">
            <Text className="text-sm text-slate-300">
              Zobrazeno {visibleCount} z {totalCount}
            </Text>
            <Pressable
              onPress={() => onChange({ search: '', category: '', targetAudience: '', dateRange: '' })}
              accessibilityRole="button"
              accessibilityLabel="Zrušit všechny filtry"
              className="min-h-11 justify-center"
            >
              <Text className="text-sm font-medium text-amber-400 underline">Zrušit filtry</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}
