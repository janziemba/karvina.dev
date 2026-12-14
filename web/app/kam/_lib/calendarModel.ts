import { addMonths, eventsByDay, isMonthKey, isYmd, lastDayOfMonth, lastEventMonth, monthOf, monthWeeks, overlapsDays } from '@lib/calendar';
import { splitUpcoming, type Filters } from '@lib/filters';
import type { EventRow } from '@lib/types';

export { addMonths, monthOf };

/**
 * What the calendar screen draws, worked out from the events and the URL (`mesic`, `den`) the way the Expo screen
 * (`app/(tabs)/kalendar.tsx`) does inline. Plain data, so the server can send it as props: `days` is a record, not the
 * `Map` that `eventsByDay` returns.
 */
export function buildCalendarModel(
  allEvents: EventRow[],
  filters: Filters,
  query: { mesic?: string; den?: string },
  today: string,
) {
  const currentMonth = monthOf(today);
  const { regular, longRunning, unfilteredRegular, totalCount, visibleCount } = splitUpcoming(
    allEvents,
    { ...filters, dateRange: '' },
    today,
  );

  // The data holds nothing before today, so earlier months would only look empty.
  const maxMonth = lastEventMonth(unfilteredRegular, currentMonth);

  const mesic = query.mesic ?? '';
  const den = query.den ?? '';
  const requested = isMonthKey(mesic) ? mesic : isYmd(den) ? monthOf(den) : currentMonth;
  const month = requested < currentMonth ? currentMonth : requested > maxMonth ? maxMonth : requested;
  const selected =
    isYmd(den) && monthOf(den) === month && den >= today ? den : month === currentMonth ? today : `${month}-01`;

  // The grid also shows the neighbouring months' days at its edges, so look up those too.
  const weeks = monthWeeks(month);
  const first = weeks[0][0];
  const days = Object.fromEntries(eventsByDay(regular, first < today ? today : first, weeks[weeks.length - 1][6]));

  const monthStart = `${month}-01`;
  const monthEnd = lastDayOfMonth(month);
  const monthLongRunning = longRunning.filter((e) => overlapsDays(e, monthStart, monthEnd));

  return {
    today,
    month,
    currentMonth,
    maxMonth,
    selected,
    days: days as Record<string, EventRow[]>,
    monthLongRunning,
    totalCount,
    visibleCount,
  };
}
export type CalendarModel = ReturnType<typeof buildCalendarModel>;
