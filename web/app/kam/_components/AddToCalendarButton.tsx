'use client';

import { useId } from 'react';
import { CalendarPlus } from 'lucide-react';
import { buildIcsEvent, icsFilename } from '@lib/ics';
import type { EventRow } from '@lib/types';

/** Downloads the event as an .ics file. The file is built in the browser, on click, with the shared code in `@lib/ics`. */
export default function AddToCalendarButton({ event, venue }: { event: EventRow; venue: string }) {
  const hintId = useId();

  function download() {
    const ics = buildIcsEvent({
      uid: event.eventId,
      title: event.title,
      description: event.description,
      location: venue || undefined,
      url: event.url,
      startIso: event.start,
      endIso: event.end,
      time: event.time,
      durationMinutes: event.durationMinutes,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = icsFilename(event.title);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <>
      <button
        type="button"
        onClick={download}
        aria-label={`Přidat událost ${event.title} do kalendáře`}
        aria-describedby={hintId}
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-green-700 bg-linear-to-b from-green-600 to-green-700 px-5 active:opacity-90"
      >
        <CalendarPlus size={18} color="#ffffff" aria-hidden="true" />
        <span className="font-sans-semibold text-base text-white">Do kalendáře</span>
      </button>
      <span id={hintId} className="sr-only">
        Stáhne soubor .ics
      </span>
    </>
  );
}
