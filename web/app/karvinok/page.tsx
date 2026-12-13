import { Suspense } from 'react';
import { fetchUpcomingEvents } from '@lib/events';
import { NO_FILTERS } from '@lib/filters';
import { todayPragueYmd } from '@lib/formatting';
import { DAYS_PER_PAGE, buildListModel, lastUpdatedOf } from '@/app/karvinok/_lib/listModel';
import EventsScreen, { EventsStatic } from '@/app/karvinok/_components/EventsScreen';

// The scraper refreshes the data once a day: the page is rendered at most every five minutes.
export const revalidate = 300;

export default async function EventsPage() {
  const events = await fetchUpcomingEvents();
  const lastUpdated = lastUpdatedOf(events);

  // The filters are in the URL and a cached page cannot read them, so the HTML holds the unfiltered list (first days
  // only, to keep it small); the browser then draws the real screen from `events`.
  const model = buildListModel(events, NO_FILTERS, todayPragueYmd());
  const staticModel = { ...model, dayGroups: model.dayGroups.slice(0, DAYS_PER_PAGE) };

  return (
    <Suspense fallback={<EventsStatic model={staticModel} lastUpdated={lastUpdated} />}>
      <EventsScreen events={events} lastUpdated={lastUpdated} />
    </Suspense>
  );
}
