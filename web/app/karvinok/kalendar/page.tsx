import { Suspense } from 'react';
import { fetchUpcomingEvents } from '@lib/events';
import { NO_FILTERS } from '@lib/filters';
import { todayPragueYmd } from '@lib/formatting';
import { buildCalendarModel } from '@/app/karvinok/_lib/calendarModel';
import { lastUpdatedOf } from '@/app/karvinok/_lib/listModel';
import CalendarScreen, { CalendarStatic } from '@/app/karvinok/_components/CalendarScreen';

// The scraper refreshes the data once a day: the page is rendered at most every five minutes.
export const revalidate = 300;

export default async function CalendarPage() {
  const events = await fetchUpcomingEvents();
  const model = buildCalendarModel(events, NO_FILTERS, {}, todayPragueYmd());

  return (
    <Suspense fallback={<CalendarStatic model={model} lastUpdated={lastUpdatedOf(events)} />}>
      <CalendarScreen events={events} />
    </Suspense>
  );
}
