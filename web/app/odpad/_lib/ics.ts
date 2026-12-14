import { SOURCES } from '../_data/harmonogram';
import { weekdayOf } from './dates';
import { entryLabel, type StreetEntry } from './hledani';
import type { Service } from './sluzby';
import type { Series, Weekday } from './types';

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/**
 * When the schedule was published: the DTSTAMP of every event. A fixed value (not "now") so that downloading the file
 * again gives the very same file, and a calendar that already has the events sees no change.
 */
const PUBLISHED = '20261214T000000Z';

function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** RFC 5545 §3.1: lines are at most 75 octets; the rest goes on the next line behind a space. Czech letters take two octets, so it is bytes that are counted, never splitting one. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const lines: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    const limit = lines.length === 0 ? 75 : 74; // continuation lines start with one space
    if (bytes + size > limit) {
      lines.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  lines.push(current);
  return lines.map((l, i) => (i === 0 ? l : ` ${l}`)).join('\r\n');
}

const compact = (iso: string) => iso.replace(/-/g, '');

function rrule(series: Series): string | null {
  if (!series.until) return null;
  const days = series.days ?? [weekdayOf(series.start) as Weekday];
  return [
    'FREQ=WEEKLY',
    series.everyWeeks && series.everyWeeks > 1 ? `INTERVAL=${series.everyWeeks}` : null,
    `BYDAY=${[...days].sort().map((d) => BYDAY[d]).join(',')}`,
    `UNTIL=${compact(series.until)}`,
  ]
    .filter(Boolean)
    .join(';');
}

function nextDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** The text of one event: what to do, which street it is for, where it comes from. */
function description(service: Service, entry: StreetEntry, series: Series): string {
  const lines = [service.instructions];
  if (series.note) lines.push(series.note + '.');
  if (service.note && service.status === 'ok') lines.push(service.note);
  lines.push('', `Pro: ${entryLabel(entry)}`);
  const source = SOURCES[service.source];
  lines.push(`Zdroj: ${source.title}, TS Karviná (${source.url})`);
  lines.push('Termíny se mohou změnit; aktuální jsou na tsk.cz.');
  return lines.filter((l, i) => l !== '' || i > 0).join('\n');
}

export type CalendarOptions = {
  entry: StreetEntry;
  services: Service[];
  /** A reminder at 18:00 the evening before each collection. */
  reminder: boolean;
};

/**
 * The .ics file for a street and the chosen services. All-day events (a collection is "that day", not at a time), marked as
 * free so they do not block the calendar, with ids made from the street, the service and the first day: saving the file twice replaces the
 * events instead of doubling them. A regular series is one event with a weekly rule ("every Tuesday"), a list of dates is one event per date
 * (clients import a list of dates in one rule unreliably).
 */
export function buildCalendar({ entry, services, reminder }: CalendarOptions): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//karvina.dev//Svoz odpadu 2027//CS',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(`Svoz odpadu 2027: ${entryLabel(entry)}`)}`,
    'X-WR-TIMEZONE:Europe/Prague',
  ];

  for (const service of services) {
    if (service.status !== 'ok') continue;
    for (const series of service.series) {
      const rule = rrule(series);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${entry.id}-${service.id}-${compact(series.start)}@karvina.dev`,
        `DTSTAMP:${PUBLISHED}`,
        `DTSTART;VALUE=DATE:${compact(series.start)}`,
        `DTEND;VALUE=DATE:${compact(nextDay(series.start))}`,
        ...(rule ? [`RRULE:${rule}`] : []),
        `SUMMARY:${escapeText(service.eventTitle)}`,
        `DESCRIPTION:${escapeText(description(service, entry, series))}`,
        'CATEGORIES:Svoz odpadu',
        'TRANSP:TRANSPARENT',
        'STATUS:CONFIRMED',
      );
      if (reminder) {
        lines.push(
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeText(service.eventTitle)}`,
          'TRIGGER:-PT6H', // the event starts at 00:00 of its day, so this is 18:00 the evening before
          'END:VALARM',
        );
      }
      lines.push('END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** File name for the download: ASCII only. */
export function calendarFileName(entry: StreetEntry): string {
  return `svoz-odpadu-2027-${entry.id}.ics`;
}
