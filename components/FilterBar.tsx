import { useState } from 'react';
import { View } from 'react-native';
import type { DateRange, EventCategory, TargetAudience } from '@/lib/types';
import { categoryLabel, categoryIcon, ALL_CATEGORIES } from '@/lib/eventCategory';
import { audienceLabel, audienceIcon, ALL_AUDIENCES } from '@/lib/targetAudience';
import { dateRangeLabel } from '@/lib/dateRange';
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

type Filters = {
  search: string;
  category: EventCategory[];
  targetAudience: TargetAudience[];
  dateRange: DateRange | '';
};

type Props = {
  filters: Filters;
  onChange: (f: Filters) => void;
  totalCount: number;
  visibleCount: number;
  /** The calendar picks the date itself, so it leaves the quick date chips out. */
  hideDates?: boolean;
};

const QUICK_DATES: DateRange[] = ['dnes', 'zitra', 'tento-vikend', 'tento-tyden'];
const QUICK_DATE_LABEL: Partial<Record<DateRange, string>> = { 'tento-vikend': 'Víkend' };

export default function FilterBar({ filters, onChange, totalCount, visibleCount, hideDates }: Props) {
  const secondaryCount =
    (filters.search ? 1 : 0) + filters.category.length + filters.targetAudience.length;
  const anyActive = secondaryCount > 0 || (!hideDates && filters.dateRange !== '');

  // null = follow the filters (open while a category/audience/search is on); a tap pins it either way.
  const [pinnedOpen, setPinnedOpen] = useState<boolean | null>(null);
  const expanded = pinnedOpen ?? secondaryCount > 0;

  const extraDate =
    filters.dateRange && !QUICK_DATES.includes(filters.dateRange) ? filters.dateRange : null;
  const dateChips = hideDates ? [] : extraDate ? [...QUICK_DATES, extraDate] : QUICK_DATES;

  return (
    <View>
      <View
        className="flex-row flex-wrap gap-2"
        role="group"
        aria-label={hideDates ? 'Filtry' : 'Datum'}
        accessibilityLabel={hideDates ? 'Filtry' : 'Datum'}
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

        <FilterToggle count={secondaryCount} expanded={expanded} onPress={() => setPinnedOpen(!expanded)} />
      </View>

      {expanded ? (
        <FilterPanel>
          <SearchField
            value={filters.search}
            onChange={(search) => onChange({ ...filters, search })}
            placeholder="název, místo, kategorie…"
            a11yLabel="Hledat podle názvu, místa, kategorie nebo zdroje"
          />

          <FilterSection label="Kategorie">
            {ALL_CATEGORIES.map((c) => {
              const Icon = categoryIcon(c);
              const active = filters.category.includes(c);
              const label = categoryLabel(c);
              return (
                <Chip
                  key={c}
                  label={label}
                  a11yLabel={`Kategorie: ${label}`}
                  active={active}
                  onPress={() => onChange({ ...filters, category: toggle(filters.category, c) })}
                  icon={(color) => <Icon size={15} color={color} {...HIDDEN} />}
                />
              );
            })}
          </FilterSection>

          <FilterSection label="Pro koho">
            {ALL_AUDIENCES.map((a) => {
              const Icon = audienceIcon(a);
              const active = filters.targetAudience.includes(a);
              const label = audienceLabel(a);
              return (
                <Chip
                  key={a}
                  label={label}
                  a11yLabel={`Cílová skupina: ${label}`}
                  active={active}
                  onPress={() => onChange({ ...filters, targetAudience: toggle(filters.targetAudience, a) })}
                  icon={(color) => <Icon size={15} color={color} {...HIDDEN} />}
                />
              );
            })}
          </FilterSection>
        </FilterPanel>
      ) : null}

      <ActiveSummary
        active={anyActive}
        visibleCount={visibleCount}
        totalCount={totalCount}
        onReset={() => onChange({ search: '', category: [], targetAudience: [], dateRange: '' })}
      />
    </View>
  );
}
