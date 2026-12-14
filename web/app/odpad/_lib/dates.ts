import type { IsoDate, Series, Weekday } from './types';

const DAY_MS = 86_400_000;

function parse(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function format(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Monday = 0 … Sunday = 6. */
export function weekdayOf(date: IsoDate): Weekday {
  return ((new Date(parse(date)).getUTCDay() + 6) % 7) as Weekday;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return format(parse(date) + days * DAY_MS);
}

/** Days from `a` to `b` (negative when `b` is earlier). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((parse(b) - parse(a)) / DAY_MS);
}

/** "28.3." or "28. 3." → `2027-03-28`. The documents write dates this way; the year is the year of the schedule. */
export function dayMonth(text: string, year: number): IsoDate {
  const match = /^(\d{1,2})\.\s*(\d{1,2})\.?$/.exec(text.trim());
  if (!match) throw new Error(`Datum "${text}" nemá tvar d.m.`);
  const iso = `${year}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  if (format(parse(iso)) !== iso) throw new Error(`Datum "${text}" není v roce ${year}`);
  return iso;
}

/** Every day of a series, oldest first. */
export function expand(series: Series): IsoDate[] {
  if (!series.until) return [series.start];
  const every = series.everyWeeks ?? 1;
  const days = [...(series.days ?? [weekdayOf(series.start)])].sort();
  const monday = addDays(series.start, -weekdayOf(series.start));
  const out: IsoDate[] = [];
  for (let week = 0; ; week += every) {
    const weekStart = addDays(monday, week * 7);
    if (weekStart > series.until) break;
    for (const day of days) {
      const date = addDays(weekStart, day);
      if (date >= series.start && date <= series.until) out.push(date);
    }
  }
  return out;
}

/** Every day of several series, oldest first, without repeats. */
export function expandAll(series: Series[]): IsoDate[] {
  return [...new Set(series.flatMap(expand))].sort();
}

/** The same weekday from `from` to `until`, every `everyWeeks` weeks. */
export function weeklySeries(from: IsoDate, until: IsoDate, everyWeeks = 1, days?: Weekday[]): Series {
  return { start: from, until, ...(everyWeeks > 1 ? { everyWeeks } : {}), ...(days ? { days } : {}) };
}

/**
 * Turns a list of days into the fewest series that say the same: a run of at least `MIN_RUN` days that are exactly 7 (or
 * 14) days apart becomes one repeating series, everything else stays a single day. A schedule that the document gives
 * as a list of dates therefore reaches the calendar as dates, and one it gives as "every Tuesday" as one weekly event.
 * `notes` puts a line on the single days it names.
 */
const MIN_RUN = 4;
export function compress(days: IsoDate[], notes: Record<IsoDate, string> = {}): Series[] {
  const sorted = [...new Set(days)].sort();
  const out: Series[] = [];
  let i = 0;
  while (i < sorted.length) {
    let best = { end: i, every: 0 };
    for (const every of [1, 2]) {
      let j = i;
      while (j + 1 < sorted.length && daysBetween(sorted[j], sorted[j + 1]) === 7 * every) j += 1;
      if (j - i + 1 >= MIN_RUN && j > best.end) best = { end: j, every };
    }
    if (best.every) {
      out.push(weeklySeries(sorted[i], sorted[best.end], best.every));
      i = best.end + 1;
    } else {
      out.push({ start: sorted[i], ...(notes[sorted[i]] ? { note: notes[sorted[i]] } : {}) });
      i += 1;
    }
  }
  return out;
}

/** First and last day of the given weekday in `year`. */
export function firstWeekdayOfYear(year: number, weekday: Weekday): IsoDate {
  for (let day = 1; day <= 7; day += 1) {
    const date = `${year}-01-0${day}`;
    if (weekdayOf(date) === weekday) return date;
  }
  throw new Error('unreachable');
}
export function lastWeekdayOfYear(year: number, weekday: Weekday): IsoDate {
  for (let day = 31; day >= 25; day -= 1) {
    const date = `${year}-12-${day}`;
    if (weekdayOf(date) === weekday) return date;
  }
  throw new Error('unreachable');
}

const WEEKDAY_SHORT = ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne'];
export const WEEKDAY_EVERY: Record<Weekday, string> = {
  0: 'každé pondělí',
  1: 'každé úterý',
  2: 'každou středu',
  3: 'každý čtvrtek',
  4: 'každý pátek',
  5: 'každou sobotu',
  6: 'každou neděli',
};

export const WEEKDAY_EVERY_OTHER: Record<Weekday, string> = {
  0: 'každé druhé pondělí',
  1: 'každé druhé úterý',
  2: 'každou druhou středu',
  3: 'každý druhý čtvrtek',
  4: 'každý druhý pátek',
  5: 'každou druhou sobotu',
  6: 'každou druhou neděli',
};
/** Weekday names in the accusative, for "každé pondělí, středu a pátek". */
export const WEEKDAY_ACCUSATIVE: Record<Weekday, string> = {
  0: 'pondělí',
  1: 'úterý',
  2: 'středu',
  3: 'čtvrtek',
  4: 'pátek',
  5: 'sobotu',
  6: 'neděli',
};

/** "út 5. 1." */
export function czDate(date: IsoDate, withYear = false): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${WEEKDAY_SHORT[weekdayOf(date)]} ${d}. ${m}.${withYear ? ` ${y}` : ''}`;
}

/** "5. 1." */
export function czDay(date: IsoDate): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d}. ${m}.`;
}

/** First day of the series (or its day) that is `today` or later, or null when it is all over. */
export function nextDay(series: Series[], today: IsoDate): IsoDate | null {
  return expandAll(series).find((d) => d >= today) ?? null;
}
