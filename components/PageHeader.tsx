import { Pressable, Text, View } from 'react-native';
import { Link } from 'expo-router';
import FilterBar from './FilterBar';
import NewsFilterBar from './NewsFilterBar';
import SectionTabs from './SectionTabs';
import ViewSwitch, { type ViewName } from './ViewSwitch';
import { formatUpdatedAt, isFreshUpdate } from '@/lib/formatting';
import { filtersToParams, type Filters } from '@/lib/filters';
import type { NewsFilters, NewsItem } from '@/lib/news';

type EventsProps = {
  section: 'akce';
  view: ViewName;
  filters: Filters;
  onFiltersChange: (f: Filters) => void;
  totalCount: number;
  visibleCount: number;
};

type NewsProps = {
  section: 'zpravy';
  filters: NewsFilters;
  onFiltersChange: (f: NewsFilters) => void;
  /** Articles allowed by the surroundings switch, before the other filters. */
  inScope: NewsItem[];
  visibleCount: number;
};

type Props = { lastUpdated: string } & (EventsProps | NewsProps);

const TAGLINES = {
  akce: 'Akce z celé Karviné na jednom místě.',
  zpravy: 'Zprávy z Karviné a okolí z místních zdrojů.',
} as const;

/**
 * The white band on top of every page: title, freshness and the Akce / Zprávy tabs. The events pages add
 * their list/calendar switch and the filters.
 */
export default function PageHeader(props: Props) {
  const { section, lastUpdated } = props;

  return (
    <View className="w-full border-b border-line bg-surface">
      <View className="w-full max-w-5xl self-center px-4 pb-4 pt-6">
        <View className="flex-row">
          <Link href="/" asChild>
            <Pressable accessibilityRole="link" accessibilityLabel="Kam v Karviné, domů">
              <Text
                accessibilityRole="header"
                aria-level={1}
                className="font-sans-bold text-[32px] leading-9 tracking-tight text-ink"
              >
                Karviňok
              </Text>
            </Pressable>
          </Link>
        </View>
        <Text className="mt-1.5 font-sans text-base text-ink-2">{TAGLINES[section]}</Text>
        {lastUpdated ? (
          <View className="mt-1.5 flex-row items-center gap-2">
            <View
              className={`h-2 w-2 rounded-full ${isFreshUpdate(lastUpdated) ? 'bg-green-600' : 'bg-red-500'}`}
              {...({ 'aria-hidden': true } as object)}
            />
            <Text className="font-sans text-sm text-ink-3">
              Naposledy aktualizováno {formatUpdatedAt(lastUpdated)}
            </Text>
          </View>
        ) : null}

        <View className="mt-3 flex-row items-center justify-between gap-3 border-b border-line">
          <View className="-mb-px">
            <SectionTabs section={section} />
          </View>
          {props.section === 'akce' ? (
            <View className="pb-1.5">
              {/* The calendar's month is its date filter, so the date range does not travel between the views. */}
              <ViewSwitch
                view={props.view}
                query={new URLSearchParams(filtersToParams({ ...props.filters, dateRange: '' })).toString()}
              />
            </View>
          ) : null}
        </View>

        {props.section === 'akce' ? (
          <View
            className="mt-4"
            role="region"
            aria-label="Filtry událostí"
            accessibilityLabel="Filtry událostí"
          >
            <FilterBar
              filters={props.filters}
              onChange={props.onFiltersChange}
              totalCount={props.totalCount}
              visibleCount={props.visibleCount}
              hideDates={props.view === 'kalendar'}
            />
          </View>
        ) : (
          <View className="mt-4" role="region" aria-label="Filtry zpráv" accessibilityLabel="Filtry zpráv">
            <NewsFilterBar
              filters={props.filters}
              onChange={props.onFiltersChange}
              inScope={props.inScope}
              visibleCount={props.visibleCount}
            />
          </View>
        )}
      </View>
    </View>
  );
}
