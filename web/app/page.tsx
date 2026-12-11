import { fetchUpcomingEvents } from '@lib/events';
import EventCard from '@/components/EventCard';
import TileGrid from '@/components/TileGrid';

export const revalidate = 300;

/** Stand-in for the list page, which is not part of the pilot: a way into the event pages (and back out of them). */
export default async function PilotIndex() {
  const events = (await fetchUpcomingEvents()).slice(0, 12);
  return (
    <main id="obsah" className="mx-auto w-full max-w-5xl px-4 py-8">
      <h1 className="font-sans-bold text-[28px] leading-8.5 tracking-tight">Pilot: stránka události v Next.js</h1>
      <p className="mt-1 mb-6 font-sans text-sm text-ink-3">Nejbližších {events.length} událostí; seznam a kalendář nejsou součástí pilotu.</p>
      <TileGrid label="Nejbližší události">
        {events.map((e) => (
          <EventCard key={e.id} event={e} />
        ))}
      </TileGrid>
    </main>
  );
}
