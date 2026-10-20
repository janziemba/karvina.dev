import * as cheerio from 'cheerio';
import type { AdminClient } from '../lib/supabase';
import { fetchText } from '../lib/http';
import { ALERTS_BUCKET, ALERTS_OBJECT, type WeatherAlert, type WeatherAlertsFile } from '../../lib/weatherAlerts';

/** ČHMÚ's open data: the country-wide warning snapshots. No CORS and ~1.5 MB each, hence this scraper. */
export const CAP_DIRECTORY = 'https://opendata.chmi.cz/meteorology/weather/alerts/cap/';
/**
 * ČHMÚ's code (CISORP) for Karviná's municipality with extended powers (ORP). A warning's `<area>` lists one
 * geocode per ORP it covers (a whole region lists all 22 of Moravskoslezský kraj), so Karviná is affected when its
 * code is among them, which also holds for the "Aglomerace Ostrava/Karviná/Frýdek-Místek" smog areas.
 */
export const KARVINA_ORP = '8111';

/** The country-wide snapshot. The `alert_cap_70_*` files are a different series and are ignored. */
const CAP_FILE = /^alert_cap_50_\d{6}\.xml$/;
/** A snapshot has a Czech info block per event type (18 on 2026-10-18); far fewer means the format changed. */
const MIN_CZECH_INFOS = 5;
/** ČHMÚ issued nothing between the 15th and 17th of October 2026, so a gap of a day or two is normal. */
const MAX_SNAPSHOT_AGE_MS = 4 * 86_400_000;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The newest snapshot in the directory listing. File names carry only day, hour and minute (`alert_cap_50_180954.xml`)
 * and are reused every month, so the listing's modification time decides, not the name.
 */
export function newestCapFile(indexHtml: string): string | null {
  let best: { name: string; at: number } | null = null;
  for (const m of indexHtml.matchAll(/<a href="([^"]+)">[^<]*<\/a>\s+(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2})/g)) {
    const [, name, day, mon, year, hour, minute] = m;
    const month = MONTHS.indexOf(mon);
    if (!CAP_FILE.test(name) || month < 0) continue;
    const at = Date.UTC(+year, month, +day, +hour, +minute);
    if (!best || at > best.at) best = { name, at };
  }
  return best?.name ?? null;
}

function iso(s: string): string | null {
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/**
 * The warnings and outlooks for Karviná in one snapshot, from its Czech info blocks. The snapshot lists every
 * event type, with "Žádná výstraha …" rows (severity Minor) when nothing is in force; those are dropped.
 * `czechInfos` counts all Czech blocks, whether or not they concern Karviná, so a caller can tell an empty
 * answer from a file it did not understand.
 */
export function parseCap(xml: string): { sent: string; alerts: WeatherAlert[]; czechInfos: number } {
  const $ = cheerio.load(xml, { xml: true });
  const sent = iso($('alert > sent').first().text().trim()) ?? '';
  const alerts = new Map<string, WeatherAlert>();
  let czechInfos = 0;

  $('alert > info').each((_, el) => {
    const info = $(el);
    if (info.children('language').text().trim() !== 'cs') return;
    czechInfos++;

    const covers = info
      .children('area')
      .toArray()
      .some((area) =>
        $(area)
          .children('geocode')
          .toArray()
          .some((g) => $(g).children('valueName').text().trim() === 'CISORP' && $(g).children('value').text().trim() === KARVINA_ORP),
      );
    if (!covers) return;

    const event = info.children('event').text().trim();
    const severity = info.children('severity').text().trim();
    if (!event || severity === 'Minor' || /^Žádn[áý]\s/.test(event)) return;

    const param = (name: string) =>
      info
        .children('parameter')
        .toArray()
        .map((p) => $(p))
        .find((p) => p.children('valueName').text().trim() === name)
        ?.children('value')
        .text()
        .trim() ?? '';
    const outlook =
      severity === 'Unknown' ||
      info
        .children('eventCode')
        .toArray()
        .some((c) => $(c).children('value').text().trim() === 'OUTLOOK');
    // "2; yellow; Moderate": the Meteoalarm level, which is the one drawn on ČHMÚ's own map.
    const awareness = Number(/^(\d)/.exec(param('awareness_level'))?.[1]);
    const bySeverity = severity === 'Extreme' ? 4 : severity === 'Severe' ? 3 : 2;
    const level = outlook ? null : ([2, 3, 4] as const).find((l) => l === awareness) ?? bySeverity;

    const onset = iso(info.children('onset').text().trim());
    const expires = iso(info.children('expires').text().trim());
    if (!onset || !expires) return;

    const alert: WeatherAlert = {
      event,
      kind: outlook ? 'outlook' : 'warning',
      level,
      onset,
      expires,
      description: info.children('description').text().replace(/\s+/g, ' ').trim(),
      instruction: info.children('instruction').text().replace(/\s+/g, ' ').trim(),
      url: info.children('web').text().trim(),
    };
    alerts.set(`${event}|${level}|${onset}|${expires}`, alert);
  });

  return { sent, alerts: [...alerts.values()], czechInfos };
}

/**
 * Reads ČHMÚ's newest snapshot and returns what applies to Karviná. Throws when the listing or the file is not what
 * we expect, so the caller leaves the stored file alone: "could not read" must never be stored as "no warnings".
 */
export async function collectAlerts(now: Date = new Date()): Promise<{ file: string; data: WeatherAlertsFile }> {
  const file = newestCapFile(await fetchText(CAP_DIRECTORY, 30_000));
  if (!file) throw new Error('No alert_cap_50_* file in the ČHMÚ directory listing.');

  const { sent, alerts, czechInfos } = parseCap(await fetchText(CAP_DIRECTORY + file, 60_000));
  if (czechInfos < MIN_CZECH_INFOS) throw new Error(`${file} has ${czechInfos} Czech info blocks; the format may have changed.`);
  if (!sent) throw new Error(`${file} has no usable <sent> time.`);
  if (now.getTime() - Date.parse(sent) > MAX_SNAPSHOT_AGE_MS) {
    throw new Error(`The newest snapshot (${file}) was issued ${sent}, more than 4 days ago.`);
  }
  return { file, data: { fetchedAt: now.toISOString(), sent, alerts } };
}

type Storage = AdminClient['storage'];

async function ensureBucket(storage: Storage): Promise<void> {
  const { error } = await storage.getBucket(ALERTS_BUCKET);
  if (!error) return;
  if (!/not found/i.test(error.message)) throw new Error(`Cannot read the ${ALERTS_BUCKET} bucket: ${error.message}`);
  const created = await storage.createBucket(ALERTS_BUCKET, { public: true, allowedMimeTypes: ['application/json'] });
  if (created.error) throw new Error(`Cannot create the ${ALERTS_BUCKET} bucket: ${created.error.message}`);
}

/**
 * Publishes the warnings as one public JSON object the browser can fetch (storage answers with CORS `*`). The short
 * cache lifetime keeps an hourly update from being served stale for long.
 */
export async function storeAlerts(storage: Storage, data: WeatherAlertsFile): Promise<void> {
  await ensureBucket(storage);
  const { error } = await storage
    .from(ALERTS_BUCKET)
    .upload(ALERTS_OBJECT, Buffer.from(JSON.stringify(data)), { contentType: 'application/json', cacheControl: '120', upsert: true });
  if (error) throw new Error(`Cannot store ${ALERTS_OBJECT}: ${error.message}`);
}
