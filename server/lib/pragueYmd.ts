const PRAGUE_TZ = 'Europe/Prague';

export function ymdPragueFromIso(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) {
    return '';
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: PRAGUE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function calendarDaysInclusiveYmd(ymdA: string, ymdB: string): number {
  if (!ymdA || !ymdB) {
    return 0;
  }
  const p = (s: string) => {
    const y = Number(s.slice(0, 4));
    const m = Number(s.slice(5, 7)) - 1;
    const d = Number(s.slice(8, 10));
    return Date.UTC(y, m, d);
  };
  const t0 = p(ymdA);
  const t1 = p(ymdB);
  return Math.round((t1 - t0) / 86400000) + 1;
}
