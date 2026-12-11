import { splitUpcoming, type Filters } from '@lib/filters';
import { ymdPragueFromIso } from '@lib/formatting';
import type { EventRow } from '@lib/types';

export const DAYS_PER_PAGE = 5;

export type DayGroup = { day: string; events: EventRow[] };

/** Copied from the Expo list screen (`app/(tabs)/index.tsx`), where it is not exported. */
export function groupByDay(events: EventRow[]): DayGroup[] {
  const sorted = [...events].sort((a, b) => {
    const cmp = a.start.localeCompare(b.start);
    if (cmp !== 0) return cmp;
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time) return -1;
    if (b.time) return 1;
    return a.title.localeCompare(b.title, 'cs');
  });

  const map = new Map<string, EventRow[]>();
  for (const ev of sorted) {
    const k = ymdPragueFromIso(ev.start);
    const arr = map.get(k) ?? [];
    arr.push(ev);
    map.set(k, arr);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, evts]) => ({ day, events: evts }));
}

/** Everything the list screen draws, worked out from the events; shared by the server's static copy and the client. */
export function buildListModel(all: EventRow[], filters: Filters, today: string) {
  const { regular, longRunning, totalCount, visibleCount } = splitUpcoming(all, filters, today);
  const dayGroups = groupByDay(regular);
  // `totalDays` stays the real number when the server sends only the first few `dayGroups` for the static copy.
  return { dayGroups, totalDays: dayGroups.length, longRunning, totalCount, visibleCount };
}
export type ListModel = ReturnType<typeof buildListModel>;

export function lastUpdatedOf(events: EventRow[]): string {
  return events.reduce((latest, e) => (e.updatedAt > latest ? e.updatedAt : latest), '');
}
