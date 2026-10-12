function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toIcsLocal(date: Date): string {
  return (
    date.getUTCFullYear().toString() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds())
  );
}

function toIcsUtc(date: Date): string {
  return toIcsLocal(date) + 'Z';
}

function toIcsDate(date: Date): string {
  return (
    date.getUTCFullYear().toString() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate())
  );
}

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '');
}

function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let rest = line;
  parts.push(rest.slice(0, 75));
  rest = rest.slice(75);
  while (rest.length > 0) {
    parts.push(' ' + rest.slice(0, 74));
    rest = rest.slice(74);
  }
  return parts.join('\r\n');
}

const PRAGUE_VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Prague',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
].join('\r\n');

export type IcsEventInput = {
  uid: string;
  title: string;
  description?: string;
  location?: string;
  url?: string;
  startIso: string;
  endIso?: string;
  time?: string;
  durationMinutes?: number;
};

export function buildIcsEvent(ev: IcsEventInput): string {
  const start = new Date(ev.startIso);
  const hasTime = Boolean(ev.time);
  let dtStartLine: string;
  let dtEndLine: string;
  let includeTz = false;

  if (hasTime && ev.time) {
    const [hh, mm] = ev.time.split(':').map(Number);
    const y = start.getUTCFullYear();
    const mo = start.getUTCMonth();
    const d = start.getUTCDate();
    const localStart = new Date(Date.UTC(y, mo, d, hh, mm, 0));
    const duration = ev.durationMinutes ?? 120;
    const localEnd = new Date(localStart.getTime() + duration * 60_000);
    dtStartLine = `DTSTART;TZID=Europe/Prague:${toIcsLocal(localStart)}`;
    dtEndLine = `DTEND;TZID=Europe/Prague:${toIcsLocal(localEnd)}`;
    includeTz = true;
  } else {
    const endDate = ev.endIso ? new Date(ev.endIso) : new Date(start);
    const endPlusOne = new Date(endDate);
    endPlusOne.setUTCDate(endPlusOne.getUTCDate() + 1);
    dtStartLine = `DTSTART;VALUE=DATE:${toIcsDate(start)}`;
    dtEndLine = `DTEND;VALUE=DATE:${toIcsDate(endPlusOne)}`;
  }

  const now = toIcsUtc(new Date());
  const parts = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//kamvkarvine//CS',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  if (includeTz) parts.push(PRAGUE_VTIMEZONE);
  parts.push(
    'BEGIN:VEVENT',
    `UID:${ev.uid}@kamvkarvine.cz`,
    `DTSTAMP:${now}`,
    dtStartLine,
    dtEndLine,
    foldLine(`SUMMARY:${escapeIcsText(ev.title)}`),
  );
  if (ev.description) parts.push(foldLine(`DESCRIPTION:${escapeIcsText(ev.description)}`));
  if (ev.location) parts.push(foldLine(`LOCATION:${escapeIcsText(ev.location)}`));
  // URL is a URI value, not TEXT: commas and semicolons must not be backslash-escaped.
  if (ev.url) parts.push(foldLine(`URL:${ev.url}`));
  parts.push('END:VEVENT', 'END:VCALENDAR');

  // RFC 5545: every content line, including the last, ends with CRLF.
  return `${parts.join('\r\n')}\r\n`;
}

export function icsFilename(title: string): string {
  const safe = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${safe || 'event'}.ics`;
}
