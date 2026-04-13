import type { DateRange } from './types';

export const ALL_DATE_RANGES: DateRange[] = [
  'dnes', 'zitra', 'tento-vikend', 'pristi-vikend', 'tento-tyden', 'pristi-tyden',
];

export function dateRangeLabel(r: DateRange): string {
  const m: Record<DateRange, string> = {
    dnes: 'Dnes',
    zitra: 'Zítra',
    'tento-tyden': 'Tento týden',
    'tento-vikend': 'Tento víkend',
    'pristi-tyden': 'Příští týden',
    'pristi-vikend': 'Příští víkend',
  };
  return m[r] ?? r;
}

const pragueYmd = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Prague',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function todayPrague(): string {
  return pragueYmd.format(new Date());
}

function addDays(ymd: string, days: number): string {
  const d = new Date(ymd + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return pragueYmd.format(d);
}

/** Day of week: 1 = Monday … 7 = Sunday (ISO convention). */
function dayOfWeek(ymd: string): number {
  const d = new Date(ymd + 'T12:00:00Z');
  return d.getUTCDay() || 7;
}

/**
 * Returns [startYmd, endYmd] inclusive bounds for a given DateRange,
 * based on the current date in Europe/Prague timezone.
 * Calendar weeks start on Monday.
 */
export function dateRangeBounds(range: DateRange): [string, string] {
  const today = todayPrague();
  switch (range) {
    case 'dnes':
      return [today, today];
    case 'zitra': {
      const tomorrow = addDays(today, 1);
      return [tomorrow, tomorrow];
    }
    case 'tento-vikend': {
      const dow = dayOfWeek(today);
      const saturday = addDays(today, 6 - dow);
      const sunday = addDays(saturday, 1);
      return [saturday, sunday];
    }
    case 'pristi-vikend': {
      const dow = dayOfWeek(today);
      const nextSaturday = addDays(today, 13 - dow);
      const nextSunday = addDays(nextSaturday, 1);
      return [nextSaturday, nextSunday];
    }
    case 'tento-tyden': {
      const dow = dayOfWeek(today);
      const monday = addDays(today, 1 - dow);
      const sunday = addDays(monday, 6);
      return [monday, sunday];
    }
    case 'pristi-tyden': {
      const dow = dayOfWeek(today);
      const nextMonday = addDays(today, 8 - dow);
      const nextSunday = addDays(nextMonday, 6);
      return [nextMonday, nextSunday];
    }
  }
}
