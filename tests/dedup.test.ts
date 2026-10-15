import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { deduplicateCrossSources, mightBeDuplicate, normalize } from '../server/lib/dedup';
import { jsonResponse, makeEvent, mockFetch, saveEnv } from './helpers';

describe('normalize / mightBeDuplicate', () => {
  it('ignores case, diacritics and punctuation', () => {
    assert.equal(normalize('  Čaj o páté – Vol. 2! '), 'caj o pate vol 2');
  });

  it('flags equal, contained and similar titles, but not unrelated ones', () => {
    assert.ok(mightBeDuplicate(normalize('Anora'), normalize('FK: Anora')));
    assert.ok(mightBeDuplicate(normalize('Koncert skupiny Kabát'), normalize('Kabát koncert')));
    assert.ok(!mightBeDuplicate(normalize('Hamlet'), normalize('Pat a Mat')));
  });
});

describe('deduplicateCrossSources', () => {
  let restoreEnv: () => void;
  beforeEach(() => {
    restoreEnv = saveEnv(['OPENROUTER_API_KEY']);
    delete process.env.OPENROUTER_API_KEY; // exact matches must work without any model
  });
  afterEach(() => restoreEnv());

  it('merges the same event reported by two different sources and keeps the richer data', async () => {
    const medk = makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Koncert Kabát', description: 'Popis' });
    const fb = makeEvent({ id: '2'.repeat(20), source: 'facebook', title: 'koncert kabát', imageUrl: 'https://img/x.jpg' });
    const out = await deduplicateCrossSources([medk, fb]);
    assert.equal(out.length, 1);
    assert.equal(out[0].source, 'medk'); // higher priority source wins
    assert.equal(out[0].imageUrl, 'https://img/x.jpg'); // …but picks up the missing image
  });

  it('never merges entries from the same source (two screenings of one film on one day)', async () => {
    const a = makeEvent({ id: '1'.repeat(20), source: 'kino-centrum', title: 'Anora', time: '16:00' });
    const b = makeEvent({ id: '2'.repeat(20), source: 'kino-centrum', title: 'Anora', time: '19:00' });
    const out = await deduplicateCrossSources([a, b]);
    assert.equal(out.length, 2);
  });

  it('does not merge cross-source entries that start at clearly different times', async () => {
    const afternoon = makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Tlapková patrola', time: '16:00' });
    const evening = makeEvent({ id: '2'.repeat(20), source: 'kino-centrum', title: 'Tlapková patrola', time: '19:30' });
    assert.equal((await deduplicateCrossSources([afternoon, evening])).length, 2);
  });

  it('still merges them when the times only differ slightly or one is unknown', async () => {
    const a = makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Tlapková patrola', time: '19:00' });
    const b = makeEvent({ id: '2'.repeat(20), source: 'kino-centrum', title: 'Tlapková patrola', time: '19:30' });
    const c = makeEvent({ id: '3'.repeat(20), source: 'facebook', title: 'Tlapková patrola' });
    assert.equal((await deduplicateCrossSources([a, b, c])).length, 1);
  });

  it('does not merge events on different days', async () => {
    const a = makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Koncert Kabát', start: '2099-01-10T12:00:00.000Z' });
    const b = makeEvent({ id: '2'.repeat(20), source: 'facebook', title: 'Koncert Kabát', start: '2099-01-11T12:00:00.000Z' });
    assert.equal((await deduplicateCrossSources([a, b])).length, 2);
  });

  it('treats a multi-day event as present on each of its days', async () => {
    const exhibition = makeEvent({ id: '1'.repeat(20), source: 'rkka', title: 'Výstava fotografií', start: '2099-01-01T12:00:00.000Z', end: '2099-01-20T12:00:00.000Z' });
    const dup = makeEvent({ id: '2'.repeat(20), source: 'facebook', title: 'Výstava fotografií', start: '2099-01-10T12:00:00.000Z' });
    assert.equal((await deduplicateCrossSources([exhibition, dup])).length, 1);
  });

  it('returns the input untouched when nothing looks alike', async () => {
    const events = [makeEvent({ title: 'Hamlet', source: 'medk' }), makeEvent({ id: 'b'.repeat(20), title: 'Pat a Mat', source: 'facebook' })];
    assert.deepEqual(await deduplicateCrossSources([...events]), events);
  });
});

describe('deduplicateCrossSources (model judgement)', () => {
  const restoreEnv = saveEnv(['OPENROUTER_API_KEY']);
  let restore: (() => void) | undefined;

  before(() => {
    process.env.OPENROUTER_API_KEY = 'test-key';
  });
  afterEach(() => restore?.());
  after(restoreEnv);

  type Verdict = { pair: number; same: boolean; reason?: string };
  const answer = (verdicts: Verdict[]) => () =>
    jsonResponse({
      choices: [
        {
          finish_reason: 'stop',
          message: { content: JSON.stringify({ verdicts: verdicts.map((v) => ({ reason: 'důvod', ...v })) }) },
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 20, cost: 0.0001 },
    });

  // Titles differ (so the model is asked) but look alike (so they pass the cheap pre-filter).
  const pair = () => [
    makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Koncert Kabát', time: '19:00', venue: 'Obecní dům Družba', description: 'Velký koncert.' }),
    makeEvent({ id: '2'.repeat(20), source: 'facebook', title: 'Kabát – koncert', time: '19:00', venue: 'Park Boženy Němcové 988/2, Karviná' }),
  ];

  it('asks about numbered pairs and gives the model what it needs to judge them', async () => {
    const m = mockFetch(answer([{ pair: 1, same: true }]));
    restore = m.restore;
    const out = await deduplicateCrossSources(pair());
    assert.equal(out.length, 1);
    assert.equal(out[0].source, 'medk');

    const prompt = (m.calls[0].body as { messages: { content: string }[] }).messages[1].content;
    assert.match(prompt, /^Pár 1:/);
    assert.match(prompt, /místo: Park Boženy Němcové 988\/2, Karviná/); // an address, to be recognised as the same place
    assert.match(prompt, /místo: Obecní dům Družba/);
    assert.match(prompt, /popis: Velký koncert\./);
    assert.match(prompt, /začátek: 19:00/);
    assert.match(prompt, /zdroj: MěDK Karviná/);
  });

  it('keeps both events when the model says they are different', async () => {
    const m = mockFetch(answer([{ pair: 1, same: false }]));
    restore = m.restore;
    assert.equal((await deduplicateCrossSources(pair())).length, 2);
  });

  it('keeps both events when the model skips the pair or numbers one that was not asked', async () => {
    const m = mockFetch(answer([{ pair: 7, same: true }, { pair: 0, same: true }]));
    restore = m.restore;
    assert.equal((await deduplicateCrossSources(pair())).length, 2);
  });

  it('does not merge when the model contradicts itself about one pair', async () => {
    const m = mockFetch(answer([{ pair: 1, same: true }, { pair: 1, same: false }]));
    restore = m.restore;
    assert.equal((await deduplicateCrossSources(pair())).length, 2);
  });

  it('judges each pair on its own number when several are asked at once', async () => {
    const events = [
      ...pair(),
      makeEvent({ id: '3'.repeat(20), source: 'medk', title: 'Pohádka o Smolíčkovi', time: '10:00' }),
      makeEvent({ id: '4'.repeat(20), source: 'facebook', title: 'Smolíček – pohádka', time: '10:00' }),
    ];
    const m = mockFetch(answer([{ pair: 1, same: false }, { pair: 2, same: true }]));
    restore = m.restore;
    const out = await deduplicateCrossSources(events);
    assert.equal(m.calls.length, 1);
    assert.deepEqual(out.map((e) => e.id).sort(), ['1'.repeat(20), '2'.repeat(20), '3'.repeat(20)]);
  });

  it('keeps everything when the model call fails', async () => {
    const m = mockFetch(() => jsonResponse({ error: { code: 400, message: 'bad request' } }, 400));
    restore = m.restore;
    assert.equal((await deduplicateCrossSources(pair())).length, 2);
  });
});
