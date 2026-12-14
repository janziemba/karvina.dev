'use client';

import { filtersToParams, type Filters } from '@lib/filters';
import PageHeader from '@/app/_components/PageHeader';
import { PATHS } from '@/app/kam/_lib/paths';
import FilterBar from './FilterBar';
import ViewSwitch, { type ViewName } from './ViewSwitch';

type Props = {
  view: ViewName;
  filters: Filters;
  onFiltersChange: (f: Filters) => void;
  totalCount: number;
  visibleCount: number;
  lastUpdated: string;
};

/** The header of the list and the calendar: the shared band with the list/calendar switch opposite the title, and the filters below. */
export default function EventsHeader({ view, filters, onFiltersChange, totalCount, visibleCount, lastUpdated }: Props) {
  return (
    <PageHeader
      title="Kam v Karviné"
      href={PATHS.home}
      tagline="Akce z celé Karviné na jednom místě."
      lastUpdated={lastUpdated}
      aside={
        // The calendar's month is its date filter, so the date range does not travel between the views.
        <ViewSwitch view={view} query={new URLSearchParams(filtersToParams({ ...filters, dateRange: '' })).toString()} />
      }
    >
      <div className="mt-4" role="region" aria-label="Filtry událostí">
        <FilterBar
          filters={filters}
          onChange={onFiltersChange}
          totalCount={totalCount}
          visibleCount={visibleCount}
          hideDates={view === 'kalendar'}
        />
      </div>
    </PageHeader>
  );
}
