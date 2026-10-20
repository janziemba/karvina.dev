import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { CAP_DIRECTORY, KARVINA_ORP, collectAlerts, newestCapFile, parseCap, storeAlerts } from '../server/weather/alerts';
import {
  activeAlerts,
  alertLevelName,
  alertsAreStale,
  formatAlertWindow,
  parseAlertsFile,
  type WeatherAlert,
  type WeatherAlertsFile,
} from '../lib/weatherAlerts';
import { mockFetch } from './helpers';

const fixture = (name: string) => readFileSync(join(process.cwd(), 'tests', 'fixtures', name), 'utf8');

/** One `<info>` block in the shape ČHMÚ uses; only the parts the parser reads. */
function info(o: {
  language?: string;
  event?: string;
  severity?: string;
  awareness?: string;
  eventCode?: string;
  onset?: string | null;
  expires?: string | null;
  /** ORP codes of each area. */
  areas?: string[][];
  description?: string;
}): string {
  const areas = (o.areas ?? [['8111']])
    .map(
      (codes) =>
        `<area><areaDesc>Oblast</areaDesc>${codes.map((c) => `<geocode><valueName>CISORP</valueName><value>${c}</value></geocode>`).join('')}</area>`,
    )
    .join('');
  return `<info>
    <language>${o.language ?? 'cs'}</language>
    <event>${o.event ?? 'Silný vítr'}</event>
    <severity>${o.severity ?? 'Moderate'}</severity>
    ${o.eventCode ? `<eventCode><valueName>SIVS</valueName><value>${o.eventCode}</value></eventCode>` : ''}
    ${o.onset === null ? '' : `<onset>${o.onset ?? '2026-10-20T08:00:00+02:00'}</onset>`}
    ${o.expires === null ? '' : `<expires>${o.expires ?? '2026-10-20T20:00:00+02:00'}</expires>`}
    <description>${o.description ?? 'Nárazy větru.'}</description>
    ${o.awareness ? `<parameter><valueName>awareness_level</valueName><value>${o.awareness}</value></parameter>` : ''}
    ${areas}
  </info>`;
}

const cap = (infos: string[], sent = '2026-10-18T11:54:27+02:00') =>
  `<?xml version="1.0"?><alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><sent>${sent}</sent>${infos.join('')}</alert>`;

describe('newestCapFile', () => {
  const row = (name: string, when: string) => `<a href="${name}">${name}</a>${' '.repeat(20)}${when}  1550502\n`;

  it('picks the snapshot with the newest modification time, not the highest name', () => {
    const index = `<pre><a href="../">../</a>
${row('alert_cap_50_311409.xml', '31-May-2026 14:09')}${row('alert_cap_50_171039.xml', '17-Oct-2026 10:39')}${row('alert_cap_50_180954.xml', '18-Oct-2026 09:54')}${row('alert_cap_50_150803.xml', '15-Oct-2026 08:04')}</pre>`;
    assert.equal(newestCapFile(index), 'alert_cap_50_180954.xml');
  });

  it('ignores the other series in the directory and anything that is not a snapshot', () => {
    const index = `${row('alert_cap_70_011200.xml', '19-Oct-2026 12:00')}${row('alert_cap_50_180954.xml', '18-Oct-2026 09:54')}${row('readme.txt', '19-Oct-2026 13:00')}`;
    assert.equal(newestCapFile(index), 'alert_cap_50_180954.xml');
  });

  it('gives null for a listing without any snapshot', () => {
    assert.equal(newestCapFile('<html>nothing here</html>'), null);
  });
});

describe('parseCap', () => {
  it('reads a real snapshot (2 July 2025): the heat warning and the outlook that cover Karviná, nothing else', () => {
    const { sent, alerts, czechInfos } = parseCap(fixture('chmi-cap.xml'));
    assert.equal(sent, '2025-07-01T08:35:15.000Z');
    assert.equal(czechInfos, 5);
    assert.deepEqual(alerts.map((a) => [a.event, a.kind, a.level]), [
      ['Vysoké teploty', 'warning', 2],
      ['Výhled nebezpečných jevů', 'outlook', null],
    ]);
    const heat = alerts[0];
    assert.equal(heat.onset, '2025-07-02T09:00:00.000Z');
    assert.equal(heat.expires, '2025-07-02T19:00:00.000Z');
    assert.equal(heat.description, 'Odpolední teploty překročí 31 °C.');
    assert.match(heat.instruction, /^Vysoká zátěž na lidský organismus/);
    assert.equal(heat.url, 'https://www.chmi.cz/files/portal/docs/meteo/om/vystrahy/index.html');
    assert.match(alerts[1].description, /^Riziko vzniku a šíření požárů/);
  });

  it('skips the English twin of each warning and the warnings for other regions (the Severe one covers only Praha)', () => {
    const events = parseCap(fixture('chmi-cap.xml')).alerts.map((a) => a.event);
    assert.ok(!events.includes('High Temperatures'));
    assert.ok(!events.includes('Velmi vysoké teploty'));
  });

  it('counts a snapshot with nothing in force as understood: Czech blocks found, no alerts', () => {
    const xml = cap([
      info({ event: 'Žádná výstraha před větrem', severity: 'Minor' }),
      info({ event: 'Žádný výhled nebezpečných jevů', severity: 'Unknown' }),
    ]);
    assert.deepEqual(parseCap(xml), { sent: '2026-10-18T09:54:27.000Z', alerts: [], czechInfos: 2 });
  });

  it('matches Karviná by its ORP code among the area\'s geocodes, not by the first or last one', () => {
    assert.equal(KARVINA_ORP, '8111');
    const wholeRegion = ['8101', '8102', '8103', '8104', '8105', '8106', '8107', '8108', '8109', '8110', '8111', '8112', '8122'];
    const agglomeration = ['8102', '8104', '8106', '8107', '8108', '8110', '8111', '8118', '8119', '8121'];
    const trinecko = ['8110', '8121'];
    const withoutAgglomeration = ['8101', '8103', '8105', '8109', '8112', '8120', '8122'];
    const events = (areas: string[][]) => parseCap(cap([info({ areas })])).alerts.length;
    assert.equal(events([wholeRegion]), 1);
    assert.equal(events([agglomeration]), 1);
    assert.equal(events([trinecko]), 0);
    assert.equal(events([withoutAgglomeration]), 0);
    assert.equal(events([trinecko, agglomeration]), 1, 'any one area that covers Karviná is enough');
  });

  it('takes the level from the Meteoalarm parameter, else from the severity', () => {
    const level = (o: Parameters<typeof info>[0]) => parseCap(cap([info(o)])).alerts[0]?.level;
    assert.equal(level({ severity: 'Moderate', awareness: '2; yellow; Moderate' }), 2);
    assert.equal(level({ severity: 'Severe', awareness: '3; orange; Severe' }), 3);
    assert.equal(level({ severity: 'Extreme', awareness: '4; red; Extreme' }), 4);
    assert.equal(level({ severity: 'Severe' }), 3);
    assert.equal(level({ severity: 'Extreme' }), 4);
    assert.equal(level({ severity: 'Moderate' }), 2);
  });

  it('treats a preliminary warning (severity Unknown or event code OUTLOOK) as an outlook without a level', () => {
    const [a] = parseCap(cap([info({ event: 'Výhled nebezpečných jevů', severity: 'Unknown', eventCode: 'OUTLOOK' })])).alerts;
    assert.equal(a.kind, 'outlook');
    assert.equal(a.level, null);
    const [b] = parseCap(cap([info({ severity: 'Moderate', eventCode: 'OUTLOOK' })])).alerts;
    assert.equal(b.kind, 'outlook');
  });

  it('drops blocks without a usable time, and repeats of the same warning', () => {
    assert.equal(parseCap(cap([info({ expires: null })])).alerts.length, 0);
    assert.equal(parseCap(cap([info({ onset: 'tomorrow' })])).alerts.length, 0);
    assert.equal(parseCap(cap([info({}), info({})])).alerts.length, 1);
    assert.equal(parseCap(cap([info({}), info({ onset: '2026-10-21T08:00:00+02:00' })])).alerts.length, 2);
  });
});

describe('collectAlerts', () => {
  const NOW = new Date('2026-10-18T10:30:00Z');
  const index = `<a href="alert_cap_50_180954.xml">alert_cap_50_180954.xml</a>      18-Oct-2026 09:54  1550502\n`;
  const snapshot = cap([
    ...Array.from({ length: 5 }, (_, i) => info({ event: `Žádná výstraha č. ${i}`, severity: 'Minor' })),
    info({ event: 'Silný vítr', severity: 'Severe' }),
  ]);
  let restore = () => {};
  afterEach(() => restore());

  const serve = (files: Record<string, string>) => {
    const m = mockFetch((url) => {
      const body = url === CAP_DIRECTORY ? index : files[url.slice(CAP_DIRECTORY.length)];
      return body === undefined ? new Response('missing', { status: 404 }) : new Response(body);
    });
    restore = m.restore;
    return m.calls;
  };

  it('reads the newest snapshot and returns what applies to Karviná, stamped with the time it was read', async () => {
    const calls = serve({ 'alert_cap_50_180954.xml': snapshot });
    const { file, data } = await collectAlerts(NOW);
    assert.equal(file, 'alert_cap_50_180954.xml');
    assert.equal(data.fetchedAt, NOW.toISOString());
    assert.equal(data.sent, '2026-10-18T09:54:27.000Z');
    assert.deepEqual(data.alerts.map((a) => [a.event, a.level]), [['Silný vítr', 3]]);
    assert.equal(calls.length, 2, 'one listing and one snapshot');
  });

  it('throws, so the stored file stays, when the snapshot cannot be fetched', async () => {
    serve({});
    await assert.rejects(collectAlerts(NOW), /HTTP 404/);
  });

  it('throws on a file that is not a snapshot we understand (too few Czech blocks), never an empty list', async () => {
    serve({ 'alert_cap_50_180954.xml': cap([info({ event: 'Žádná výstraha před větrem', severity: 'Minor' })]) });
    await assert.rejects(collectAlerts(NOW), /format may have changed/);
  });

  it('throws when the newest snapshot is more than four days old, but not after a gap of two days', async () => {
    serve({ 'alert_cap_50_180954.xml': snapshot });
    await assert.rejects(collectAlerts(new Date('2026-10-23T10:30:00Z')), /more than 4 days ago/);
    await collectAlerts(new Date('2026-10-20T10:30:00Z'));
  });

  it('throws when the listing has no snapshot', async () => {
    const m = mockFetch(() => new Response('<html></html>'));
    restore = m.restore;
    await assert.rejects(collectAlerts(NOW), /No alert_cap_50_\* file/);
  });
});

describe('storeAlerts', () => {
  const data: WeatherAlertsFile = { fetchedAt: '2026-10-18T10:30:00.000Z', sent: '2026-10-18T09:54:27.000Z', alerts: [] };

  function fakeStorage(opts: { bucketError?: string; uploadError?: string } = {}) {
    const log = { created: [] as unknown[], uploads: [] as unknown[] };
    const storage = {
      getBucket: async () => (opts.bucketError ? { data: null, error: { message: opts.bucketError } } : { data: {}, error: null }),
      createBucket: async (name: string, options: unknown) => {
        log.created.push([name, options]);
        return { data: {}, error: null };
      },
      from: (bucket: string) => ({
        upload: async (key: string, body: Buffer, options: unknown) => {
          log.uploads.push({ bucket, key, body: JSON.parse(body.toString('utf8')), options });
          return opts.uploadError ? { data: null, error: { message: opts.uploadError } } : { data: {}, error: null };
        },
      }),
    };
    return { storage: storage as never, log };
  }

  it('uploads one JSON object with a short cache lifetime, replacing the previous one', async () => {
    const { storage, log } = fakeStorage();
    await storeAlerts(storage, data);
    assert.deepEqual(log.created, []);
    assert.deepEqual(log.uploads, [
      { bucket: 'weather', key: 'alerts.json', body: data, options: { contentType: 'application/json', cacheControl: '120', upsert: true } },
    ]);
  });

  it('creates the public bucket the first time', async () => {
    const { storage, log } = fakeStorage({ bucketError: 'Bucket not found' });
    await storeAlerts(storage, data);
    assert.deepEqual(log.created, [['weather', { public: true, allowedMimeTypes: ['application/json'] }]]);
    assert.equal(log.uploads.length, 1);
  });

  it('fails loudly on any other bucket error or a failed upload', async () => {
    await assert.rejects(storeAlerts(fakeStorage({ bucketError: 'JWT expired' }).storage, data), /Cannot read the weather bucket: JWT expired/);
    await assert.rejects(storeAlerts(fakeStorage({ uploadError: 'quota' }).storage, data), /Cannot store alerts.json: quota/);
  });
});

describe('the alerts file as the browser reads it', () => {
  const alert = (o: Partial<WeatherAlert> = {}): WeatherAlert => ({
    event: 'Silný vítr',
    kind: 'warning',
    level: 2,
    onset: '2026-10-18T08:00:00.000Z',
    expires: '2026-10-18T20:00:00.000Z',
    description: '',
    instruction: '',
    url: '',
    ...o,
  });
  const file = (alerts: WeatherAlert[], fetchedAt = '2026-10-18T10:30:00.000Z'): WeatherAlertsFile => ({
    fetchedAt,
    sent: '2026-10-18T09:54:27.000Z',
    alerts,
  });
  const NOW = new Date('2026-10-18T12:00:00Z');

  it('round-trips what the scraper writes', () => {
    const f = file([alert({ description: 'Nárazy.', url: 'https://example.com' })]);
    assert.deepEqual(parseAlertsFile(JSON.parse(JSON.stringify(f))), f);
  });

  it('rejects a file that is not ours, so a broken upload never reads as "no warnings"', () => {
    assert.throws(() => parseAlertsFile(null));
    assert.throws(() => parseAlertsFile({}));
    assert.throws(() => parseAlertsFile({ fetchedAt: 'soon', sent: 'x', alerts: [] }));
    assert.throws(() => parseAlertsFile({ ...file([]), alerts: [{ event: '' }] }));
    assert.throws(() => parseAlertsFile({ ...file([]), alerts: [{ ...alert(), onset: 'later' }] }));
  });

  it('keeps an outlook without a level and gives a warning of unknown level the lowest one', () => {
    const f = parseAlertsFile({ ...file([]), alerts: [{ ...alert(), kind: 'outlook', level: 3 }, { ...alert(), level: 9 }] });
    assert.deepEqual(f.alerts.map((a) => [a.kind, a.level]), [['outlook', null], ['warning', 2]]);
  });

  it('lists only what is still in force: warnings by severity, then start, outlooks last', () => {
    const f = file([
      alert({ event: 'Výhled', kind: 'outlook', level: null }),
      alert({ event: 'Žlutá později', level: 2, onset: '2026-10-19T08:00:00.000Z', expires: '2026-10-19T20:00:00.000Z' }),
      alert({ event: 'Skončila', expires: '2026-10-18T11:59:00.000Z' }),
      alert({ event: 'Oranžová', level: 3 }),
      alert({ event: 'Žlutá teď', level: 2 }),
    ]);
    assert.deepEqual(activeAlerts(f, NOW).map((a) => a.event), ['Oranžová', 'Žlutá teď', 'Žlutá později', 'Výhled']);
  });

  it('calls a file stale after three hours without a successful scrape', () => {
    assert.equal(alertsAreStale(file([], '2026-10-18T09:30:00.000Z'), NOW), false);
    assert.equal(alertsAreStale(file([], '2026-10-18T08:59:00.000Z'), NOW), true);
  });

  it('names the levels as ČHMÚ does', () => {
    assert.deepEqual([2, 3, 4].map((l) => alertLevelName(l as 2 | 3 | 4)), ['Žlutá', 'Oranžová', 'Červená']);
  });

  it('says in plain Czech when a warning applies (now is 18 Oct 2026, 14:00 in Prague)', () => {
    const w = (onset: string, expires: string) => formatAlertWindow(onset, expires, NOW);
    assert.equal(w('2026-10-18T10:00:00Z', '2026-10-18T18:00:00Z'), 'dnes do 20:00');
    assert.equal(w('2026-10-19T10:00:00Z', '2026-10-19T18:00:00Z'), 'zítra 12:00–20:00');
    assert.equal(w('2026-10-20T10:00:00Z', '2026-10-20T18:00:00Z'), 'úterý 20. 10. 12:00–20:00');
    assert.equal(w('2026-10-19T22:00:00Z', '2026-10-20T22:00:00Z'), 'úterý 20. 10. celý den', 'midnight to midnight');
    assert.equal(w('2026-10-20T04:00:00Z', '2026-10-21T10:00:00Z'), 'od 20. 10. 06:00 do 21. 10. 12:00');
    assert.equal(w('2026-10-17T10:00:00Z', '2026-10-19T04:00:00Z'), 'do 19. 10. 06:00', 'already started, ends tomorrow');
  });
});
