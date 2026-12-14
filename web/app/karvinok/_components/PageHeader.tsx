'use client';

import Link from 'next/link';
import { formatUpdatedAt, isFreshUpdate } from '@lib/formatting';
import { filtersToParams, type Filters } from '@lib/filters';
import type { NewsFilters, NewsItem } from '@lib/news';
import { PATHS } from '@/app/karvinok/_lib/paths';
import BriefingPlayer from './BriefingPlayer';
import FilterBar from './FilterBar';
import NewsFilterBar from './NewsFilterBar';
import SectionTabs from './SectionTabs';
import ViewSwitch, { type ViewName } from './ViewSwitch';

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

/** The weather page has nothing to filter. */
type WeatherProps = { section: 'pocasi' };

type Props = {
  lastUpdated: string;
  /** How old `lastUpdated` may be and still count as fresh; the default suits the daily event scrape. */
  freshForMs?: number;
} & (EventsProps | NewsProps | WeatherProps);

const TAGLINES = {
  akce: 'Akce z celé Karviné na jednom místě.',
  zpravy: 'Zprávy z Karviné a okolí z místních zdrojů.',
  pocasi: 'Počasí v Karviné: teď, po hodinách i na celý týden.',
} as const;

/**
 * The white band on top of every page: title, freshness and the Akce / Zprávy / Počasí tabs. The events pages
 * add their list/calendar switch and the filters, the news page its filters.
 */
export default function PageHeader(props: Props) {
  const { section, lastUpdated, freshForMs } = props;

  return (
    <div className="w-full border-b border-line bg-surface">
      <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-4">
        {/* The briefing's play button sits opposite the title; its text panel wraps onto a line of its own. It is made from the news, so it is
            on the news page only (the one behind the password); the events and the weather are public. */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-3">
          <h1 className="font-sans-bold text-[32px] leading-9 tracking-tight text-ink">
            <Link href={PATHS.home} aria-label="Kam v Karviné, domů">
              Karviňok
            </Link>
          </h1>
          {section === 'zpravy' ? <BriefingPlayer /> : null}
        </div>
        <p className="mt-1.5 font-sans text-base text-ink-2">{TAGLINES[section]}</p>
        {lastUpdated ? (
          <div className="mt-1.5 flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isFreshUpdate(lastUpdated, new Date(), freshForMs) ? 'bg-green-600' : 'bg-red-500'
              }`}
              aria-hidden="true"
            />
            <p className="font-sans text-sm text-ink-3">Naposledy aktualizováno {formatUpdatedAt(lastUpdated)}</p>
          </div>
        ) : null}

        <div className="mt-3 flex items-center justify-between gap-3 border-b border-line">
          <div className="-mb-px">
            <SectionTabs section={section} />
          </div>
          {props.section === 'akce' ? (
            <div className="pb-1.5">
              {/* The calendar's month is its date filter, so the date range does not travel between the views. */}
              <ViewSwitch
                view={props.view}
                query={new URLSearchParams(filtersToParams({ ...props.filters, dateRange: '' })).toString()}
              />
            </div>
          ) : null}
        </div>

        {props.section === 'akce' ? (
          <div className="mt-4" role="region" aria-label="Filtry událostí">
            <FilterBar
              filters={props.filters}
              onChange={props.onFiltersChange}
              totalCount={props.totalCount}
              visibleCount={props.visibleCount}
              hideDates={props.view === 'kalendar'}
            />
          </div>
        ) : props.section === 'zpravy' ? (
          <div className="mt-4" role="region" aria-label="Filtry zpráv">
            <NewsFilterBar
              filters={props.filters}
              onChange={props.onFiltersChange}
              inScope={props.inScope}
              visibleCount={props.visibleCount}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
