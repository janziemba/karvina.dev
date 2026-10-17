import { categoryLabel } from './eventCategory';
import { dateRangeBounds } from './dateRange';
import { ymdPragueFromIso } from './formatting';
import { audienceLabel } from './targetAudience';
import {
  isDateRange,
  isEventCategory,
  isTargetAudience,
  type DateRange,
  type EventCategory,
  type EventRow,
  type TargetAudience,
} from './types';

export type Filters = {
  search: string;
  /** Several can be on at once: an event matches when it has any of them. */
  category: EventCategory[];
  targetAudience: TargetAudience[];
  dateRange: DateRange | '';
};

export const NO_FILTERS: Filters = { search: '', category: [], targetAudience: [], dateRange: '' };

/** Filters live in the URL (`hledat`, `kategorie`, `cilovka`, `datum`) so a filtered view can be linked. */
export function filtersFromParams(params: Record<string, string | string[]>): Filters {
  const str = (key: string) => {
    const v = params[key];
    return typeof v === 'string' ? v : '';
  };
  const list = <T extends string>(key: string, guard: (v: string) => v is T): T[] => [
    ...new Set(str(key).split(',').filter(guard)),
  ];
  const datum = str('datum');
  return {
    search: str('hledat'),
    category: list('kategorie', isEventCategory),
    targetAudience: list('cilovka', isTargetAudience),
    dateRange: isDateRange(datum) ? datum : '',
  };
}

export function filtersToParams(f: Filters): Record<string, string> {
  const p: Record<string, string> = {};
  if (f.search) p.hledat = f.search;
  if (f.category.length) p.kategorie = f.category.join(',');
  if (f.targetAudience.length) p.cilovka = f.targetAudience.join(',');
  if (f.dateRange) p.datum = f.dateRange;
  return p;
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function applyFilters(events: EventRow[], filters: Filters): EventRow[] {
  const q = normalize(filters.search.trim());

  let startBound: string | undefined;
  let endBound: string | undefined;
  if (filters.dateRange) {
    [startBound, endBound] = dateRangeBounds(filters.dateRange);
  }

  return events.filter((e) => {
    if (filters.category.length && !filters.category.includes(e.category)) return false;
    if (filters.targetAudience.length && !filters.targetAudience.includes(e.targetAudience)) return false;
    if (startBound && endBound) {
      const eventDay = ymdPragueFromIso(e.start);
      if (eventDay < startBound || eventDay > endBound) return false;
    }
    if (q) {
      const hay = normalize(
        `${e.title} ${e.description ?? ''} ${e.venue ?? ''} ${e.sourceLabel} ${categoryLabel(e.category)} ${audienceLabel(e.targetAudience)}`,
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function isNotPast(e: EventRow, today: string): boolean {
  return ymdPragueFromIso(e.end || e.start) >= today;
}

/**
 * Splits what has not finished yet into regular and long-running events and applies the filters.
 * `unfiltered*` are the same two groups before filtering (the calendar needs them to know how far ahead
 * there is anything at all).
 */
export function splitUpcoming(allEvents: EventRow[], filters: Filters, today: string) {
  const current = allEvents.filter((e) => isNotPast(e, today));
  const unfilteredRegular = current.filter((e) => !e.isLongRunning);
  const unfilteredLongRunning = current.filter((e) => e.isLongRunning);
  const regular = applyFilters(unfilteredRegular, filters);
  const longRunning = applyFilters(unfilteredLongRunning, filters);
  return {
    regular,
    longRunning,
    unfilteredRegular,
    totalCount: current.length,
    visibleCount: regular.length + longRunning.length,
  };
}
