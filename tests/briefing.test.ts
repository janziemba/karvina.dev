import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { BRIEFING_BUCKET, briefingForToday, formatDuration, parseBriefingFile, type BriefingFile } from '../lib/briefing';
import { parseForecast, type Forecast } from '../lib/weather';
import { postBinary } from '../server/lib/openrouter';
import {
  collectEvents,
  collectNews,
  collectWarnings,
  groupEvents,
  summariseWeather,
  type BriefingInput,
} from '../server/briefing/collect';
import { dueDecision, daysBefore, pragueHour } from '../server/briefing/schedule';
import { spokenDate } from '../server/briefing/spoken';
import { buildPrompt, checkScript, DEFAULT_SCRIPT_MODEL, writeScript } from '../server/briefing/script';
import { audioObjectName, pruneOld, readCurrent, storeBriefing } from '../server/briefing/store';
import { mp3DurationSeconds, synthesize } from '../server/briefing/tts';
import { jsonResponse, mockFetch, saveEnv } from './helpers';

const fixture = (name: string) => readFileSync(join(process.cwd(), 'tests', 'fixtures', name), 'utf8');

describe('spokenDate', () => {
  it('says the weekday, the day as a genitive ordinal and the month, without the year', () => {
    assert.equal(spokenDate('2026-10-19'), 'pondělí devatenáctého října');
    assert.equal(spokenDate('2026-01-01'), 'čtvrtek prvního ledna');
    assert.equal(spokenDate('2026-12-31'), 'čtvrtek třicátého prvního prosince');
    assert.equal(spokenDate('2028-02-29'), 'úterý dvacátého devátého února');
    assert.equal(spokenDate('2026-11-22'), 'neděle dvacátého druhého listopadu');
  });

  it('refuses anything that is not a calendar date', () => {
    assert.throws(() => spokenDate('19. 10. 2026'), /YYYY-MM-DD/);
    assert.throws(() => spokenDate('2026-13-01'), /Not a calendar date/);
    assert.throws(() => spokenDate('2026-10-32'), /Not a calendar date/);
  });
});

describe('the briefing file as the browser reads it', () => {
  const file: BriefingFile = {
    date: '2026-10-19',
    generatedAt: '2026-10-19T04:21:00.000Z',
    audio: '2026-10-19-3f9a1c2b.mp3',
    durationSeconds: 79,
    script: 'Dobré ráno, Karviná!',
  };

  it('accepts what the scraper writes, and rounds the duration', () => {
    assert.deepEqual(parseBriefingFile(file), file);
    assert.equal(parseBriefingFile({ ...file, durationSeconds: 78.6 }).durationSeconds, 79);
    assert.equal(parseBriefingFile({ ...file, durationSeconds: null }).durationSeconds, null);
    assert.equal(parseBriefingFile({ ...file, durationSeconds: -3 }).durationSeconds, null);
  });

  it('rejects a file that is not ours instead of showing a button for it', () => {
    for (const bad of [
      null,
      'x',
      { ...file, date: '19. 10. 2026' },
      { ...file, generatedAt: 'yesterday' },
      { ...file, script: '  ' },
      { ...file, audio: '../secret.mp3' },
      { ...file, audio: 'a/b.mp3' },
      { ...file, audio: 'briefing.wav' },
    ]) {
      assert.throws(() => parseBriefingFile(bad), /neočekávaný tvar/);
    }
  });

  it('offers the briefing only on the day it was made for, by the Prague calendar', () => {
    assert.equal(briefingForToday(file, new Date('2026-10-19T04:00:00Z')), file);
    // 22:30 UTC on the 18th is 00:30 on the 19th in Prague (summer time): already today's day.
    assert.equal(briefingForToday(file, new Date('2026-10-18T22:30:00Z')), file);
    // 22:30 UTC on the 19th is already the 20th in Prague, and the audio says "pondělí devatenáctého".
    assert.equal(briefingForToday(file, new Date('2026-10-19T22:30:00Z')), null);
  });

  it('shows the length as minutes and seconds', () => {
    assert.equal(formatDuration(79), '1:19');
    assert.equal(formatDuration(120), '2:00');
    assert.equal(formatDuration(5), '0:05');
  });
});

describe('dueDecision', () => {
  const made = (date: string): BriefingFile => ({ date, generatedAt: `${date}T04:00:00Z`, audio: `${date}-aaaaaaaa.mp3`, durationSeconds: 80, script: 'x' });

  it('waits until 6:00 in Prague, in summer and in winter time', () => {
    // CEST (UTC+2): 6:00 is 04:00 UTC.
    assert.equal(dueDecision(new Date('2026-10-19T03:59:00Z'), null, false).due, false);
    assert.equal(dueDecision(new Date('2026-10-19T04:00:00Z'), null, false).due, true);
    // CET (UTC+1) from 25 October: the same 04:20 UTC run is only 5:20 and must wait for the 05:20 one.
    assert.equal(dueDecision(new Date('2026-10-26T04:20:00Z'), null, false).due, false);
    assert.equal(dueDecision(new Date('2026-10-26T05:20:00Z'), null, false).due, true);
  });

  it("does nothing once today's briefing exists, and makes one when only yesterday's does", () => {
    const now = new Date('2026-10-19T05:20:00Z');
    const done = dueDecision(now, made('2026-10-19'), false);
    assert.equal(done.due, false);
    assert.match(done.due ? '' : done.reason, /already exists/);
    assert.equal(dueDecision(now, made('2026-10-18'), false).due, true);
  });

  it('lets a manual run skip both checks', () => {
    assert.equal(dueDecision(new Date('2026-10-19T01:00:00Z'), made('2026-10-19'), true).due, true);
  });

  it('knows the hour in Prague and counts days back across a month end', () => {
    assert.equal(pragueHour(new Date('2026-10-19T04:00:00Z')), 6);
    assert.equal(pragueHour(new Date('2026-12-10T05:00:00Z')), 6);
    assert.equal(pragueHour(new Date('2026-10-18T22:30:00Z')), 0);
    assert.equal(daysBefore('2026-11-01', 1), '2026-10-31');
    assert.equal(daysBefore('2026-03-01', 14), '2026-02-15');
  });
});

describe('mp3DurationSeconds', () => {
  /** A header for MPEG-1 layer III at the given bit rate index (9 = 128 kbit/s), then silence. */
  const mp3 = (bytes: number, opts: { index?: number; layer?: number; id3?: number } = {}) => {
    const frame = Buffer.alloc(bytes);
    frame[0] = 0xff;
    frame[1] = 0xe0 | (0b11 << 3) | ((opts.layer ?? 1) << 1) | 1; // sync, MPEG-1, layer, no CRC
    frame[2] = (opts.index ?? 9) << 4;
    if (!opts.id3) return frame;
    const tag = Buffer.alloc(10 + opts.id3);
    tag.write('ID3');
    tag[3] = 4;
    tag[9] = opts.id3 & 0x7f;
    tag[8] = (opts.id3 >> 7) & 0x7f;
    return Buffer.concat([tag, frame]);
  };

  it('divides the size by the bit rate of the first frame', () => {
    assert.equal(mp3DurationSeconds(mp3(16_000 * 79)), 79);
    // Index 5 is 64 kbit/s, 8 000 bytes a second.
    assert.equal(mp3DurationSeconds(mp3(8_000 * 40, { index: 5 })), 40);
  });

  it('skips an ID3 tag in front of the first frame', () => {
    assert.equal(mp3DurationSeconds(mp3(16_000 * 10, { id3: 300 })), 10);
  });

  it('gives up (null) on a file that is not layer III or has no frame header', () => {
    assert.equal(mp3DurationSeconds(mp3(16_000, { layer: 2 })), null);
    assert.equal(mp3DurationSeconds(Buffer.alloc(5_000)), null);
    assert.equal(mp3DurationSeconds(Buffer.from('not audio')), null);
  });
});

describe('text to speech', () => {
  const restoreEnv = saveEnv(['OPENROUTER_API_KEY', 'BRIEFING_VOICE', 'BRIEFING_TTS_MODEL']);
  let restore: (() => void) | undefined;
  const audioResponse = (bytes = 30_000) => new Response(Buffer.alloc(bytes, 1), { headers: { 'content-type': 'audio/mpeg' } });

  before(() => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    delete process.env.BRIEFING_VOICE;
    delete process.env.BRIEFING_TTS_MODEL;
  });
  afterEach(() => restore?.());
  after(restoreEnv);

  it('asks ElevenLabs v4 Turbo for an MP3, with a delivery tag in front of the text', async () => {
    let auth: unknown;
    const m = mockFetch((_url, init) => {
      auth = (init.headers as Record<string, string>).Authorization;
      return audioResponse();
    });
    restore = m.restore;
    const audio = await synthesize('Dobré ráno, Karviná!');
    assert.equal(audio.length, 30_000);
    assert.equal(m.calls.length, 1);
    assert.equal(m.calls[0].url, 'https://openrouter.ai/api/v1/audio/speech');
    assert.deepEqual(m.calls[0].body, {
      model: 'elevenlabs/eleven-v4-turbo',
      voice: 'jessica',
      input: '[cheerfully] Dobré ráno, Karviná!',
      response_format: 'mp3',
    });
    assert.equal(auth, 'Bearer test-key');
  });

  it('takes the voice and the model from the environment', async () => {
    process.env.BRIEFING_VOICE = 'george';
    process.env.BRIEFING_TTS_MODEL = 'elevenlabs/eleven-v4';
    const m = mockFetch(() => audioResponse());
    restore = m.restore;
    await synthesize('x');
    assert.equal((m.calls[0].body as { voice: string }).voice, 'george');
    assert.equal((m.calls[0].body as { model: string }).model, 'elevenlabs/eleven-v4');
    delete process.env.BRIEFING_VOICE;
    delete process.env.BRIEFING_TTS_MODEL;
  });

  it('refuses a reply that is too small to be speech', async () => {
    const m = mockFetch(() => audioResponse(500));
    restore = m.restore;
    await assert.rejects(synthesize('x'), /only 500 bytes/);
  });

  it('surfaces the provider error and does not retry a client error', async () => {
    const m = mockFetch(() => jsonResponse({ error: { message: 'Voice not found' } }, 400));
    restore = m.restore;
    await assert.rejects(synthesize('x'), /HTTP 400: Voice not found/);
    assert.equal(m.calls.length, 1);
  });

  it('does not take a JSON body for audio, even with a 200', async () => {
    const m = mockFetch(() => jsonResponse({ error: { message: 'Provider returned error' } }));
    restore = m.restore;
    await assert.rejects(postBinary('https://openrouter.ai/x', {}, 'audio/', { maxAttempts: 1 }), /Provider returned error/);
  });

  it('retries a transient failure', async () => {
    let n = 0;
    const m = mockFetch(() => (++n === 1 ? new Response('busy', { status: 503 }) : audioResponse()));
    restore = m.restore;
    const audio = await postBinary('https://openrouter.ai/x', {}, 'audio/');
    assert.equal(audio.length, 30_000);
    assert.equal(m.calls.length, 2);
  });
});

/** A script of about 1 000 characters that satisfies every check. */
const goodScript = (date = 'pondělí devatenáctého října') =>
  `Dobré ráno, Karviná! Tady Ranní Karviňok a dnes je ${date}. ${'Krátká věta o dnešním dni. '.repeat(36)}Krásný den v Karviné!`;

const input: BriefingInput = {
  date: '2026-10-19',
  spokenDate: 'pondělí devatenáctého října',
  news: [],
  events: [],
  ongoing: [],
  weather: {
    now: { sky: 'Zataženo', temperature: 6, feelsLike: 4 },
    today: { sky: 'Zataženo', lowest: 6, highest: 9, rainChancePercent: 5, rainMm: 0, gustsMs: 7 },
    parts: [],
  },
  warnings: null,
};

describe('checkScript', () => {
  const date = 'pondělí devatenáctého října';

  it('passes a text with the date up front, a closing wish and nothing unreadable', () => {
    assert.deepEqual(checkScript(goodScript(), date), { hard: [], soft: [] });
  });

  it('matches the date regardless of case', () => {
    assert.deepEqual(checkScript(goodScript('Pondělí Devatenáctého Října'), date).hard, []);
  });

  it('treats a missing date as a hard failure: the broadcast must say today', () => {
    const { hard } = checkScript(goodScript('úterý dvacátého října'), date);
    assert.equal(hard.length, 1);
    assert.match(hard[0], /datum/);
  });

  it('does not accept the date if it only appears far down the text', () => {
    const late = `Dobré ráno! ${'Krátká věta o dnešním dni. '.repeat(36)}Dnes je ${date}. Krásný den v Karviné!`;
    assert.equal(checkScript(late, date).hard.length, 1);
  });

  it('flags digits and symbols the speech model reads badly, but only as soft problems', () => {
    const { hard, soft } = checkScript(goodScript().replace('Krátká', 'Za 5 minut, 12 °C a 30 % a [pauza]. Krátká'), date);
    assert.deepEqual(hard, []);
    assert.equal(soft.length, 2);
    assert.match(soft.join(' '), /číslice/);
    assert.match(soft.join(' '), /znaky/);
  });

  it('lets ordinary punctuation through: colons, dashes, quotes and brackets are read as pauses', () => {
    assert.deepEqual(checkScript(goodScript().replace('Krátká', 'Počasí: zataženo – a „sucho“ (zatím). Krátká'), date), { hard: [], soft: [] });
  });

  it('asks for a rewrite when the text is a bit off in length or lacks the closing wish, and fails when it is far off', () => {
    const short = `Dobré ráno! Dnes je ${date}. ${'Krátká věta o dnešním dni. '.repeat(20)}Krásný den v Karviné!`;
    assert.deepEqual(checkScript(short, date).hard, []);
    assert.equal(checkScript(short, date).soft.length, 1);
    assert.equal(checkScript(`Dnes je ${date}. Krásný den v Karviné!`, date).hard.length, 1);
    assert.equal(checkScript(goodScript() + ' Věta.'.repeat(400), date).hard.length, 1);
    assert.equal(checkScript(goodScript().replace('Krásný den v Karviné!', 'Nashledanou!'), date).soft.length, 1);
  });
});

describe('writeScript', () => {
  const restoreEnv = saveEnv(['OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'OPENROUTER_REASONING_EFFORT', 'BRIEFING_MODEL']);
  let restore: (() => void) | undefined;

  const chat = (script: string) =>
    jsonResponse({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ script }) } }],
      usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.001 },
    });
  type Body = { model: string; reasoning?: { effort: string }; messages: { role: string; content: string }[] };
  const isProofread = (b: unknown) => (b as Body).messages[0].content.startsWith('Jsi korektor');

  before(() => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    delete process.env.OPENROUTER_MODEL;
    delete process.env.OPENROUTER_REASONING_EFFORT;
    delete process.env.BRIEFING_MODEL;
  });
  afterEach(() => restore?.());
  after(restoreEnv);

  it('writes with Sonnet at low reasoning effort (it cannot run without reasoning) and then proofreads', async () => {
    const fixed = goodScript().replace('Krátká věta o dnešním dni.', 'Krátká věta o dnešním dni!');
    const m = mockFetch((_u, init) => chat(isProofread(JSON.parse(String(init.body))) ? fixed : goodScript()));
    restore = m.restore;
    const script = await writeScript(input);
    assert.equal(script, fixed, 'the proofread text is used');
    assert.equal(m.calls.length, 2);
    for (const c of m.calls) {
      const body = c.body as Body;
      assert.equal(body.model, DEFAULT_SCRIPT_MODEL);
      assert.equal(body.reasoning?.effort, 'low');
    }
    assert.match((m.calls[0].body as Body).messages[1].content, /"spokenDate": "pondělí devatenáctého října"/);
  });

  it('uses BRIEFING_MODEL when set', async () => {
    process.env.BRIEFING_MODEL = 'anthropic/claude-haiku-5.5';
    const m = mockFetch(() => chat(goodScript()));
    restore = m.restore;
    await writeScript(input);
    assert.equal((m.calls[0].body as Body).model, 'anthropic/claude-haiku-5.5');
    delete process.env.BRIEFING_MODEL;
  });

  it('asks once for a rewrite when the first draft has digits, quoting the draft and its problems', async () => {
    const draft = goodScript().replace('Krátká', 'V 17:30 začíná film. Krátká');
    let drafts = 0;
    const m = mockFetch((_u, init) => {
      const body = JSON.parse(String(init.body));
      if (isProofread(body)) return chat(goodScript());
      return chat(++drafts === 1 ? draft : goodScript());
    });
    restore = m.restore;
    assert.equal(await writeScript(input), goodScript());
    assert.equal(m.calls.length, 3);
    const retry = (m.calls[1].body as Body).messages[1].content;
    assert.match(retry, /Předchozí návrh/);
    assert.match(retry, /V 17:30 začíná film/);
    assert.match(retry, /číslice/);
  });

  it('keeps a text with only minor problems after the rewrite, and fails when the date is still missing', async () => {
    const digits = goodScript().replace('Krátká', 'Za 5 minut. Krátká');
    let m = mockFetch(() => chat(digits));
    restore = m.restore;
    assert.equal(await writeScript(input), digits);
    assert.equal(m.calls.length, 2, 'no proofreading of a text that already needed a rewrite');
    m.restore();

    m = mockFetch(() => chat(goodScript('úterý dvacátého října')));
    restore = m.restore;
    await assert.rejects(writeScript(input), /unusable.*datum/);
    assert.equal(m.calls.length, 2);
  });

  it('ignores a proofread text that is much shorter, or that cannot be fetched', async () => {
    let m = mockFetch((_u, init) => chat(isProofread(JSON.parse(String(init.body))) ? goodScript().slice(0, 700) + ' Krásný den v Karviné!' : goodScript()));
    restore = m.restore;
    assert.equal(await writeScript(input), goodScript());
    m.restore();

    m = mockFetch((_u, init) => (isProofread(JSON.parse(String(init.body))) ? jsonResponse({ error: { message: 'nope' } }, 400) : chat(goodScript())));
    restore = m.restore;
    assert.equal(await writeScript(input), goodScript());
  });

  it('puts every part of the day into the prompt as JSON', () => {
    const prompt = buildPrompt({
      ...input,
      news: [{ when: 'dnes', source: 'Polar', topic: 'město', title: 'Nový park', perex: 'Otevřeli ho.' }],
      warnings: ['Silný vítr (žlutá výstraha)'],
    });
    for (const part of ['"title": "Nový park"', '"warnings": [', 'Silný vítr (žlutá výstraha)', '"weather"', '"ongoing"']) {
      assert.ok(prompt.includes(part), part);
    }
    assert.ok(!prompt.includes('Předchozí návrh'));
  });
});

describe('what the briefing is made from', () => {
  type Op = [string, unknown[]];
  /** A Supabase query builder that records the calls made on it and resolves to `rows` when awaited. */
  function fakeDb(tables: Record<string, unknown[]>) {
    const queries: { table: string; ops: Op[] }[] = [];
    const db = {
      from: (table: string) => {
        const ops: Op[] = [];
        queries.push({ table, ops });
        const builder: unknown = new Proxy(
          {},
          {
            get: (_t, name: string) =>
              name === 'then'
                ? (resolve: (v: unknown) => void) => resolve({ data: tables[table], error: null })
                : (...args: unknown[]) => {
                    ops.push([name, args]);
                    return builder;
                  },
          },
        );
        return builder;
      },
    };
    return { db: db as never, queries };
  }
  const has = (ops: Op[], name: string, ...args: unknown[]) => ops.some(([n, a]) => n === name && JSON.stringify(a) === JSON.stringify(args));

  describe('news', () => {
    const row = (published_at: string, over: Record<string, unknown> = {}) => ({
      title: 'Titulek',
      summary: 'Perex',
      source_label: 'Polar',
      category: 'mesto',
      published_at,
      ...over,
    });

    it("asks for the city's own articles since yesterday 00:00 Prague, newest first, without the monthly magazine", async () => {
      const { db, queries } = fakeDb({ news: [] });
      await collectNews(db, '2026-10-19');
      const ops = queries[0].ops;
      assert.ok(has(ops, 'neq', 'source', 'zpravodaj'));
      assert.ok(has(ops, 'eq', 'scope', 'karvina'));
      // Prague is on summer time (UTC+2) on 18 October.
      assert.ok(has(ops, 'gte', 'published_at', '2026-10-17T22:00:00.000Z'));
      assert.ok(has(ops, 'order', 'published_at', { ascending: false }));
    });

    it('labels each article today or yesterday by the Prague day, and shortens and labels the rest', async () => {
      const { db } = fakeDb({
        news: [
          row('2026-10-19T03:00:00Z'),
          row('2026-10-18T22:30:00Z', { summary: 'x'.repeat(500), category: 'krimi' }), // 00:30 on the 19th in Prague
          row('2026-10-18T09:00:00Z', { summary: null, category: null }),
        ],
      });
      const news = await collectNews(db, '2026-10-19');
      assert.deepEqual(news.map((n) => n.when), ['dnes', 'dnes', 'včera']);
      assert.equal(news[1].topic, 'krimi a nehody');
      assert.equal(news[1].perex?.length, 300);
      assert.ok(news[1].perex?.endsWith('…'));
      assert.equal(news[2].perex, null);
      assert.equal(news[2].topic, 'ostatní');
    });

    it('reports a database error', async () => {
      const db = { from: () => new Proxy({}, { get: (_t, n) => (n === 'then' ? (r: (v: unknown) => void) => r({ data: null, error: { message: 'boom' } }) : () => db.from()) }) };
      await assert.rejects(collectNews(db as never, '2026-10-19'), /Cannot read news: boom/);
    });
  });

  describe('events', () => {
    const event = (over: Record<string, unknown> = {}) => ({
      title: 'Dokonalý den',
      title_key: 'dokonaly den',
      venue: 'Kino Centrum',
      start_time: '17:30',
      price: null,
      category: 'kino',
      target_audience: 'dospeli',
      is_long_running: false,
      description: 'Popis.',
      ...over,
    });

    it('folds the showings of one film into one entry, earliest first, with no-time events last', () => {
      const grouped = groupEvents(
        [
          event({ title: 'Beseda', title_key: 'beseda', start_time: null, category: 'prednasky-besedy' }),
          event({ start_time: '20:00' }),
          event({ title: 'Anora', title_key: 'anora', start_time: '18:00' }),
          event({ start_time: '17:30' }),
          event({ start_time: '17:30' }),
        ],
        10,
      );
      assert.deepEqual(grouped.map((e) => [e.title, e.times]), [
        ['Dokonalý den', ['17:30', '20:00']],
        ['Anora', ['18:00']],
        ['Beseda', []],
      ]);
      assert.equal(grouped[0].kind, 'kino');
      assert.equal(grouped[2].kind, 'přednáška nebo beseda');
    });

    it('names an audience only when it is not the adult default, and caps the list', () => {
      const grouped = groupEvents(
        [event({ target_audience: 'deti', title_key: 'a', title: 'A' }), event({ title_key: 'b', title: 'B' }), event({ title_key: 'c', title: 'C' })],
        2,
      );
      assert.equal(grouped.length, 2);
      assert.equal(grouped.find((e) => e.title === 'A')?.audience, 'děti');
      assert.equal(grouped.find((e) => e.title === 'B')?.audience, null);
    });

    it('reads what runs on the day and separates the long-running ones', async () => {
      const { db, queries } = fakeDb({
        events: [event(), event({ title: 'Výstava', title_key: 'vystava', is_long_running: true, start_time: null, category: 'vystavy' })],
      });
      const { events, ongoing } = await collectEvents(db, '2026-10-19');
      assert.ok(has(queries[0].ops, 'lte', 'start_date', '2026-10-19'));
      assert.ok(has(queries[0].ops, 'gte', 'last_date', '2026-10-19'));
      assert.deepEqual(events.map((e) => e.title), ['Dokonalý den']);
      assert.deepEqual(ongoing.map((e) => e.title), ['Výstava']);
    });
  });

  describe('weather', () => {
    const forecast = parseForecast(JSON.parse(fixture('open-meteo.json')));
    const today = forecast.daily[0].date;

    it('turns a forecast into rounded numbers, Czech sky words and three parts of the day', () => {
      const w = summariseWeather(forecast, today);
      assert.equal(w.today.highest, Math.round(forecast.daily[0].temperatureMax));
      assert.equal(w.today.lowest, Math.round(forecast.daily[0].temperatureMin));
      assert.equal(w.now.temperature, Math.round(forecast.current.temperature));
      assert.deepEqual(w.parts.map((p) => p.name), ['dopoledne', 'odpoledne', 'večer']);
      for (const p of w.parts) assert.ok(p.from <= p.to);
      assert.equal(typeof w.today.sky, 'string');
      assert.ok(!('sunrise' in w.today), 'no sunrise filler');
    });

    it('fails when the forecast does not reach the day', () => {
      assert.throws(() => summariseWeather(forecast, '2030-01-01'), /no entry for 2030-01-01/);
    });

    it('names the sky that most hours of a stretch share, and the later one on a tie', () => {
      const hour = (h: number, weatherCode: number) => ({
        time: `2026-10-19T${String(h).padStart(2, '0')}:00`,
        temperature: h,
        precipitationProbability: h === 7 ? 70 : 10,
        precipitation: 0,
        weatherCode,
        windSpeed: 3,
        isDay: true,
      });
      const f: Forecast = {
        ...forecast,
        daily: [{ ...forecast.daily[0], date: '2026-10-19' }],
        // 6–8 rain (3 h) against 9–11 overcast (3 h): a tie, so the clearing sky wins.
        hourly: [6, 7, 8].map((h) => hour(h, 61)).concat([9, 10, 11].map((h) => hour(h, 3))),
      };
      const morning = summariseWeather(f, '2026-10-19').parts[0];
      assert.equal(morning.sky, 'Zataženo');
      assert.equal(morning.rainChancePercent, 70);
      assert.deepEqual([morning.from, morning.to], [6, 11]);
    });
  });

  describe('warnings', () => {
    const now = new Date('2026-10-19T04:00:00Z');
    const alert = (over: Record<string, unknown> = {}) => ({
      event: 'Silný vítr',
      kind: 'warning',
      level: 2,
      onset: '2026-10-19T05:00:00.000Z',
      expires: '2026-10-19T18:00:00.000Z',
      description: '',
      instruction: '',
      url: '',
      ...over,
    });
    const storageWith = (file: unknown | null) =>
      ({
        from: () => ({
          download: async () => (file === null ? { data: null, error: { message: 'Object not found' } } : { data: new Blob([JSON.stringify(file)]), error: null }),
        }),
      }) as never;
    const fresh = (alerts: unknown[]) => ({ fetchedAt: '2026-10-19T03:30:00.000Z', sent: '2026-10-19T03:00:00.000Z', alerts });

    it('lists the warnings in force with their colour', async () => {
      assert.deepEqual(await collectWarnings(storageWith(fresh([alert(), alert({ event: 'Vysoké teploty', level: 3 })])), now), [
        'Vysoké teploty (oranžová výstraha)',
        'Silný vítr (žlutá výstraha)',
      ]);
    });

    it('says "none" (an empty list) only when a fresh file says so, leaving out outlooks and expired warnings', async () => {
      assert.deepEqual(await collectWarnings(storageWith(fresh([])), now), []);
      const ignored = [alert({ kind: 'outlook', level: null }), alert({ expires: '2026-10-19T03:00:00.000Z' })];
      assert.deepEqual(await collectWarnings(storageWith(fresh(ignored)), now), []);
    });

    it('says "unknown" (null) for a missing, stale or unreadable file: never "no warnings"', async () => {
      assert.equal(await collectWarnings(storageWith(null), now), null);
      assert.equal(await collectWarnings(storageWith({ ...fresh([]), fetchedAt: '2026-10-18T12:45:11.603Z' }), now), null);
      assert.equal(await collectWarnings(storageWith({ nonsense: true }), now), null);
    });
  });
});

describe('storing the briefing', () => {
  type Upload = { bucket: string; key: string; options: Record<string, unknown>; body: Buffer };
  function fakeStorage(opts: { bucketError?: string; uploadError?: string; files?: string[]; manifest?: unknown; listError?: string } = {}) {
    const log = { created: [] as unknown[], uploads: [] as Upload[], removed: [] as string[][] };
    const storage = {
      getBucket: async () => (opts.bucketError ? { data: null, error: { message: opts.bucketError } } : { data: {}, error: null }),
      createBucket: async (name: string, options: unknown) => {
        log.created.push([name, options]);
        return { data: {}, error: null };
      },
      from: (bucket: string) => ({
        upload: async (key: string, body: Buffer, options: Record<string, unknown>) => {
          log.uploads.push({ bucket, key, body, options });
          return opts.uploadError ? { data: null, error: { message: opts.uploadError } } : { data: {}, error: null };
        },
        download: async () => {
          if (opts.manifest === undefined) return { data: null, error: { message: 'Object not found' } };
          return { data: new Blob([typeof opts.manifest === 'string' ? opts.manifest : JSON.stringify(opts.manifest)]), error: null };
        },
        list: async () => (opts.listError ? { data: null, error: { message: opts.listError } } : { data: (opts.files ?? []).map((name) => ({ name })), error: null }),
        remove: async (names: string[]) => {
          log.removed.push(names);
          return { data: [], error: null };
        },
      }),
    };
    return { storage: storage as never, log };
  }

  const audio = Buffer.from('fake mp3 bytes');
  const b = { date: '2026-10-19', audio, script: 'Dobré ráno, Karviná!', durationSeconds: 78.9 };
  const now = new Date('2026-10-19T04:21:00Z');

  it("names the audio by day and content, so a regenerated briefing is a new file no cache can confuse with the old one", () => {
    assert.match(audioObjectName('2026-10-19', audio), /^2026-10-19-[0-9a-f]{8}\.mp3$/);
    assert.equal(audioObjectName('2026-10-19', audio), audioObjectName('2026-10-19', Buffer.from(audio)));
    assert.notEqual(audioObjectName('2026-10-19', audio), audioObjectName('2026-10-19', Buffer.from('other')));
  });

  it('uploads the audio first and then the manifest that names it', async () => {
    const { storage, log } = fakeStorage();
    const file = await storeBriefing(storage, b, now);
    assert.deepEqual(log.uploads.map((u) => u.key), [file.audio, 'latest.json']);
    assert.deepEqual(log.uploads[0].options, { contentType: 'audio/mpeg', cacheControl: '31536000', upsert: true });
    assert.deepEqual(log.uploads[1].options, { contentType: 'application/json', cacheControl: '300', upsert: true });
    assert.ok(log.uploads.every((u) => u.bucket === BRIEFING_BUCKET));
    assert.deepEqual(JSON.parse(log.uploads[1].body.toString('utf8')), {
      date: '2026-10-19',
      generatedAt: '2026-10-19T04:21:00.000Z',
      audio: file.audio,
      durationSeconds: 79,
      script: 'Dobré ráno, Karviná!',
    });
    // What was stored is what the browser accepts.
    assert.deepEqual(parseBriefingFile(JSON.parse(log.uploads[1].body.toString('utf8'))), file);
  });

  it('creates the public bucket for audio and JSON the first time, and fails loudly on other problems', async () => {
    const { storage, log } = fakeStorage({ bucketError: 'Bucket not found' });
    await storeBriefing(storage, b, now);
    assert.deepEqual(log.created, [['briefing', { public: true, allowedMimeTypes: ['audio/mpeg', 'application/json'] }]]);
    await assert.rejects(storeBriefing(fakeStorage({ bucketError: 'JWT expired' }).storage, b, now), /Cannot read the briefing bucket: JWT expired/);
    await assert.rejects(storeBriefing(fakeStorage({ uploadError: 'quota' }).storage, b, now), /Cannot store .*\.mp3: quota/);
  });

  it('removes audio older than 14 days and leaves the manifest, recent files and strangers alone', async () => {
    const files = ['latest.json', '2026-10-04-aaaaaaaa.mp3', '2026-10-05-bbbbbbbb.mp3', '2026-10-19-cccccccc.mp3', 'notes.txt', '2026-09-01-dddddddd.mp3'];
    const { storage, log } = fakeStorage({ files });
    assert.equal(await pruneOld(storage, '2026-10-19'), 2);
    // 5 October is exactly 14 days old and stays; 4 October is the first to go.
    assert.deepEqual(log.removed, [['2026-10-04-aaaaaaaa.mp3', '2026-09-01-dddddddd.mp3']]);
  });

  it('never fails a run over housekeeping', async () => {
    assert.equal(await pruneOld(fakeStorage({ listError: 'timeout' }).storage, '2026-10-19'), 0);
    // And the briefing is still stored when the listing fails.
    const { storage, log } = fakeStorage({ listError: 'timeout' });
    await storeBriefing(storage, b, now);
    assert.equal(log.uploads.length, 2);
  });

  it('reads the current briefing: none yet, a good one, a stranger, or a real error', async () => {
    assert.equal(await readCurrent(fakeStorage().storage), null);
    const stored: BriefingFile = { date: '2026-10-19', generatedAt: now.toISOString(), audio: '2026-10-19-aaaaaaaa.mp3', durationSeconds: 79, script: 'x' };
    assert.deepEqual(await readCurrent(fakeStorage({ manifest: stored }).storage), stored);
    assert.equal(await readCurrent(fakeStorage({ manifest: 'not json' }).storage), null);
    assert.equal(await readCurrent(fakeStorage({ manifest: { date: 'x' } }).storage), null);
    const broken = fakeStorage();
    (broken.storage as { from: () => unknown }).from = () => ({ download: async () => ({ data: null, error: { message: 'JWT expired' } }) });
    await assert.rejects(readCurrent(broken.storage), /Cannot read latest.json: JWT expired/);
  });
});
