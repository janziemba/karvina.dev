import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { pragueLocalNow, pragueLocalToIso, isFreshUpdate } from '../lib/formatting';
import {
  aqiBand,
  airQualityUrl,
  dayName,
  forecastUrl,
  formatDegrees,
  formatTemperature,
  formatWindSpeed,
  hoursFrom,
  minutesBetween,
  nowcastSummary,
  parseAirQuality,
  parseForecast,
  windDirectionLabel,
  type NowcastStep,
} from '../lib/weather';
import { isSnowCode, weatherLabel } from '../lib/weatherCode';

const fixture = (name: string) => JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', name), 'utf8'));

describe('Prague wall-clock times', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('turns a summer and a winter wall-clock time into the right instant', () => {
    assert.equal(pragueLocalToIso('2026-10-18T13:45'), '2026-10-18T11:45:00.000Z'); // CEST, UTC+2
    assert.equal(pragueLocalToIso('2026-12-01T12:00'), '2026-12-01T11:00:00.000Z'); // CET, UTC+1
  });

  it('gets the offset right on both sides of the autumn clock change (25 Oct 2026, 03:00 -> 02:00)', () => {
    assert.equal(pragueLocalToIso('2026-10-25T01:30'), '2026-10-24T23:30:00.000Z');
    assert.equal(pragueLocalToIso('2026-10-25T04:00'), '2026-10-25T03:00:00.000Z');
  });

  it('is not affected by the time zone of the machine, unlike new Date()', () => {
    process.env.TZ = 'America/Los_Angeles';
    assert.equal(pragueLocalToIso('2026-10-18T13:45'), '2026-10-18T11:45:00.000Z');
    // The naive way reads the string in the machine's own zone and lands on the wrong instant.
    assert.notEqual(new Date('2026-10-18T13:45').toISOString(), '2026-10-18T11:45:00.000Z');
  });

  it('rejects a string that is not a local time', () => {
    assert.equal(pragueLocalToIso('soon'), '');
  });

  it('reads the Prague wall clock from an instant', () => {
    assert.equal(pragueLocalNow(new Date('2026-10-18T11:45:30Z')), '2026-10-18T13:45');
    assert.equal(pragueLocalNow(new Date('2026-12-01T23:30:00Z')), '2026-12-02T00:30');
  });

  it('lets a caller set how old data may be and still count as fresh', () => {
    const now = new Date('2026-10-18T12:00:00Z');
    assert.equal(isFreshUpdate('2026-10-18T10:30:00Z', now, 2 * 3_600_000), true);
    assert.equal(isFreshUpdate('2026-10-18T09:30:00Z', now, 2 * 3_600_000), false);
    assert.equal(isFreshUpdate('2026-10-18T09:30:00Z', now), true, 'the default is still the daily-scrape threshold');
  });

  it('counts minutes between two wall-clock times', () => {
    assert.equal(minutesBetween('2026-10-18T14:00', '2026-10-18T16:00'), 120);
    assert.equal(minutesBetween('2026-10-18T23:50', '2026-10-19T00:10'), 20);
  });
});

describe('forecastUrl and airQualityUrl', () => {
  it('ask for Prague time, m/s, a week of days and the 15-minute nowcast, for the centre of Karviná', () => {
    const url = new URL(forecastUrl());
    assert.equal(url.origin, 'https://api.open-meteo.com');
    assert.equal(url.searchParams.get('latitude'), '49.854');
    assert.equal(url.searchParams.get('longitude'), '18.543');
    assert.equal(url.searchParams.get('timezone'), 'Europe/Prague');
    assert.equal(url.searchParams.get('wind_speed_unit'), 'ms');
    assert.equal(url.searchParams.get('forecast_days'), '7');
    assert.equal(url.searchParams.get('minutely_15'), 'precipitation,weather_code');
    assert.equal(url.searchParams.get('forecast_minutely_15'), '9');
    assert.match(url.searchParams.get('daily') ?? '', /uv_index_max/);
  });

  it('asks the air quality API for the current index, the dust and the hourly index', () => {
    const url = new URL(airQualityUrl());
    assert.equal(url.origin, 'https://air-quality-api.open-meteo.com');
    assert.equal(url.searchParams.get('current'), 'european_aqi,pm10,pm2_5');
    assert.equal(url.searchParams.get('hourly'), 'european_aqi');
    assert.equal(url.searchParams.get('timezone'), 'Europe/Prague');
  });
});

describe('parseForecast', () => {
  const raw = fixture('open-meteo.json');

  it('reads the current conditions and dates them with the instant of the model data', () => {
    const f = parseForecast(raw);
    assert.equal(f.current.time, '2026-10-18T14:00');
    assert.equal(f.updatedAt, '2026-10-18T12:00:00.000Z');
    assert.equal(f.current.temperature, 14.9);
    assert.equal(f.current.apparentTemperature, 12.5);
    assert.equal(f.current.humidity, 52);
    assert.equal(f.current.isDay, true);
    assert.equal(f.current.weatherCode, 0);
    assert.equal(f.current.windSpeed, 2.33);
    assert.equal(f.current.windGusts, 5.1);
    assert.equal(f.current.windDirection, 25);
    assert.equal(f.current.pressure, 1023.6);
  });

  it('turns the API\'s columns into hourly, daily and nowcast rows', () => {
    const f = parseForecast(raw);
    assert.equal(f.hourly.length, 48);
    assert.deepEqual(f.hourly[0], {
      time: '2026-10-18T00:00',
      temperature: 8.5,
      precipitationProbability: 0,
      precipitation: 0,
      weatherCode: 2,
      windSpeed: 0.71,
      isDay: false,
    });
    assert.equal(f.daily.length, 7);
    assert.equal(f.daily[0].date, '2026-10-18');
    assert.equal(f.daily[0].sunrise, '07:12');
    assert.equal(f.daily[0].sunset, '17:49');
    assert.ok(f.daily[0].temperatureMax > f.daily[0].temperatureMin);
    assert.equal(f.nowcast.length, 9);
    assert.equal(f.nowcast[0].time, '2026-10-18T14:00');
  });

  it('drops hours and days without a temperature, and copes with a missing nowcast', () => {
    const broken = structuredClone(raw);
    broken.hourly.temperature_2m[3] = null;
    broken.daily.temperature_2m_max[6] = null;
    delete broken.minutely_15;
    const f = parseForecast(broken);
    assert.equal(f.hourly.length, 47);
    assert.ok(!f.hourly.some((h) => h.time === '2026-10-18T03:00'));
    assert.equal(f.daily.length, 6);
    assert.deepEqual(f.nowcast, []);
  });

  it('treats a missing precipitation probability as unknown, not as zero', () => {
    const broken = structuredClone(raw);
    broken.hourly.precipitation_probability[0] = null;
    assert.equal(parseForecast(broken).hourly[0].precipitationProbability, null);
  });

  it('throws on a response that is not a forecast', () => {
    assert.throws(() => parseForecast(null));
    assert.throws(() => parseForecast({}));
    assert.throws(() => parseForecast({ error: true, reason: 'Too many requests' }));
    assert.throws(() => parseForecast({ current: { time: '2026-10-18T14:00' } }), 'no temperature');
  });
});

describe('hoursFrom', () => {
  const f = parseForecast(fixture('open-meteo.json'));

  it('starts with the hour that contains now', () => {
    const hours = hoursFrom(f.hourly, '2026-10-18T14:37', 5);
    assert.deepEqual(hours.map((h) => h.time.slice(11)), ['14:00', '15:00', '16:00', '17:00', '18:00']);
  });

  it('returns what is left when fewer hours remain than were asked for', () => {
    assert.equal(hoursFrom(f.hourly, '2026-10-19T22:10', 24).length, 2);
  });
});

describe('nowcastSummary', () => {
  const step = (time: string, precipitation: number, weatherCode = 61): NowcastStep => ({ time, precipitation, weatherCode });
  /** Steps ending at 14:15 … 16:00, with the given rainfall per step. */
  const steps = (mm: number[], code = 61): NowcastStep[] =>
    mm.map((p, i) => {
      const total = 14 * 60 + 15 * (i + 1);
      const hh = String(Math.floor(total / 60)).padStart(2, '0');
      const mi = String(total % 60).padStart(2, '0');
      return step(`2026-10-18T${hh}:${mi}`, p, code);
    });
  const NOW = '2026-10-18T14:03';
  const dry = { precipitation: 0 };
  const wet = { precipitation: 0.4 };

  it('says it stays dry when nothing falls in the next two hours', () => {
    const n = nowcastSummary(steps([0, 0, 0, 0, 0, 0, 0, 0]), dry, NOW)!;
    assert.equal(n.kind, 'dry');
    assert.equal(n.text, 'Příštích 2 hodiny zůstane sucho.');
    assert.equal(n.steps.length, 8);
  });

  it('says when rain starts, rounded to five minutes', () => {
    const n = nowcastSummary(steps([0, 0, 0, 0.3, 0.5, 0.1, 0, 0]), dry, NOW)!;
    assert.equal(n.kind, 'starts');
    // The step ending at 15:00 is the first wet one, so rain starts around 14:45, 42 minutes from now.
    assert.equal(n.text, 'Déšť začne asi za 40 min.');
  });

  it('says it is about to rain when the first wet step is the next one', () => {
    const n = nowcastSummary(steps([0.6, 0.4, 0, 0, 0, 0, 0, 0]), dry, NOW)!;
    assert.equal(n.text, 'Každou chvíli začne pršet.');
  });

  it('says snow, not rain, for a snowy step', () => {
    const n = nowcastSummary(steps([0, 0, 0.5, 0.5, 0, 0, 0, 0], 71), dry, NOW)!;
    assert.equal(n.text, 'Sněžení začne asi za 25 min.');
  });

  it('says when rain stops', () => {
    const n = nowcastSummary(steps([0.5, 0.4, 0.3, 0, 0, 0, 0, 0]), wet, NOW)!;
    assert.equal(n.kind, 'stops');
    // The first dry step ends at 15:00, so the rain ends around 14:45.
    assert.equal(n.text, 'Právě prší, přestane asi za 40 min.');
  });

  it('says it keeps raining when the whole window is wet', () => {
    const n = nowcastSummary(steps([0.5, 0.4, 0.3, 0.3, 0.2, 0.2, 0.2, 0.2]), wet, NOW)!;
    assert.equal(n.kind, 'raining');
    assert.equal(n.text, 'Právě prší, podle předpovědi to vydrží aspoň 2 hodiny.');
  });

  it('counts drizzle under 0.1 mm as dry', () => {
    assert.equal(nowcastSummary(steps([0.05, 0, 0.09, 0, 0, 0, 0, 0]), { precipitation: 0.05 }, NOW)!.kind, 'dry');
  });

  it('ignores steps that are already past', () => {
    const n = nowcastSummary([step('2026-10-18T14:00', 2), ...steps([0, 0, 0, 0, 0, 0, 0, 0])], dry, NOW)!;
    assert.equal(n.kind, 'dry');
    assert.equal(n.steps.length, 8);
  });

  it('gives nothing once too little of the nowcast lies ahead (a page left open for a long time)', () => {
    assert.equal(nowcastSummary(steps([0, 0, 0, 0, 0, 0, 0, 0]), dry, '2026-10-18T15:30'), null);
    assert.equal(nowcastSummary([], dry, NOW), null);
  });
});

describe('aqiBand', () => {
  it('follows the European index bands', () => {
    assert.equal(aqiBand(0).label, 'Dobrá');
    assert.equal(aqiBand(20).label, 'Dobrá');
    assert.equal(aqiBand(21).label, 'Přijatelná');
    assert.equal(aqiBand(52).label, 'Střední');
    assert.equal(aqiBand(52).level, 3);
    assert.equal(aqiBand(61).label, 'Špatná');
    assert.equal(aqiBand(100).label, 'Velmi špatná');
    assert.equal(aqiBand(101).label, 'Extrémně špatná');
    assert.equal(aqiBand(250).level, 6);
  });
});

describe('parseAirQuality', () => {
  it('reads the index and the dust, and the worst hour of the next 24', () => {
    const a = parseAirQuality(fixture('open-meteo-air.json'));
    assert.equal(a.aqi, 48);
    assert.equal(a.pm10, 39.7);
    assert.equal(a.pm25, 29);
    assert.equal(a.updatedAt, '2026-10-18T12:00:00.000Z');
    assert.ok(a.peakNext24h !== null && a.peakNext24h >= 0);
  });

  it('only looks forward from the current hour', () => {
    const raw = fixture('open-meteo-air.json');
    raw.hourly.european_aqi = raw.hourly.time.map((t: string) => (t < '2026-10-18T14:00' ? 999 : 30));
    assert.equal(parseAirQuality(raw).peakNext24h, 30);
  });

  it('copes with a missing index and rejects a response without a current block', () => {
    const raw = fixture('open-meteo-air.json');
    raw.current.european_aqi = null;
    assert.equal(parseAirQuality(raw).aqi, null);
    assert.throws(() => parseAirQuality({}));
  });
});

describe('formatting', () => {
  it('writes temperatures with a real minus sign and never "-0"', () => {
    assert.equal(formatTemperature(14.9), '15 °C');
    assert.equal(formatTemperature(-3.2), '−3 °C');
    assert.equal(formatTemperature(-0.4), '0 °C');
    assert.equal(formatDegrees(-12), '−12°');
  });

  it('rounds wind to whole m/s and names the compass point it comes from', () => {
    assert.equal(formatWindSpeed(2.33), '2 m/s');
    assert.equal(windDirectionLabel(0), 'S');
    assert.equal(windDirectionLabel(20), 'S');
    assert.equal(windDirectionLabel(25), 'SV');
    assert.equal(windDirectionLabel(90), 'V');
    assert.equal(windDirectionLabel(225), 'JZ');
    assert.equal(windDirectionLabel(350), 'S');
    assert.equal(windDirectionLabel(-90), 'Z');
  });

  it('names a day relative to today, then by weekday', () => {
    assert.equal(dayName('2026-10-18', '2026-10-18').name, 'Dnes');
    assert.equal(dayName('2026-10-19', '2026-10-18').name, 'Zítra');
    assert.deepEqual(dayName('2026-10-20', '2026-10-18'), { name: 'úterý', short: '20. 10.' });
  });

  it('has a Czech label for the codes the model returns, and a fallback for others', () => {
    assert.equal(weatherLabel(0), 'Jasno');
    assert.equal(weatherLabel(63), 'Déšť');
    assert.equal(weatherLabel(95), 'Bouřka');
    assert.equal(weatherLabel(-1), 'Neznámé počasí');
    assert.equal(isSnowCode(73), true);
    assert.equal(isSnowCode(85), true);
    assert.equal(isSnowCode(63), false);
  });
});
