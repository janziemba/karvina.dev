'use client';

import type { NewsFilters, NewsItem } from '@lib/news';
import PageHeader from '@/app/_components/PageHeader';
import BriefingPlayer from './BriefingPlayer';
import NewsFilterBar from './NewsFilterBar';

type Props = {
  lastUpdated: string;
  filters: NewsFilters;
  onFiltersChange: (f: NewsFilters) => void;
  /** Articles allowed by the surroundings switch, before the other filters. */
  inScope: NewsItem[];
  visibleCount: number;
};

/**
 * The header of the news page: the shared band with the filters below. The briefing's play button sits opposite the title; its text panel wraps onto a line of its
 * own. It is made from the news, so it belongs to this page (the one behind the password) and nowhere else.
 */
export default function NewsHeader({ lastUpdated, filters, onFiltersChange, inScope, visibleCount }: Props) {
  return (
    <PageHeader
      title="Zprávy z Karviné"
      tagline="Aktuální zprávy z Karviné a okolí z místních zdrojů."
      lastUpdated={lastUpdated}
      aside={<BriefingPlayer />}
    >
      <div className="mt-4" role="region" aria-label="Filtry zpráv">
        <NewsFilterBar filters={filters} onChange={onFiltersChange} inScope={inScope} visibleCount={visibleCount} />
      </div>
    </PageHeader>
  );
}
