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

export function ymdPragueFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '9999-12-31';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function dayHeadingPrague(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;

  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const eventYmd = fmt.format(d);
  const todayYmd = fmt.format(new Date());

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

export function formatWhenLine(
  start: string,
  time?: string,
  end?: string,
  isLongRunning?: boolean,
  longWeekday = false,
): string {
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
