import {
  WEEKDAY_ACCUSATIVE,
  WEEKDAY_EVERY,
  WEEKDAY_EVERY_OTHER,
  addDays,
  czDay,
  weekdayOf,
} from './dates';
import { SCHEDULE_FIRST_DAY, SCHEDULE_LAST_DAY } from '../_data/harmonogram';
import type { IsoDate, Series, Weekday } from './types';

/**
 * A schedule in words a person says: "každé úterý", "každou druhou středu", "každý poslední čtvrtek v měsíci", not a list
 * of fifty dates. The documents give some schedules as a rule (every Tuesday) and some as a list of dates (twelve of them,
 * one a month); for a list this finds the rule behind it, and says so plainly where the dates break it.
 */

const IN_DAY: Record<Weekday, string> = {
  0: 'v pondělí',
  1: 'v úterý',
  2: 've středu',
  3: 've čtvrtek',
  4: 'v pátek',
  5: 'v sobotu',
  6: 'v neděli',
};
/** "3. úterý", "3. středa": the weekday in the nominative, for "většinou 3. středa v měsíci". */
const NOMINATIVE: Record<Weekday, string> = {
  0: 'pondělí',
  1: 'úterý',
  2: 'středa',
  3: 'čtvrtek',
  4: 'pátek',
  5: 'sobota',
  6: 'neděle',
};
/** "každé 3. úterý", "každou 3. středu", "každý 3. čtvrtek": the article agrees with the weekday. */
const EVERY: Record<Weekday, string> = {
  0: 'každé',
  1: 'každé',
  2: 'každou',
  3: 'každý',
  4: 'každý',
  5: 'každou',
  6: 'každou',
};
const TIMES = ['', 'jednou', 'dvakrát', 'třikrát', 'čtyřikrát'];

function daysInMonth(date: IsoDate): number {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Which weekday of its month a day is (1 = first Tuesday, …), and whether it is the last one. */
function placeInMonth(date: IsoDate): { nth: number; last: boolean } {
  const day = Number(date.slice(8, 10));
  return { nth: Math.ceil(day / 7), last: day + 7 > daysInMonth(date) };
}

const joinDays = (days: IsoDate[]): string => {
  const text = days.map(czDay);
  return text.length > 1 ? `${text.slice(0, -1).join(', ')} a ${text.at(-1)}` : text[0];
};

/**
 * One day a month on the same weekday ("každé 3. úterý v měsíci", "většinou poslední čtvrtek v měsíci, kromě 18. 11."), or
 * null when the days are not that: other than one a month, or on different weekdays.
 */
function describeMonthly(days: IsoDate[]): string | null {
  const weekday = weekdayOf(days[0]);
  const months = new Set(days.map((d) => d.slice(0, 7)));
  if (months.size !== days.length || days.some((d) => weekdayOf(d) !== weekday)) return null;

  // which rule ("the 3rd" or "the last") fits the most months
  const rules = [1, 2, 3, 4, 5, 'last' as const].map((rule) => ({
    rule,
    fits: days.filter((d) => {
      const place = placeInMonth(d);
      return rule === 'last' ? place.last : place.nth === rule;
    }),
  }));
  const best = rules.reduce((a, b) => (b.fits.length > a.fits.length ? b : a));
  const wording = best.rule === 'last' ? `poslední ${NOMINATIVE[weekday]} v měsíci` : `${best.rule}. ${NOMINATIVE[weekday]} v měsíci`;

  if (best.fits.length === days.length) {
    return best.rule === 'last'
      ? `${EVERY[weekday]} poslední ${WEEKDAY_ACCUSATIVE[weekday]} v měsíci`
      : `${EVERY[weekday]} ${best.rule}. ${WEEKDAY_ACCUSATIVE[weekday]} v měsíci`;
  }
  const exceptions = days.filter((d) => !best.fits.includes(d));
  if (best.fits.length >= days.length * 0.75 && exceptions.length <= 3) {
    return `jednou měsíčně ${IN_DAY[weekday]}, většinou ${wording}, kromě ${joinDays(exceptions)}`;
  }

  // no single rule: the two ordinals that fit most months, if together they cover nearly all
  const nths = [1, 2, 3, 4, 5]
    .map((nth) => ({ nth, count: days.filter((d) => placeInMonth(d).nth === nth).length }))
    .sort((a, b) => b.count - a.count);
  if (nths[0].count + nths[1].count >= days.length - 1) {
    const [a, b] = [nths[0].nth, nths[1].nth].sort();
    return `jednou měsíčně ${IN_DAY[weekday]}, obvykle ${a}. nebo ${b}. ${NOMINATIVE[weekday]} v měsíci`;
  }
  return `jednou měsíčně ${IN_DAY[weekday]}`;
}

/** Days given one by one: a few are just named, a monthly list gets its rule. */
function describeDates(days: IsoDate[]): string {
  if (days.length === 1) return czDay(days[0]);
  if (days.length <= 4) return `${TIMES[days.length]} ročně: ${days.map(czDay).join(', ')}`;
  return describeMonthly(days) ?? `${days.length} termínů v roce: ${days.map(czDay).join(', ')}`;
}

function describeRepeat(s: Series & { until: IsoDate }): string {
  const days = s.days ?? [weekdayOf(s.start)];
  const rule =
    days.length > 1
      ? `každé ${days.slice(0, -1).map((d) => WEEKDAY_ACCUSATIVE[d]).join(', ')} a ${WEEKDAY_ACCUSATIVE[days[days.length - 1]]}`
      : (s.everyWeeks ?? 1) === 2
        ? WEEKDAY_EVERY_OTHER[days[0]]
        : WEEKDAY_EVERY[days[0]];
  const wholeYear = s.start <= addDays(SCHEDULE_FIRST_DAY, 6) && s.until >= addDays(SCHEDULE_LAST_DAY, -7);
  return wholeYear ? `${rule} celý rok` : `${rule} od ${czDay(s.start)} do ${czDay(s.until)}`;
}

/**
 * The schedule of a service in words. A repeating rule comes first and the single days that go beside it ("jinak jen …");
 * days given one by one are summed up by their rule where they have one (every 3rd Tuesday, every last Thursday).
 */
export function describeSchedule(series: Series[]): string {
  const repeats = series.filter((s): s is Series & { until: IsoDate } => !!s.until);
  const singles = series.filter((s) => !s.until).map((s) => s.start);
  if (repeats.length === 0) return describeDates(singles);
  const main = repeats.map(describeRepeat).join(', pak ');
  return singles.length ? `${main}; jinak jen ${joinDays(singles)}` : main;
}
