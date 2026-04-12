export function formatPragueDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('cs-CZ', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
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
  return d.toLocaleDateString('cs-CZ', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Prague',
  });
}

export function formatWhenLine(
  start: string,
  time?: string,
  end?: string,
  isLongRunning?: boolean,
): string {
  const dateStr = formatPragueDate(start);
  if (isLongRunning && end && end !== start) {
    const range = `${dateStr} – ${formatPragueDate(end)}`;
    return time ? `${range} · ${time}` : range;
  }
  return time ? `${dateStr} · ${time}` : dateStr;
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
