import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { classifyEvents, refineAudience } from '../server/lib/classify';
import { jsonResponse, makeEvent, mockFetch, saveEnv } from './helpers';

type Answers = { category?: [string, number]; audience?: [string, number] };

function decisions({ category, audience = ['dospeli', 0.9] }: Answers) {
  return jsonResponse({
    answers: {
      ...(category ? { category: { type: 'choice', choice: category[0], confidence: category[1] } } : {}),
      audience: { type: 'choice', choice: audience[0], confidence: audience[1] },
    },
    usage: { input_tokens: 400, output_tokens: 10, cost: 0.00002 },
  });
}

const asked = (body: unknown) => Object.keys((body as { questions: object }).questions);

describe('classifyEvents (Jev)', () => {
  const restoreEnv = saveEnv(['OPENROUTER_API_KEY']);
  let restore: (() => void) | undefined;

  before(() => {
    process.env.OPENROUTER_API_KEY = 'test-key';
  });
  afterEach(() => restore?.());
  after(restoreEnv);

  it('applies Jev category and audience', async () => {
    const m = mockFetch(() => decisions({ category: ['divadlo', 0.95], audience: ['deti', 0.97] }));
    restore = m.restore;
    const [out] = await classifyEvents([makeEvent({ title: 'Otesánek', category: 'ostatni' })]);
    assert.equal(out.category, 'divadlo');
    assert.equal(out.targetAudience, 'deti');
  });

  it('classifies identical events only once', async () => {
    const m = mockFetch(() => decisions({ category: ['divadlo', 0.95] }));
    restore = m.restore;
    const events = [1, 2, 3].map((n) => makeEvent({ id: String(n).repeat(20), title: 'Otesánek', time: `1${n}:00` }));
    const out = await classifyEvents(events);
    assert.equal(m.calls.length, 1);
    assert.ok(out.every((e) => e.category === 'divadlo'));
  });

  it('keeps the fixed category of cinema/sport sources and only asks about the audience', async () => {
    const m = mockFetch(() => decisions({ audience: ['deti', 0.9] }));
    restore = m.restore;
    const [film, match] = await classifyEvents([
      makeEvent({ source: 'kino-centrum', title: 'Rammstein – Live in Mexico City', category: 'kino' }),
      makeEvent({ id: 'b'.repeat(20), source: 'livesport', title: 'Karviná – Slavia', category: 'sport' }),
    ]);
    assert.deepEqual(m.calls.map((c) => asked(c.body)), [['audience'], ['audience']]);
    assert.equal(film.category, 'kino');
    assert.equal(match.category, 'sport');
    assert.equal(film.targetAudience, 'deti');
  });

  it('prefers the keyword heuristic over a low-confidence Jev category', async () => {
    const m = mockFetch(() => decisions({ category: ['sport', 0.3] }));
    restore = m.restore;
    const [out] = await classifyEvents([makeEvent({ title: 'Koncert', category: 'koncerty' })]);
    assert.equal(out.category, 'koncerty');
  });

  it('uses a low-confidence Jev category when the heuristic found nothing', async () => {
    const m = mockFetch(() => decisions({ category: ['vystavy', 0.3] }));
    restore = m.restore;
    const [out] = await classifyEvents([makeEvent({ title: 'Něco', category: 'ostatni' })]);
    assert.equal(out.category, 'vystavy');
  });

  it('falls back to heuristics and the default audience when Jev fails for one event', async () => {
    const m = mockFetch(() => jsonResponse({ error: { code: 400, message: 'bad request' } }, 400));
    restore = m.restore;
    const [out] = await classifyEvents([makeEvent({ category: 'koncerty' })]);
    assert.equal(out.category, 'koncerty');
    assert.equal(out.targetAudience, 'dospeli');
  });

  it('stops calling the API after authentication or payment errors', async () => {
    const m = mockFetch(() => jsonResponse({ error: { code: 402, message: 'Insufficient credits' } }, 402));
    restore = m.restore;
    const events = Array.from({ length: 12 }, (_, n) => makeEvent({ id: String(n).padStart(20, '0'), title: `Akce ${n}` }));
    const out = await classifyEvents(events);
    assert.ok(m.calls.length < events.length, `expected fewer than ${events.length} calls, got ${m.calls.length}`);
    assert.ok(out.every((e) => e.targetAudience === 'dospeli'));
  });

  it('ignores a torn audience answer and keeps the default', async () => {
    const m = mockFetch(() => decisions({ category: ['kino', 0.9], audience: ['mladistvi', 0.37] }));
    restore = m.restore;
    const [out] = await classifyEvents([makeEvent({ title: 'Sny', category: 'kino' })]);
    assert.equal(out.targetAudience, 'dospeli');
  });

  it('accepts a non-default audience once Jev is reasonably sure', async () => {
    const m = mockFetch(() => decisions({ category: ['kino', 0.9], audience: ['deti', 0.61] }));
    restore = m.restore;
    const [out] = await classifyEvents([makeEvent({ title: 'Mimoni a monstra', category: 'kino' })]);
    assert.equal(out.targetAudience, 'deti');
  });

  it('skips Jev entirely without an API key', async () => {
    delete process.env.OPENROUTER_API_KEY;
    const m = mockFetch(() => decisions({ category: ['divadlo', 1] }));
    restore = () => {
      m.restore();
      process.env.OPENROUTER_API_KEY = 'test-key';
    };
    const [out] = await classifyEvents([makeEvent({ category: 'koncerty' })]);
    assert.equal(m.calls.length, 0);
    assert.equal(out.category, 'koncerty');
    assert.equal(out.targetAudience, 'dospeli');
  });
});

describe('refineAudience', () => {
  const restoreEnv = saveEnv(['OPENROUTER_API_KEY']);
  let restore: (() => void) | undefined;

  before(() => {
    process.env.OPENROUTER_API_KEY = 'test-key';
  });
  afterEach(() => restore?.());
  after(restoreEnv);

  const film = (over = {}) =>
    makeEvent({ id: 'f'.repeat(20), source: 'kino-centrum', category: 'kino', targetAudience: 'dospeli', title: 'Mimoni a monstra', ...over });

  it('asks only the audience question, and only about the events it is told to', async () => {
    const m = mockFetch(() => decisions({ audience: ['deti', 0.9] }));
    restore = m.restore;
    const other = film({ id: 'e'.repeat(20), title: 'Jiný film' });
    const [a, b] = await refineAudience([film(), other], new Set([film().id]));
    assert.deepEqual(m.calls.map((c) => asked(c.body)), [['audience']]);
    assert.equal(a.targetAudience, 'deti');
    assert.equal(b.targetAudience, 'dospeli'); // not asked, untouched
  });

  it('keeps the existing audience unless the new answer is clearly sure', async () => {
    for (const [confidence, expected] of [[0.3, 'dospeli'], [0.61, 'dospeli'], [0.92, 'deti']] as const) {
      const m = mockFetch(() => decisions({ audience: ['deti', confidence] }));
      restore = m.restore;
      const [out] = await refineAudience([film()], new Set([film().id]));
      assert.equal(out.targetAudience, expected, `confidence ${confidence}`);
      m.restore();
    }
  });

  it('can move an event back to the general audience when the synopsis says so', async () => {
    const m = mockFetch(() => decisions({ audience: ['dospeli', 0.9] }));
    restore = m.restore;
    const [out] = await refineAudience([film({ title: 'Nepijte tu vodu!', targetAudience: 'deti' })], new Set([film().id]));
    assert.equal(out.targetAudience, 'dospeli');
  });

  it('makes no request when there is nothing to refine', async () => {
    const m = mockFetch(() => decisions({ audience: ['deti', 0.9] }));
    restore = m.restore;
    const events = [film()];
    assert.equal(await refineAudience(events, new Set()), events);
    assert.equal(m.calls.length, 0);
  });

  it('leaves the events alone when Jev fails', async () => {
    const m = mockFetch(() => jsonResponse({ error: { code: 400, message: 'bad request' } }, 400));
    restore = m.restore;
    const [out] = await refineAudience([film()], new Set([film().id]));
    assert.equal(out.targetAudience, 'dospeli');
  });
});
