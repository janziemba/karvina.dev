import { useQuery } from '@tanstack/react-query';
import { toError } from './events';
import { todayPragueYmd, ymdPragueFromIso } from './formatting';
import { getSupabase } from './supabase';
import { dayName } from './weather';

/**
 * ČHMÚ's warnings for Karviná, as the scraper stores them: one public JSON object in our own storage (no
 * database table, so no migration). ČHMÚ's open data has no CORS and its file is 1.5 MB, so the browser cannot
 * read it directly. See `server/weather/alerts.ts` for how the file is made.
 */
export const ALERTS_BUCKET = 'weather';
export const ALERTS_OBJECT = 'alerts.json';

/** The scraper runs hourly, so a file older than this means it has been failing for a while. */
export const ALERTS_STALE_MS = 3 * 3_600_000;

export type WeatherAlert = {
  /** "Vysoké teploty", "Silný vítr", "Výhled nebezpečných jevů". */
  event: string;
  /** A warning is in force; an outlook is a preliminary heads-up. */
  kind: 'warning' | 'outlook';
  /** Meteoalarm level: 2 yellow, 3 orange, 4 red. Null for an outlook. */
  level: 2 | 3 | 4 | null;
  /** ISO instants. */
  onset: string;
  expires: string;
  description: string;
  instruction: string;
  /** Where ČHMÚ explains the warning. */
  url: string;
};

export type WeatherAlertsFile = {
  /** When the scraper last read ČHMÚ's file (ISO). */
  fetchedAt: string;
  /** When ČHMÚ issued that file (ISO). */
  sent: string;
  alerts: WeatherAlert[];
};

const INVALID = 'Soubor s výstrahami má neočekávaný tvar.';

function isoOrThrow(v: unknown): string {
  if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw new Error(INVALID);
  return v;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** Checks what came over the network; a file that is not ours must not become "no warnings". */
export function parseAlertsFile(raw: unknown): WeatherAlertsFile {
  if (typeof raw !== 'object' || raw === null) throw new Error(INVALID);
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.alerts)) throw new Error(INVALID);
  const alerts: WeatherAlert[] = r.alerts.map((a) => {
    if (typeof a !== 'object' || a === null) throw new Error(INVALID);
    const x = a as Record<string, unknown>;
    const kind = x.kind === 'outlook' ? 'outlook' : 'warning';
    const level = x.level === 2 || x.level === 3 || x.level === 4 ? x.level : null;
    if (typeof x.event !== 'string' || !x.event) throw new Error(INVALID);
    return {
      event: x.event,
      kind,
      level: kind === 'outlook' ? null : (level ?? 2),
      onset: isoOrThrow(x.onset),
      expires: isoOrThrow(x.expires),
      description: str(x.description),
      instruction: str(x.instruction),
      url: str(x.url),
    };
  });
  return { fetchedAt: isoOrThrow(r.fetchedAt), sent: isoOrThrow(r.sent), alerts };
}

/** What is still in force at `now` (warnings first, the most severe on top, then by start), outlooks last. */
export function activeAlerts(file: WeatherAlertsFile, now: Date = new Date()): WeatherAlert[] {
  const t = now.getTime();
  return file.alerts
    .filter((a) => Date.parse(a.expires) > t)
    .sort(
      (a, b) =>
        (a.kind === 'outlook' ? 1 : 0) - (b.kind === 'outlook' ? 1 : 0) ||
        (b.level ?? 0) - (a.level ?? 0) ||
        Date.parse(a.onset) - Date.parse(b.onset),
    );
}

export function alertsAreStale(file: WeatherAlertsFile, now: Date = new Date()): boolean {
  return now.getTime() - Date.parse(file.fetchedAt) > ALERTS_STALE_MS;
}

/** The colour of a Meteoalarm level, as ČHMÚ names it. */
export function alertLevelName(level: 2 | 3 | 4): string {
  return level === 4 ? 'Červená' : level === 3 ? 'Oranžová' : 'Žlutá';
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' });
}

/**
 * When a warning applies: "dnes do 20:00" once it has started, otherwise "zítra 12:00–20:00" or "úterý 20. 10. celý
 * den"; across several days numeric dates ("od 20. 10. 06:00 do 21. 10. 12:00"), because a weekday after "do" would
 * have to be declined.
 */
export function formatAlertWindow(onset: string, expires: string, now: Date = new Date()): string {
  const today = todayPragueYmd(now);
  const named = (iso: string) => {
    const { name, short } = dayName(ymdPragueFromIso(iso), today);
    return name === 'Dnes' || name === 'Zítra' ? name.toLowerCase() : `${name} ${short}`;
  };
  const date = (iso: string) => dayName(ymdPragueFromIso(iso), today).short;
  const started = Date.parse(onset) <= now.getTime();
  const sameDay = ymdPragueFromIso(onset) === ymdPragueFromIso(expires);

  if (timeOf(onset) === '00:00' && timeOf(expires) === '00:00' && Date.parse(expires) - Date.parse(onset) <= 25 * 3_600_000) {
    return started ? 'dnes celý den' : `${named(onset)} celý den`;
  }
  if (sameDay) return started ? `dnes do ${timeOf(expires)}` : `${named(onset)} ${timeOf(onset)}–${timeOf(expires)}`;
  return started
    ? `do ${date(expires)} ${timeOf(expires)}`
    : `od ${date(onset)} ${timeOf(onset)} do ${date(expires)} ${timeOf(expires)}`;
}

export function alertsUrl(): string {
  return getSupabase().storage.from(ALERTS_BUCKET).getPublicUrl(ALERTS_OBJECT).data.publicUrl;
}

export async function fetchAlerts(signal?: AbortSignal): Promise<WeatherAlertsFile> {
  let res: Response;
  try {
    res = await fetch(alertsUrl(), { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw toError(e as Error);
  }
  // Missing until the scraper has run once; either way the page says it does not know, never "no warnings".
  if (!res.ok) throw new Error(`Výstrahy nejsou k dispozici (${res.status}).`);
  return parseAlertsFile(await res.json());
}

export function useWeatherAlerts() {
  return useQuery({
    queryKey: ['weather-alerts'],
    queryFn: ({ signal }) => fetchAlerts(signal),
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
  });
}
