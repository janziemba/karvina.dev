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
  freeOnly: boolean;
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
  freeOnly: false,
};

export default function FilterBar({
  filters,
  onChange,
  totalCount,
  visibleCount,
}: Props) {
  const hasActiveFilters =
    filters.search !== '' ||
    filters.category !== '' ||
    filters.targetAudience !== '' ||
    filters.dateRange !== '' ||
    filters.freeOnly;
  return (
    <View className="border border-slate-800 bg-slate-900/40 p-4">
      <Text className="text-sm font-medium text-slate-400">
        Filtry · {visibleCount} z {totalCount}
      </Text>

      <View className="mt-4 gap-3">
          <View>
            <Text className="mb-1 text-sm text-slate-400">Hledat</Text>
            <TextInput
              value={filters.search}
              onChangeText={(t) => onChange({ ...filters, search: t })}
              placeholder="název, místo, zdroj…"
              placeholderTextColor="#475569"
              className="border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
              autoCapitalize="none"
              autoCorrect={false}
              {...(Platform.OS === 'web' ? { inputMode: 'search' as const } : {})}
            />
          </View>

          <View>
            <Text className="mb-1 text-sm text-slate-400">Datum</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="flex-row gap-2"
            >
              <Pressable
                onPress={() => onChange({ ...filters, dateRange: '' })}
                className={`border px-3 py-1.5 ${
                  filters.dateRange === ''
                    ? 'border-amber-500 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-800'
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    filters.dateRange === '' ? 'text-amber-200' : 'text-slate-300'
                  }`}
                >
                  Vše
                </Text>
              </Pressable>
              {ALL_DATE_RANGES.map((r) => (
                <Pressable
                  key={r}
                  onPress={() =>
                    onChange({
                      ...filters,
                      dateRange: filters.dateRange === r ? '' : r,
                    })
                  }
                  className={`border px-3 py-1.5 ${
                    filters.dateRange === r
                      ? 'border-amber-500 bg-amber-500/20'
                      : 'border-slate-700 bg-slate-800'
                  }`}
                >
                  <Text
                    className={`text-xs font-medium ${
                      filters.dateRange === r ? 'text-amber-200' : 'text-slate-300'
                    }`}
                  >
                    {dateRangeLabel(r)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View>
            <Text className="mb-1 text-sm text-slate-400">Kategorie</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="flex-row gap-2"
            >
              <Pressable
                onPress={() => onChange({ ...filters, category: '' })}
                className={`border px-3 py-1.5 ${
                  filters.category === ''
                    ? 'border-amber-500 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-800'
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    filters.category === '' ? 'text-amber-200' : 'text-slate-300'
                  }`}
                >
                  Vše
                </Text>
              </Pressable>
              {ALL_CATEGORIES.map((c) => {
                const Icon = categoryIcon(c);
                const active = filters.category === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() =>
                      onChange({
                        ...filters,
                        category: active ? '' : c,
                      })
                    }
                  >
                    <View className={`flex-row items-center gap-1 border px-3 py-1.5 ${active ? categoryBadgeClasses(c) : 'border-slate-700 bg-slate-800'}`}>
                      <Icon size={12} color={active ? 'currentColor' : '#cbd5e1'} />
                      <Text className={`text-xs font-medium ${active ? '' : 'text-slate-300'}`} style={active ? { color: 'inherit' } : undefined}>
                        {categoryLabel(c)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View>
            <Text className="mb-1 text-sm text-slate-400">Cílová skupina</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="flex-row gap-2"
            >
              <Pressable
                onPress={() => onChange({ ...filters, targetAudience: '' })}
                className={`border px-3 py-1.5 ${
                  filters.targetAudience === ''
                    ? 'border-amber-500 bg-amber-500/20'
                    : 'border-slate-700 bg-slate-800'
                }`}
              >
                <Text
                  className={`text-xs font-medium ${
                    filters.targetAudience === '' ? 'text-amber-200' : 'text-slate-300'
                  }`}
                >
                  Vše
                </Text>
              </Pressable>
              {ALL_AUDIENCES.map((a) => {
                const Icon = audienceIcon(a);
                const active = filters.targetAudience === a;
                return (
                  <Pressable
                    key={a}
                    onPress={() =>
                      onChange({
                        ...filters,
                        targetAudience: active ? '' : a,
                      })
                    }
                  >
                    <View className={`flex-row items-center gap-1 border px-3 py-1.5 ${active ? audienceBadgeClasses(a) : 'border-slate-700 bg-slate-800'}`}>
                      <Icon size={12} color={active ? 'currentColor' : '#cbd5e1'} />
                      <Text className={`text-xs font-medium ${active ? '' : 'text-slate-300'}`} style={active ? { color: 'inherit' } : undefined}>
                        {audienceLabel(a)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <Pressable
            onPress={() => onChange({ ...filters, freeOnly: !filters.freeOnly })}
            style={{ marginTop: 8 }}
            className={`self-start border px-3 py-1.5 ${
              filters.freeOnly
                ? 'border-emerald-500 bg-emerald-500/20'
                : 'border-slate-700 bg-slate-800'
            }`}
          >
            <Text
              className={`text-xs font-medium ${
                filters.freeOnly ? 'text-emerald-200' : 'text-slate-300'
              }`}
            >
              Pouze zdarma
            </Text>
          </Pressable>

          {hasActiveFilters && (
            <Pressable
              onPress={() => onChange(DEFAULT_FILTERS)}
              style={{ marginTop: 8 }}
              className="self-start border border-slate-700 bg-slate-800 px-3 py-1.5"
            >
              <Text className="text-xs font-medium text-slate-300">
                Resetovat filtry
              </Text>
            </Pressable>
          )}
      </View>
    </View>
  );
}
