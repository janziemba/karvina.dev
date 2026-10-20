import type { AdminClient } from '../lib/supabase';
import { sleep } from '../lib/concurrency';
import { pragueLocalToIso } from '../../lib/formatting';
import { fetchForecast, type Forecast, type HourForecast } from '../../lib/weather';
import { weatherLabel } from '../../lib/weatherCode';
import {
  ALERTS_BUCKET,
  ALERTS_OBJECT,
  activeAlerts,
  alertLevelName,
  alertsAreStale,
  parseAlertsFile,
} from '../../lib/weatherAlerts';
import { daysBefore } from './schedule';
import { spokenDate } from './spoken';

/** Everything the script writer may draw on. Each part is already a short, plain summary of what the site stores. */
export type BriefingInput = {
  /** The Prague day, `YYYY-MM-DD`. */
  date: string;
  /** The date as it must be said, e.g. "pondělí devatenáctého října". */
  spokenDate: string;
  news: BriefingNews[];
  /** Events of one day, one entry per title (a film's showings are folded into `times`). */
  events: BriefingEvent[];
  /** Exhibitions and other long-running events that are on today. */
  ongoing: BriefingEvent[];
  weather: WeatherSummary;
  /**
   * ČHMÚ warnings in force today; an empty list means "checked, none". Null means the warnings could not be
   * checked (file missing or stale), and the broadcast must then say nothing about them either way.
   */
  warnings: string[] | null;
};

export type BriefingNews = {
  when: 'dnes' | 'včera';
  source: string;
  topic: string;
  title: string;
  perex: string | null;
};

export type BriefingEvent = {
  title: string;
  /** `HH:MM`, earliest first; empty when no time is known. */
  times: string[];
  venue: string | null;
  price: string | null;
  kind: string;
  /** Only for events aimed at a particular group; the adult default is left out. */
  audience: string | null;
  description: string | null;
};

export type WeatherSummary = {
  /** The sky and temperature when the briefing is made, early in the morning. */
  now: { sky: string; temperature: number; feelsLike: number | null };
  today: {
    sky: string;
    lowest: number;
    highest: number;
    rainChancePercent: number | null;
    rainMm: number;
    /** Strongest gusts in m/s. */
    gustsMs: number | null;
  };
  /** Morning, afternoon and evening, so the broadcast can say how the day develops. */
  parts: { name: 'dopoledne' | 'odpoledne' | 'večer'; sky: string; from: number; to: number; rainChancePercent: number | null }[];
};

const NEWS_LIMIT = 30;
const EVENTS_LIMIT = 12;
const ONGOING_LIMIT = 5;
const PEREX_LENGTH = 300;
const DESCRIPTION_LENGTH = 200;

const EVENT_KINDS: Record<string, string> = {
  koncerty: 'koncert',
  divadlo: 'divadlo',
  'predstaveni-show': 'představení',
  kino: 'kino',
  sport: 'sport',
  vystavy: 'výstava',
  'prednasky-besedy': 'přednáška nebo beseda',
  'kurzy-workshopy': 'kurz nebo workshop',
  ostatni: 'akce',
};
const AUDIENCES: Record<string, string> = { deti: 'děti', mladistvi: 'mládež', seniori: 'senioři' };
const NEWS_TOPICS: Record<string, string> = {
  politika: 'politika',
  mesto: 'město',
  doprava: 'doprava',
  krimi: 'krimi a nehody',
  ekonomika: 'ekonomika',
  skolstvi: 'školství',
  zdravi: 'zdraví',
  kultura: 'kultura',
  sport: 'sport',
  ostatni: 'ostatní',
};

function clip(s: string | null, max: number): string | null {
  const t = s?.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/** What the news section would show for "today and yesterday": the city's own news, not the nearby towns', not the monthly magazine. */
export async function collectNews(db: AdminClient, today: string): Promise<BriefingNews[]> {
  const since = pragueLocalToIso(`${daysBefore(today, 1)}T00:00`);
  const todayStart = Date.parse(pragueLocalToIso(`${today}T00:00`));
  const { data, error } = await db
    .from('news')
    .select('title, summary, source_label, category, published_at')
    .neq('source', 'zpravodaj')
    .eq('scope', 'karvina')
    .gte('published_at', since)
    .order('published_at', { ascending: false })
    .limit(NEWS_LIMIT);
  if (error) throw new Error(`Cannot read news: ${error.message}`);

  return data.map((r) => ({
    when: Date.parse(r.published_at) >= todayStart ? 'dnes' : 'včera',
    source: r.source_label,
    topic: NEWS_TOPICS[r.category ?? 'ostatni'] ?? 'ostatní',
    title: r.title,
    perex: clip(r.summary, PEREX_LENGTH),
  }));
}

type EventRow = {
  title: string;
  title_key: string;
  venue: string | null;
  start_time: string | null;
  price: string | null;
  category: string;
  target_audience: string;
  is_long_running: boolean;
  description: string | null;
};

function toBriefingEvent(rows: EventRow[]): BriefingEvent {
  const first = rows[0];
  return {
    title: first.title,
    times: [...new Set(rows.map((r) => r.start_time).filter((t): t is string => Boolean(t)))].sort(),
    venue: first.venue,
    price: first.price,
    kind: EVENT_KINDS[first.category] ?? 'akce',
    audience: AUDIENCES[first.target_audience] ?? null,
    description: clip(first.description, DESCRIPTION_LENGTH),
  };
}

/** Folds rows of the same event (a film's showings) into one entry, ordered by the earliest time; no time comes last. */
export function groupEvents(rows: EventRow[], limit: number): BriefingEvent[] {
  const byTitle = new Map<string, EventRow[]>();
  for (const r of rows) byTitle.set(r.title_key, [...(byTitle.get(r.title_key) ?? []), r]);
  return [...byTitle.values()]
    .map(toBriefingEvent)
    .sort((a, b) => (a.times[0] ?? '99:99').localeCompare(b.times[0] ?? '99:99') || a.title.localeCompare(b.title, 'cs'))
    .slice(0, limit);
}

/** Events on today: those starting today and the ones already running (a festival's second day). */
export async function collectEvents(db: AdminClient, today: string): Promise<{ events: BriefingEvent[]; ongoing: BriefingEvent[] }> {
  const { data, error } = await db
    .from('events')
    .select('title, title_key, venue, start_time, price, category, target_audience, is_long_running, description')
    .lte('start_date', today)
    .gte('last_date', today)
    .limit(500);
  if (error) throw new Error(`Cannot read events: ${error.message}`);

  return {
    events: groupEvents(data.filter((r) => !r.is_long_running), EVENTS_LIMIT),
    ongoing: groupEvents(data.filter((r) => r.is_long_running), ONGOING_LIMIT),
  };
}

const PARTS = [
  { name: 'dopoledne', from: 6, to: 12 },
  { name: 'odpoledne', from: 12, to: 18 },
  { name: 'večer', from: 18, to: 24 },
] as const;

/** The label that most hours of a stretch share; on a tie the later hour wins, so a clearing sky is not hidden. */
function dominantSky(hours: HourForecast[]): string {
  const counts = new Map<string, number>();
  for (const h of hours) {
    const label = weatherLabel(h.weatherCode);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()].reduce((best, e) => (e[1] >= best[1] ? e : best))[0];
}

/** Today from an Open-Meteo forecast, as numbers already rounded and words already chosen, so the model only has to phrase them. */
export function summariseWeather(forecast: Forecast, today: string): WeatherSummary {
  const day = forecast.daily.find((d) => d.date === today);
  if (!day) throw new Error(`The forecast has no entry for ${today}.`);
  const hoursOfToday = forecast.hourly.filter((h) => h.time.startsWith(today));
  const hourOf = (h: HourForecast) => Number(h.time.slice(11, 13));

  const parts = PARTS.flatMap(({ name, from, to }) => {
    const hours = hoursOfToday.filter((h) => hourOf(h) >= from && hourOf(h) < to);
    if (hours.length === 0) return [];
    const temps = hours.map((h) => h.temperature);
    const chances = hours.map((h) => h.precipitationProbability).filter((p): p is number => p !== null);
    return [
      {
        name,
        sky: dominantSky(hours),
        from: Math.round(Math.min(...temps)),
        to: Math.round(Math.max(...temps)),
        rainChancePercent: chances.length ? Math.max(...chances) : null,
      },
    ];
  });

  return {
    now: {
      sky: weatherLabel(forecast.current.weatherCode),
      temperature: Math.round(forecast.current.temperature),
      feelsLike: forecast.current.apparentTemperature === null ? null : Math.round(forecast.current.apparentTemperature),
    },
    today: {
      sky: weatherLabel(day.weatherCode),
      lowest: Math.round(day.temperatureMin),
      highest: Math.round(day.temperatureMax),
      rainChancePercent: day.precipitationProbabilityMax,
      rainMm: Math.round(day.precipitationSum * 10) / 10,
      gustsMs: day.windGustsMax === null ? null : Math.round(day.windGustsMax),
    },
    parts,
  };
}

/** Open-Meteo answers a 503 now and then; a second or third try a few seconds later almost always works. */
export async function fetchForecastWithRetry(attempts = 3, pauseMs = 3_000): Promise<Forecast> {
  let last: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fetchForecast(AbortSignal.timeout(30_000));
    } catch (e) {
      last = e;
      if (attempt < attempts) await sleep(pauseMs * attempt);
    }
  }
  throw last;
}

/** The warnings in force now, or null when the stored file is missing, unreadable or too old to say anything. */
export async function collectWarnings(storage: AdminClient['storage'], now: Date): Promise<string[] | null> {
  const { data, error } = await storage.from(ALERTS_BUCKET).download(ALERTS_OBJECT);
  if (error || !data) return null;
  try {
    const file = parseAlertsFile(JSON.parse(await data.text()));
    if (alertsAreStale(file, now)) return null;
    return activeAlerts(file, now)
      .filter((a) => a.kind === 'warning' && a.level !== null)
      .map((a) => `${a.event} (${alertLevelName(a.level as 2 | 3 | 4).toLowerCase()} výstraha)`);
  } catch {
    return null;
  }
}

/** Reads the database, the stored warnings and the forecast for one day. A missing forecast fails the run: there is no broadcast without weather. */
export async function collectBriefingInput(db: AdminClient, today: string, now: Date = new Date()): Promise<BriefingInput> {
  const [news, eventLists, forecast, warnings] = await Promise.all([
    collectNews(db, today),
    collectEvents(db, today),
    fetchForecastWithRetry(),
    collectWarnings(db.storage, now),
  ]);
  return {
    date: today,
    spokenDate: spokenDate(today),
    news,
    events: eventLists.events,
    ongoing: eventLists.ongoing,
    weather: summariseWeather(forecast, today),
    warnings,
  };
}
