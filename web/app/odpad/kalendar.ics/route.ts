import { buildCalendar, calendarFileName } from '../_lib/ics';
import { servicesFor } from '../_lib/sluzby';
import { findEntry } from '../_lib/ulice';

/**
 * `/odpad/kalendar.ics?ulice=<id>&sluzby=bio,sklo-rd&pripomenout=1`: the calendar file for a street and the chosen kinds
 * of waste. A plain link to it is the "add to calendar" button: a phone or a Mac opens a file of this type in the
 * Calendar app (and asks to add all the events). Nothing from the query ends up in the file as it is: the street is
 * looked up in our list and the kinds of waste are chosen from ours.
 */
export function GET(request: Request): Response {
  const params = new URL(request.url).searchParams;
  const entry = findEntry(params.get('ulice') ?? '');
  if (!entry) return plain('Neznámá ulice. Vyberte ji na stránce /odpad.', 400);

  const wanted = new Set((params.get('sluzby') ?? '').split(',').filter(Boolean));
  const services = servicesFor(entry).filter((s) => wanted.has(s.id) && s.status === 'ok');
  if (services.length === 0) return plain('Nic k přidání: vyberte aspoň jeden druh odpadu, který se u této ulice sváží.', 400);

  const body = buildCalendar({ entry, services, reminder: params.get('pripomenout') === '1' });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `inline; filename="${calendarFileName(entry)}"`,
      // the same query always gives the same file, and the data change only with a new deployment
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

function plain(text: string, status: number): Response {
  return new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
