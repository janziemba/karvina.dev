import { dayHeadingPrague, eventCountLabel } from '@lib/formatting';
import type { EventRow } from '@lib/types';
import EventCard from './EventCard';
import TileGrid from '@/app/_components/TileGrid';

export default function DaySection({
  dayIso,
  events,
  onOpenEvent,
}: {
  dayIso: string;
  events: EventRow[];
  onOpenEvent?: () => void;
}) {
  const heading = dayHeadingPrague(dayIso);
  const isToday = heading.startsWith('Dnes · ');
  // Today reads "Dnes v Karviné · čtvrtek 15. října"; "Dnes" is drawn as the red marker.
  const spoken = isToday ? heading.replace(/^Dnes · /, 'Dnes v Karviné · ') : heading;
  // A non-breaking space keeps "15. října" on one line, as Czech typesetting does.
  const shown = (isToday ? heading.replace(/^Dnes · /, 'v Karviné · ') : heading).replace(/(\d+\.) /g, '$1 ');

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        {isToday ? (
          // One element: a nested span would sit in a line box with the inherited line height and make the pill taller.
          <span
            className="rounded-full bg-linear-to-b from-red-500 to-red-600 px-2.5 py-1 font-sans-bold text-sm leading-4 text-white"
            aria-hidden="true"
          >
            Dnes
          </span>
        ) : null}
        <h2 className="min-w-0 flex-1 font-sans-bold text-xl leading-7 text-ink" aria-label={spoken}>
          {shown}
        </h2>
        {events.length > 0 ? <p className="font-sans text-sm text-ink-3">{eventCountLabel(events.length)}</p> : null}
      </div>
      {events.length > 0 ? (
        <TileGrid label={`Události ${heading}`}>
          {events.map((e) => (
            <EventCard key={e.id} event={e} onOpen={onOpenEvent} />
          ))}
        </TileGrid>
      ) : (
        <p className="font-sans text-base text-ink-2">Na tento den zatím nic nemáme.</p>
      )}
    </section>
  );
}
