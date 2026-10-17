import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { MapPin } from 'lucide-react-native';
import {
  NEWS_DATE_RANGES,
  NO_NEWS_FILTERS,
  newsDateRangeLabel,
  type NewsFilters,
  type NewsItem,
} from '@/lib/news';
import { NEWS_CATEGORIES, newsCategoryLabel } from '@/lib/newsCategory';
import { newsCategoryIcon } from '@/lib/newsCategoryIcon';
import {
  ActiveSummary,
  Chip,
  FilterPanel,
  FilterSection,
  FilterToggle,
  HIDDEN,
  SearchField,
  toggle,
} from './FilterControls';

type Props = {
  filters: NewsFilters;
  onChange: (f: NewsFilters) => void;
  /** Articles that can be shown with the current "surroundings" setting, before the other filters. */
  inScope: NewsItem[];
  visibleCount: number;
};

/** The filters of the news page: date chips, the surroundings switch, and a panel with search, topic and source. */
export default function NewsFilterBar({ filters, onChange, inScope, visibleCount }: Props) {
  const secondaryCount = (filters.search ? 1 : 0) + filters.category.length + filters.source.length;
  const anyActive = secondaryCount > 0 || filters.dateRange !== '' || filters.nearby;

  // null = follow the filters (open while one is on); a tap pins it either way.
  const [pinnedOpen, setPinnedOpen] = useState<boolean | null>(null);
  const expanded = pinnedOpen ?? secondaryCount > 0;

  // Offer only what exists, but always the chip that is switched on so it can be switched off.
  const topics = useMemo(
    () => NEWS_CATEGORIES.filter((c) => filters.category.includes(c) || inScope.some((n) => n.category === c)),
    [inScope, filters.category],
  );
  const sources = useMemo(() => {
    const seen = new Map<string, string>();
    for (const n of inScope) seen.set(n.source, n.sourceLabel);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1], 'cs'));
  }, [inScope]);

  return (
    <View>
      <View className="flex-row flex-wrap gap-2" role="group" aria-label="Datum" accessibilityLabel="Datum">
        {NEWS_DATE_RANGES.map((r) => {
          const active = filters.dateRange === r;
          return (
            <Chip
              key={r}
              label={r === 'tyden' ? '7 dní' : newsDateRangeLabel(r)}
              a11yLabel={`Datum: ${newsDateRangeLabel(r)}`}
              active={active}
              onPress={() => onChange({ ...filters, dateRange: active ? '' : r })}
            />
          );
        })}

        <Chip
          label="Včetně okolí"
          a11yLabel="Zobrazit i zprávy z okolních měst, například Havířova nebo Orlové"
          active={filters.nearby}
          onPress={() => onChange({ ...filters, nearby: !filters.nearby })}
          icon={(color) => <MapPin size={15} color={color} {...HIDDEN} />}
        />

        <FilterToggle count={secondaryCount} expanded={expanded} onPress={() => setPinnedOpen(!expanded)} />
      </View>

      {expanded ? (
        <FilterPanel>
          <SearchField
            value={filters.search}
            onChange={(search) => onChange({ ...filters, search })}
            placeholder="titulek, téma, zdroj…"
            a11yLabel="Hledat podle titulku, tématu nebo zdroje"
          />

          <FilterSection label="Téma">
            {topics.map((c) => {
              const Icon = newsCategoryIcon(c);
              const active = filters.category.includes(c);
              const label = newsCategoryLabel(c);
              return (
                <Chip
                  key={c}
                  label={label}
                  a11yLabel={`Téma: ${label}`}
                  active={active}
                  onPress={() => onChange({ ...filters, category: toggle(filters.category, c) })}
                  icon={(color) => <Icon size={15} color={color} {...HIDDEN} />}
                />
              );
            })}
          </FilterSection>

          <FilterSection label="Zdroj">
            {sources.map(([id, label]) => {
              const active = filters.source.includes(id);
              return (
                <Chip
                  key={id}
                  label={label}
                  a11yLabel={`Zdroj: ${label}`}
                  active={active}
                  onPress={() => onChange({ ...filters, source: toggle(filters.source, id) })}
                />
              );
            })}
          </FilterSection>
        </FilterPanel>
      ) : null}

      <ActiveSummary
        active={anyActive}
        visibleCount={visibleCount}
        totalCount={inScope.length}
        onReset={() => onChange(NO_NEWS_FILTERS)}
      />
    </View>
  );
}
