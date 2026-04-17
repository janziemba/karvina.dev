import { useId } from 'react';
import { Pressable, Text, TextInput, View, ScrollView, Platform } from 'react-native';
import type { DateRange, EventCategory, TargetAudience } from '@/lib/types';
import { categoryLabel, categoryIcon, categoryBadgeClasses, ALL_CATEGORIES } from '@/lib/eventCategory';
import { audienceLabel, audienceIcon, audienceBadgeClasses, ALL_AUDIENCES } from '@/lib/targetAudience';
import { dateRangeLabel, ALL_DATE_RANGES } from '@/lib/dateRange';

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

const DEFAULT_FILTERS: Filters = {
  search: '',
  category: '',
  targetAudience: '',
  dateRange: '',
};

export default function FilterBar({
  filters,
  onChange,
  totalCount,
  visibleCount,
}: Props) {
  const searchLabelId = useId();
  const dateLabelId = useId();
  const catLabelId = useId();
  const audLabelId = useId();

  const hasActiveFilters =
    filters.search !== '' ||
    filters.category !== '' ||
    filters.targetAudience !== '' ||
    filters.dateRange !== '';
  return (
    <View className="border border-slate-800 bg-slate-900/40 p-4">
      <Text
        className="text-sm font-medium text-slate-300"
        accessibilityLiveRegion="polite"
        aria-live="polite"
      >
        Filtry · {visibleCount} z {totalCount}
      </Text>

      <View className="mt-4 gap-3">
          <View>
            <Text
              className="mb-1 text-sm text-slate-300"
              nativeID={searchLabelId}
            >
              Hledat
            </Text>
            <TextInput
              value={filters.search}
              onChangeText={(t) => onChange({ ...filters, search: t })}
              placeholder="název, místo, zdroj…"
              placeholderTextColor="#94a3b8"
              className="border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Hledat podle názvu, místa nebo zdroje"
              aria-labelledby={searchLabelId}
              accessibilityLabelledBy={searchLabelId}
              returnKeyType="search"
              {...(Platform.OS === 'web' ? { inputMode: 'search' as const } : {})}
            />
          </View>

          <View
            accessibilityRole="radiogroup"
            aria-labelledby={dateLabelId}
            accessibilityLabelledBy={dateLabelId}
          >
            <Text className="mb-1 text-sm text-slate-300" nativeID={dateLabelId}>
              Datum
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="flex-row gap-2"
            >
              <Pressable
                onPress={() => onChange({ ...filters, dateRange: '' })}
                accessibilityRole="radio"
                accessibilityLabel="Datum: Vše"
                accessibilityState={{ selected: filters.dateRange === '', checked: filters.dateRange === '' }}
                aria-checked={filters.dateRange === ''}
                className={`border px-3 py-1.5 ${
                  filters.dateRange === ''
                    ? 'border-amber-500 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-800'
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    filters.dateRange === '' ? 'text-amber-200' : 'text-slate-200'
                  }`}
                >
                  Vše
                </Text>
              </Pressable>
              {ALL_DATE_RANGES.map((r) => {
                const active = filters.dateRange === r;
                const label = dateRangeLabel(r);
                return (
                  <Pressable
                    key={r}
                    onPress={() =>
                      onChange({
                        ...filters,
                        dateRange: active ? '' : r,
                      })
                    }
                    accessibilityRole="radio"
                    accessibilityLabel={`Datum: ${label}`}
                    accessibilityState={{ selected: active, checked: active }}
                    aria-checked={active}
                    className={`border px-3 py-1.5 ${
                      active
                        ? 'border-amber-500 bg-amber-500/20'
                        : 'border-slate-700 bg-slate-800'
                    }`}
                  >
                    <Text
                      className={`text-xs font-medium ${
                        active ? 'text-amber-200' : 'text-slate-200'
                      }`}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View
            accessibilityRole="radiogroup"
            aria-labelledby={catLabelId}
            accessibilityLabelledBy={catLabelId}
          >
            <Text className="mb-1 text-sm text-slate-300" nativeID={catLabelId}>
              Kategorie
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="flex-row gap-2"
            >
              <Pressable
                onPress={() => onChange({ ...filters, category: '' })}
                accessibilityRole="radio"
                accessibilityLabel="Kategorie: Vše"
                accessibilityState={{ selected: filters.category === '', checked: filters.category === '' }}
                aria-checked={filters.category === ''}
                className={`border px-3 py-1.5 ${
                  filters.category === ''
                    ? 'border-amber-500 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-800'
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    filters.category === '' ? 'text-amber-200' : 'text-slate-200'
                  }`}
                >
                  Vše
                </Text>
              </Pressable>
              {ALL_CATEGORIES.map((c) => {
                const Icon = categoryIcon(c);
                const active = filters.category === c;
                const label = categoryLabel(c);
                return (
                  <Pressable
                    key={c}
                    onPress={() =>
                      onChange({
                        ...filters,
                        category: active ? '' : c,
                      })
                    }
                    accessibilityRole="radio"
                    accessibilityLabel={`Kategorie: ${label}`}
                    accessibilityState={{ selected: active, checked: active }}
                    aria-checked={active}
                  >
                    <View className={`flex-row items-center gap-1 border px-3 py-1.5 ${active ? categoryBadgeClasses(c) : 'border-slate-700 bg-slate-800'}`}>
                      <Icon
                        size={12}
                        color={active ? 'currentColor' : '#cbd5e1'}
                        {...({ 'aria-hidden': true } as object)}
                      />
                      <Text
                        className={`text-xs font-medium ${active ? '' : 'text-slate-200'}`}
                        style={active ? { color: 'inherit' } : undefined}
                      >
                        {label}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View
            accessibilityRole="radiogroup"
            aria-labelledby={audLabelId}
            accessibilityLabelledBy={audLabelId}
          >
            <Text className="mb-1 text-sm text-slate-300" nativeID={audLabelId}>
              Cílová skupina
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="flex-row gap-2"
            >
              <Pressable
                onPress={() => onChange({ ...filters, targetAudience: '' })}
                accessibilityRole="radio"
                accessibilityLabel="Cílová skupina: Vše"
                accessibilityState={{ selected: filters.targetAudience === '', checked: filters.targetAudience === '' }}
                aria-checked={filters.targetAudience === ''}
                className={`border px-3 py-1.5 ${
                  filters.targetAudience === ''
                    ? 'border-amber-500 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-800'
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    filters.targetAudience === '' ? 'text-amber-200' : 'text-slate-200'
                  }`}
                >
                  Vše
                </Text>
              </Pressable>
              {ALL_AUDIENCES.map((a) => {
                const Icon = audienceIcon(a);
                const active = filters.targetAudience === a;
                const label = audienceLabel(a);
                return (
                  <Pressable
                    key={a}
                    onPress={() =>
                      onChange({
                        ...filters,
                        targetAudience: active ? '' : a,
                      })
                    }
                    accessibilityRole="radio"
                    accessibilityLabel={`Cílová skupina: ${label}`}
                    accessibilityState={{ selected: active, checked: active }}
                    aria-checked={active}
                  >
                    <View className={`flex-row items-center gap-1 border px-3 py-1.5 ${active ? audienceBadgeClasses(a) : 'border-slate-700 bg-slate-800'}`}>
                      <Icon
                        size={12}
                        color={active ? 'currentColor' : '#cbd5e1'}
                        {...({ 'aria-hidden': true } as object)}
                      />
                      <Text
                        className={`text-xs font-medium ${active ? '' : 'text-slate-200'}`}
                        style={active ? { color: 'inherit' } : undefined}
                      >
                        {label}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {hasActiveFilters && (
            <Pressable
              onPress={() => onChange(DEFAULT_FILTERS)}
              accessibilityRole="button"
              accessibilityLabel="Resetovat všechny filtry"
              style={{ marginTop: 8 }}
              className="self-start border border-slate-700 bg-slate-800 px-3 py-1.5"
            >
              <Text className="text-xs font-medium text-slate-200">
                Resetovat filtry
              </Text>
            </Pressable>
          )}
      </View>
    </View>
  );
}
