import { visibleTime, ymdPragueFromIso } from './formatting';
import type { EventRow } from './types';

/**
 * Month-grid maths on plain `YYYY-MM-DD` days and `YYYY-MM` months. Everything runs in UTC on noon of the
 * day, so the result never depends on the machine's time zone (the app's "today" comes from
 * `todayPragueYmd`).
 */

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Monday first, as in the Czech calendar. */
export const WEEKDAYS_SHORT = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'] as const;
export const WEEKDAYS_LONG = [
  'pondělí',
  'úterý',
  'středa',
  'čtvrtek',
  'pátek',
  'sobota',
  'neděle',
] as const;

function utcNoon(ymd: string): Date {
  return new Date(`${ymd}T12:00:00Z`);
}

function toYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isYmd(v: unknown): v is string {
  if (typeof v !== 'string' || !YMD.test(v)) return false;
  const d = utcNoon(v);
  return !Number.isNaN(d.getTime()) && toYmd(d) === v;
}

export function isMonthKey(v: unknown): v is string {
  return typeof v === 'string' && MONTH.test(v);
}

export function addDays(ymd: string, days: number): string {
  const d = utcNoon(ymd);
  d.setUTCDate(d.getUTCDate() + days);
  return toYmd(d);
}

/** `YYYY-MM` of a `YYYY-MM-DD` day. */
export function monthOf(ymd: string): string {
  return ymd.slice(0, 7);
}

export function addMonths(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function lastDayOfMonth(month: string): string {
  return addDays(`${addMonths(month, 1)}-01`, -1);
}

/** 1 = Monday … 7 = Sunday. */
function isoWeekday(ymd: string): number {
  return utcNoon(ymd).getUTCDay() || 7;
}

/** The weeks that show a month, Monday to Sunday, padded with the neighbouring months' days. */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const last = lastDayOfMonth(month);
  const gridStart = addDays(first, 1 - isoWeekday(first));
  const gridEnd = addDays(last, 7 - isoWeekday(last));

  const weeks: string[][] = [];
  for (let day = gridStart; day <= gridEnd; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  }
  return weeks;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Říjen 2026". */
export function monthTitle(month: string): string {
  return capitalize(
    utcNoon(`${month}-01`).toLocaleDateString('cs-CZ', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  );
}

/** "pátek 16. října" (spoken form for a day button). */
export function dayLabel(ymd: string): string {
  return utcNoon(ymd).toLocaleDateString('cs-CZ', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/** Day of the month without a leading zero. */
export function dayNumber(ymd: string): number {
  return Number(ymd.slice(8, 10));
}

function byTimeThenTitle(a: EventRow, b: EventRow): number {
  const ta = visibleTime(a.time);
  const tb = visibleTime(b.time);
  if (ta && tb) return ta.localeCompare(tb) || a.title.localeCompare(b.title, 'cs');
  if (ta) return -1;
  if (tb) return 1;
  return a.title.localeCompare(b.title, 'cs');
}

/**
 * Events per calendar day within `from`..`to` (inclusive). An event that runs over several days appears
 * on each of them; a day's events are ordered by time, those without a time last.
 */
export function eventsByDay(events: EventRow[], from: string, to: string): Map<string, EventRow[]> {
  const days = new Map<string, EventRow[]>();
  for (const e of events) {
    const first = ymdPragueFromIso(e.start);
    const last = ymdPragueFromIso(e.end || e.start);
    const stop = last < to ? last : to;
    for (let day = first < from ? from : first; day <= stop; day = addDays(day, 1)) {
      const list = days.get(day);
      if (list) list.push(e);
      else days.set(day, [e]);
    }
  }
  for (const list of days.values()) list.sort(byTimeThenTitle);
  return days;
}

/** The latest month in which any of the events still happens, or `fallback` when there are none. */
export function lastEventMonth(events: EventRow[], fallback: string): string {
  let latest = fallback;
  for (const e of events) {
    const m = monthOf(ymdPragueFromIso(e.end || e.start));
    if (isMonthKey(m) && m > latest) latest = m;
  }
  return latest;
}

/** Whether the event is on any day of `from`..`to`. */
export function overlapsDays(e: EventRow, from: string, to: string): boolean {
  return ymdPragueFromIso(e.start) <= to && ymdPragueFromIso(e.end || e.start) >= from;
}
