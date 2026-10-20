const pragueYmdFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Prague',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatPragueDate(iso: string, longWeekday = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('cs-CZ', {
    weekday: longWeekday ? 'long' : 'short',
    day: 'numeric',
    month: 'numeric',
    timeZone: 'Europe/Prague',
  });
}

/** Calendar day (`YYYY-MM-DD`) in Europe/Prague. Accepts full ISO timestamps and plain `YYYY-MM-DD` days. */
export function ymdPragueFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '9999-12-31';
  return pragueYmdFormat.format(d);
}

/** Today's calendar day (`YYYY-MM-DD`) in Europe/Prague. */
export function todayPragueYmd(now: Date = new Date()): string {
  return pragueYmdFormat.format(now);
}

/** "11. 10. 2026 12:05" in Prague time. */
export function formatUpdatedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Prague',
  });
}

/** The scrape runs once a day, so data older than this means at least one run is missing. */
const FRESH_FOR_MS = 36 * 3_600_000;

/** Whether the last scrape is recent enough to call the list current; `maxAgeMs` is for faster-moving data. */
export function isFreshUpdate(iso: string, now: Date = new Date(), maxAgeMs: number = FRESH_FOR_MS): boolean {
  const t = new Date(iso).getTime();
  return !Number.isNaN(t) && now.getTime() - t < maxAgeMs;
}

const pragueWallClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Prague',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function wallClockParts(ms: number): Record<string, string> {
  const parts: Record<string, string> = {};
  for (const p of pragueWallClock.formatToParts(new Date(ms))) parts[p.type] = p.value;
  return parts;
}

/** The wall clock in Prague as `YYYY-MM-DDTHH:mm`, the shape weather APIs return with `timezone=Europe/Prague`. */
export function pragueLocalNow(now: Date = new Date()): string {
  const p = wallClockParts(now.getTime());
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Prague's offset from UTC, in ms, at the given instant (1 h in winter, 2 h in summer). */
function pragueOffsetMs(utcMs: number): number {
  const p = wallClockParts(utcMs);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return asUtc - Math.floor(utcMs / 60_000) * 60_000;
}

/**
 * A Prague wall-clock time without an offset (`2026-10-18T13:45`) as an ISO instant. `new Date()` would read
 * such a string in the browser's own time zone, so it is converted here instead.
 */
export function pragueLocalToIso(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return '';
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // The offset depends on the instant we are looking for, so settle it in two steps (also right around a DST change).
  const guess = wall - pragueOffsetMs(wall);
  return new Date(wall - pragueOffsetMs(guess)).toISOString();
}

/** "1 akce", "3 akce", "12 akcí". */
export function eventCountLabel(n: number): string {
  if (n === 1) return '1 akce';
  if (n >= 2 && n <= 4) return `${n} akce`;
  return `${n} akcí`;
}

export function dayHeadingPrague(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;

  const eventYmd = pragueYmdFormat.format(d);
  const todayYmd = pragueYmdFormat.format(new Date());

  const diff =
    (new Date(eventYmd + 'T12:00:00Z').getTime() -
      new Date(todayYmd + 'T12:00:00Z').getTime()) /
    86400000;

  const rawDate = d.toLocaleDateString('cs-CZ', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Prague',
  });
  const capitalized = rawDate.charAt(0).toUpperCase() + rawDate.slice(1);

  if (diff === 0) return `Dnes · ${rawDate}`;
  if (diff === 1) return `Zítra · ${rawDate}`;
  if (diff === 2) return `Pozítří · ${rawDate}`;

  const todayDow = new Date(todayYmd + 'T12:00:00Z').getUTCDay() || 7;
  const eventDow = new Date(eventYmd + 'T12:00:00Z').getUTCDay() || 7;
  const TENTO: Record<number, string> = {
    1: 'Toto', 2: 'Toto', 3: 'Tato', 4: 'Tento', 5: 'Tento', 6: 'Tato', 7: 'Tato',
  };
  const PRISTI: Record<number, string> = {
    1: 'Příští', 2: 'Příští', 3: 'Příští', 4: 'Příští', 5: 'Příští', 6: 'Příští', 7: 'Příští',
  };
  const daysToSunday = 7 - todayDow;
  if (diff > 0 && diff <= daysToSunday) {
    return `${TENTO[eventDow]} ${rawDate}`;
  }
  if (diff > daysToSunday && diff <= daysToSunday + 7) {
    return `${PRISTI[eventDow]} ${rawDate}`;
  }
  return capitalized;
}

/** The time to show, or undefined for "no time": sources use 00:00 when they know only the day. */
export function visibleTime(time?: string): string | undefined {
  return !time || time === '00:00' ? undefined : time;
}

export function formatWhenLine(
  start: string,
  rawTime?: string,
  end?: string,
  isLongRunning?: boolean,
  longWeekday = false,
): string {
  const time = visibleTime(rawTime);
  const dateStr = formatPragueDate(start, longWeekday);
  if (isLongRunning && end && end !== start) {
    const range = `${dateStr} – ${formatPragueDate(end, longWeekday)}`;
    return time ? `${range} · ${time}` : range;
  }
  return time ? `${dateStr} · ${time}` : dateStr;
}

export function monthLabelPrague(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const raw = d.toLocaleDateString('cs-CZ', {
    month: 'long',
    timeZone: 'Europe/Prague',
  });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function stripVenueNoise(s: string): string {
  let t = s
    .replace(/\s*NEN[ÍI]\s+AKCE\s+M\u011bDK\s*/gi, ' ')
    .replace(/\s*NEN[ÍI]\s+AKCE\s+MEDK\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  t = t.replace(/^[,;.\s]+|[,;.\s]+$/g, '');
  return t.trim();
}
