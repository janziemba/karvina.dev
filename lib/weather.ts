import { useQuery } from '@tanstack/react-query';
import { toError } from './events';
import { pragueLocalToIso } from './formatting';
import { isSnowCode } from './weatherCode';

/**
 * The centre of Karviná. Four decimals at most (MET Norway rejects more); Open-Meteo snaps it to its own
 * grid anyway (49.857, 18.564 at 241 m).
 */
export const KARVINA = { lat: 49.854, lon: 18.543 } as const;

const FORECAST_API = 'https://api.open-meteo.com/v1/forecast';
const AIR_QUALITY_API = 'https://air-quality-api.open-meteo.com/v1/air-quality';

/** The current quarter hour plus the two hours after it; the rain nowcast looks at these. */
const NOWCAST_STEPS = 9;
/** Per 15 minutes, below this a step counts as dry (drizzle that barely wets the ground). */
const WET_MM = 0.1;

/** The page polls every 15 minutes, so a forecast older than this means the polling has been failing. */
export const WEATHER_FRESH_MS = 2 * 3_600_000;

// Times from the API are Europe/Prague wall-clock strings without an offset ("2026-10-18T13:45"). They compare
// correctly as strings, but must never go through `new Date()` (the browser would read them in its own zone);
// use `pragueLocalToIso` for an instant.

export type CurrentWeather = {
  /** Prague wall clock, `YYYY-MM-DDTHH:mm`. */
  time: string;
  temperature: number;
  apparentTemperature: number | null;
  humidity: number | null;
  isDay: boolean;
  weatherCode: number;
  /** mm over the last 15 minutes. */
  precipitation: number;
  /** m/s. */
  windSpeed: number | null;
  windGusts: number | null;
  /** Degrees the wind blows from. */
  windDirection: number | null;
  /** hPa at sea level. */
  pressure: number | null;
};

export type HourForecast = {
  /** Prague wall clock, `YYYY-MM-DDTHH:mm`. */
  time: string;
  temperature: number;
  /** Percent, or null when the model gives none. */
  precipitationProbability: number | null;
  precipitation: number;
  weatherCode: number;
  windSpeed: number | null;
  isDay: boolean;
};

export type DayForecast = {
  /** `YYYY-MM-DD`. */
  date: string;
  weatherCode: number;
  temperatureMax: number;
  temperatureMin: number;
  precipitationSum: number;
  precipitationProbabilityMax: number | null;
  windGustsMax: number | null;
  /** `HH:mm`. */
  sunrise: string;
  sunset: string;
  uvIndexMax: number | null;
};

export type NowcastStep = {
  /** End of the 15-minute step, Prague wall clock. */
  time: string;
  /** mm that fell in the 15 minutes up to `time`. */
  precipitation: number;
  weatherCode: number;
};

export type Forecast = {
  /** ISO instant of the model data behind `current`. */
  updatedAt: string;
  current: CurrentWeather;
  hourly: HourForecast[];
  daily: DayForecast[];
  nowcast: NowcastStep[];
};

export type AirQuality = {
  /** ISO instant. */
  updatedAt: string;
  /** European Air Quality Index. */
  aqi: number | null;
  /** µg/m³. */
  pm10: number | null;
  pm25: number | null;
  /** The highest index over the next 24 hours. */
  peakNext24h: number | null;
};

export function forecastUrl(): string {
  const params = new URLSearchParams({
    latitude: String(KARVINA.lat),
    longitude: String(KARVINA.lon),
    timezone: 'Europe/Prague',
    forecast_days: '7',
    wind_speed_unit: 'ms',
    current: [
      'temperature_2m',
      'apparent_temperature',
      'relative_humidity_2m',
      'is_day',
      'weather_code',
      'precipitation',
      'wind_speed_10m',
      'wind_gusts_10m',
      'wind_direction_10m',
      'pressure_msl',
    ].join(','),
    hourly: [
      'temperature_2m',
      'precipitation_probability',
      'precipitation',
      'weather_code',
      'wind_speed_10m',
      'is_day',
    ].join(','),
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'precipitation_probability_max',
      'wind_gusts_10m_max',
      'sunrise',
      'sunset',
      'uv_index_max',
    ].join(','),
    minutely_15: 'precipitation,weather_code',
    forecast_minutely_15: String(NOWCAST_STEPS),
  });
  return `${FORECAST_API}?${params}`;
}

export function airQualityUrl(): string {
  const params = new URLSearchParams({
    latitude: String(KARVINA.lat),
    longitude: String(KARVINA.lon),
    timezone: 'Europe/Prague',
    forecast_days: '2',
    current: 'european_aqi,pm10,pm2_5',
    hourly: 'european_aqi',
  });
  return `${AIR_QUALITY_API}?${params}`;
}

const INVALID = 'Předpověď má neočekávaný tvar.';

type Obj = Record<string, unknown>;

function obj(v: unknown): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(INVALID);
  return v as Obj;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v ? v : null;
}

/** A column of an Open-Meteo table: an array as long as the table's `time` column. */
function column(table: Obj, name: string, length: number): unknown[] {
  const c = table[name];
  return Array.isArray(c) && c.length === length ? c : new Array(length).fill(null);
}

function times(table: Obj): string[] {
  const t = table.time;
  if (!Array.isArray(t) || !t.every((x) => typeof x === 'string')) throw new Error(INVALID);
  return t as string[];
}

/** Turns the API's column-per-variable JSON into rows; rows without their main value are dropped. */
export function parseForecast(raw: unknown): Forecast {
  const root = obj(raw);
  const cur = obj(root.current);
  const time = text(cur.time);
  const temperature = num(cur.temperature_2m);
  if (!time || temperature === null) throw new Error(INVALID);

  const current: CurrentWeather = {
    time,
    temperature,
    apparentTemperature: num(cur.apparent_temperature),
    humidity: num(cur.relative_humidity_2m),
    isDay: cur.is_day !== 0,
    weatherCode: num(cur.weather_code) ?? -1,
    precipitation: num(cur.precipitation) ?? 0,
    windSpeed: num(cur.wind_speed_10m),
    windGusts: num(cur.wind_gusts_10m),
    windDirection: num(cur.wind_direction_10m),
    pressure: num(cur.pressure_msl),
  };

  const h = obj(root.hourly);
  const ht = times(h);
  const hTemp = column(h, 'temperature_2m', ht.length);
  const hProb = column(h, 'precipitation_probability', ht.length);
  const hPrec = column(h, 'precipitation', ht.length);
  const hCode = column(h, 'weather_code', ht.length);
  const hWind = column(h, 'wind_speed_10m', ht.length);
  const hDay = column(h, 'is_day', ht.length);
  const hourly: HourForecast[] = [];
  ht.forEach((t, i) => {
    const temp = num(hTemp[i]);
    if (temp === null) return;
    hourly.push({
      time: t,
      temperature: temp,
      precipitationProbability: num(hProb[i]),
      precipitation: num(hPrec[i]) ?? 0,
      weatherCode: num(hCode[i]) ?? -1,
      windSpeed: num(hWind[i]),
      isDay: hDay[i] !== 0,
    });
  });

  const d = obj(root.daily);
  const dt = times(d);
  const dCode = column(d, 'weather_code', dt.length);
  const dMax = column(d, 'temperature_2m_max', dt.length);
  const dMin = column(d, 'temperature_2m_min', dt.length);
  const dSum = column(d, 'precipitation_sum', dt.length);
  const dProb = column(d, 'precipitation_probability_max', dt.length);
  const dGust = column(d, 'wind_gusts_10m_max', dt.length);
  const dRise = column(d, 'sunrise', dt.length);
  const dSet = column(d, 'sunset', dt.length);
  const dUv = column(d, 'uv_index_max', dt.length);
  const daily: DayForecast[] = [];
  dt.forEach((date, i) => {
    const max = num(dMax[i]);
    const min = num(dMin[i]);
    if (max === null || min === null) return;
    daily.push({
      date,
      weatherCode: num(dCode[i]) ?? -1,
      temperatureMax: max,
      temperatureMin: min,
      precipitationSum: num(dSum[i]) ?? 0,
      precipitationProbabilityMax: num(dProb[i]),
      windGustsMax: num(dGust[i]),
      sunrise: (text(dRise[i]) ?? '').slice(11, 16),
      sunset: (text(dSet[i]) ?? '').slice(11, 16),
      uvIndexMax: num(dUv[i]),
    });
  });

  // The nowcast is optional: a response without it still makes a forecast.
  const nowcast: NowcastStep[] = [];
  if (root.minutely_15 && typeof root.minutely_15 === 'object') {
    const m = obj(root.minutely_15);
    const mt = times(m);
    const mPrec = column(m, 'precipitation', mt.length);
    const mCode = column(m, 'weather_code', mt.length);
    mt.forEach((t, i) => {
      const precipitation = num(mPrec[i]);
      if (precipitation !== null) nowcast.push({ time: t, precipitation, weatherCode: num(mCode[i]) ?? -1 });
    });
  }

  if (!hourly.length || !daily.length) throw new Error(INVALID);
  return { updatedAt: pragueLocalToIso(time), current, hourly, daily, nowcast };
}

export function parseAirQuality(raw: unknown): AirQuality {
  const root = obj(raw);
  const cur = obj(root.current);
  const time = text(cur.time);
  if (!time) throw new Error(INVALID);
  const aqi = num(cur.european_aqi);

  let peakNext24h: number | null = null;
  if (root.hourly && typeof root.hourly === 'object') {
    const h = obj(root.hourly);
    const ht = times(h);
    const values = column(h, 'european_aqi', ht.length);
    const from = time.slice(0, 13);
    let seen = 0;
    ht.forEach((t, i) => {
      const v = num(values[i]);
      if (t.slice(0, 13) < from || seen >= 24 || v === null) return;
      seen += 1;
      peakNext24h = peakNext24h === null ? v : Math.max(peakNext24h, v);
    });
  }

  return {
    updatedAt: pragueLocalToIso(time),
    aqi,
    pm10: num(cur.pm10),
    pm25: num(cur.pm2_5),
    peakNext24h,
  };
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw toError(e as Error);
  }
  if (!res.ok) throw new Error(`Server počasí odpověděl chybou ${res.status}.`);
  return res.json();
}

export async function fetchForecast(signal?: AbortSignal): Promise<Forecast> {
  return parseForecast(await getJson(forecastUrl(), signal));
}

export async function fetchAirQuality(signal?: AbortSignal): Promise<AirQuality> {
  return parseAirQuality(await getJson(airQualityUrl(), signal));
}

/** The model refreshes every few hours and the nowcast every 15 minutes, so a quarter-hourly poll is plenty. */
export function useWeather() {
  return useQuery({
    queryKey: ['weather'],
    queryFn: ({ signal }) => fetchForecast(signal),
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
  });
}

/** Separate from the forecast, so a failing air-quality service does not blank the page. */
export function useAirQuality() {
  return useQuery({
    queryKey: ['air-quality'],
    queryFn: ({ signal }) => fetchAirQuality(signal),
    staleTime: 30 * 60_000,
    refetchInterval: 30 * 60_000,
  });
}

/** Whole minutes from one Prague wall-clock time to another; DST changes inside a two-hour window are ignored. */
export function minutesBetween(fromLocal: string, toLocal: string): number {
  const ms = (s: string) => Date.parse(`${s.slice(0, 16)}:00Z`);
  return Math.round((ms(toLocal) - ms(fromLocal)) / 60_000);
}

/** The next `count` hours, starting with the hour that contains `nowLocal`. */
export function hoursFrom(hourly: HourForecast[], nowLocal: string, count: number): HourForecast[] {
  const hour = nowLocal.slice(0, 13);
  return hourly.filter((h) => h.time.slice(0, 13) >= hour).slice(0, count);
}

export type Nowcast = {
  kind: 'dry' | 'starts' | 'raining' | 'stops';
  /** One plain-Czech sentence. */
  text: string;
  /** mm per step for the coming two hours, oldest first. */
  steps: NowcastStep[];
};

function roundTo5(minutes: number): number {
  return Math.max(5, Math.round(minutes / 5) * 5);
}

function horizonLabel(minutes: number): string {
  if (minutes >= 105) return '2 hodiny';
  if (minutes >= 50) return 'hodinu';
  return `${roundTo5(minutes)} minut`;
}

/**
 * What the next two hours look like, from the 15-minute steps. A step is stamped with the time it ends, so the
 * rain in the step ending at 14:30 started at 14:15 at the earliest. Null when too little of the nowcast lies
 * ahead (a page that has been open for a long time), so a stale sentence is never shown.
 */
export function nowcastSummary(
  steps: NowcastStep[],
  current: Pick<CurrentWeather, 'precipitation'>,
  nowLocal: string,
): Nowcast | null {
  const ahead = steps.filter((s) => s.time > nowLocal);
  if (ahead.length < 4) return null;
  const wet = (s: NowcastStep) => s.precipitation >= WET_MM;
  const horizon = minutesBetween(nowLocal, ahead[ahead.length - 1].time);

  if (current.precipitation >= WET_MM) {
    const firstDry = ahead.findIndex((s) => !wet(s));
    const verb = isSnowCode(ahead[0].weatherCode) ? 'sněží' : 'prší';
    if (firstDry === -1) {
      return { kind: 'raining', text: `Právě ${verb}, podle předpovědi to vydrží aspoň ${horizonLabel(horizon)}.`, steps: ahead };
    }
    const minutes = minutesBetween(nowLocal, ahead[firstDry].time) - 15;
    const text = minutes < 10 ? `Právě ${verb}, každou chvíli přestane.` : `Právě ${verb}, přestane asi za ${roundTo5(minutes)} min.`;
    return { kind: 'stops', text, steps: ahead };
  }

  const firstWet = ahead.findIndex(wet);
  if (firstWet === -1) {
    return { kind: 'dry', text: `Příštích ${horizonLabel(horizon)} zůstane sucho.`, steps: ahead };
  }
  const snow = isSnowCode(ahead[firstWet].weatherCode);
  const minutes = minutesBetween(nowLocal, ahead[firstWet].time) - 15;
  const text =
    minutes < 10
      ? `Každou chvíli začne ${snow ? 'sněžit' : 'pršet'}.`
      : `${snow ? 'Sněžení' : 'Déšť'} začne asi za ${roundTo5(minutes)} min.`;
  return { kind: 'starts', text, steps: ahead };
}

const AQI_BANDS = [
  { upTo: 20, level: 1, label: 'Dobrá', advice: 'Vzduch je čistý.' },
  { upTo: 40, level: 2, label: 'Přijatelná', advice: 'Vzduch je v pořádku.' },
  { upTo: 60, level: 3, label: 'Střední', advice: 'Citlivým lidem může vadit delší námaha venku.' },
  { upTo: 80, level: 4, label: 'Špatná', advice: 'Při potížích omezte namáhavé aktivity venku.' },
  { upTo: 100, level: 5, label: 'Velmi špatná', advice: 'Omezte namáhavé aktivity venku.' },
  { upTo: Infinity, level: 6, label: 'Extrémně špatná', advice: 'Vyhněte se namáhavým aktivitám venku.' },
] as const;

export type AqiBand = (typeof AQI_BANDS)[number];

/** The European Air Quality Index band (EEA): 0–20 good up to above 100 extremely poor. */
export function aqiBand(aqi: number): AqiBand {
  return AQI_BANDS.find((b) => aqi <= b.upTo) ?? AQI_BANDS[AQI_BANDS.length - 1];
}

export const AQI_LEVELS = AQI_BANDS.length;

export function formatTemperature(t: number): string {
  // A proper minus sign, and never "-0".
  const r = Math.round(t) || 0;
  return `${r < 0 ? '−' : ''}${Math.abs(r)} °C`;
}

/** Just the number and the degree sign, for tight cells. */
export function formatDegrees(t: number): string {
  return formatTemperature(t).replace(' °C', '°');
}

export function formatWindSpeed(ms: number): string {
  return `${Math.round(ms)} m/s`;
}

const COMPASS = ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'] as const;

/** The compass point the wind blows from, in the Czech abbreviations (S sever, V východ, J jih, Z západ). */
export function windDirectionLabel(degrees: number): string {
  return COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];
}

export function formatMillimetres(mm: number): string {
  return `${mm.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} mm`;
}

/** "Dnes", "Zítra", then the weekday ("pondělí"), plus the short date ("19. 10."). */
export function dayName(date: string, todayYmd: string): { name: string; short: string } {
  const noon = new Date(`${date}T12:00:00Z`);
  const diff = Math.round((noon.getTime() - Date.parse(`${todayYmd}T12:00:00Z`)) / 86_400_000);
  const weekday = noon.toLocaleDateString('cs-CZ', { weekday: 'long', timeZone: 'Europe/Prague' });
  const short = noon.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', timeZone: 'Europe/Prague' });
  return { name: diff === 0 ? 'Dnes' : diff === 1 ? 'Zítra' : weekday, short };
}
