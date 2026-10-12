import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { askChoices } from '../server/lib/jev';
import { OpenRouterError } from '../server/lib/openrouter';
import { jsonResponse, mockFetch, saveEnv } from './helpers';

const questions = {
  category: { instructions: 'Which category?', options: { koncerty: 'Concert', kino: 'Film screening' } },
};
const answer = (choice: string, confidence = 0.9) =>
  jsonResponse({
    id: 'gen-dec-1',
    model: 'typesafe/jev-1.13-20260917',
    answers: { category: { type: 'choice', choice, confidence, probabilities: { koncerty: 0.1, kino: 0.9 } } },
    usage: { input_tokens: 500, output_tokens: 20, cost: 0.00002 },
  });

describe('askChoices (Jev Decisions API)', () => {
  const restoreEnv = saveEnv(['OPENROUTER_API_KEY', 'JEV_MODEL']);
  let restore: (() => void) | undefined;

  before(() => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    delete process.env.JEV_MODEL;
  });
  afterEach(() => restore?.());
  after(restoreEnv);

  it('posts the state and choice questions to the decisions endpoint', async () => {
    const m = mockFetch(() => answer('kino'));
    restore = m.restore;
    const out = await askChoices({ event: { title: 'Anora' } }, questions);

    assert.deepEqual(out, { category: { choice: 'kino', confidence: 0.9 } });
    assert.equal(m.calls[0].url, 'https://openrouter.ai/api/alpha/decisions');
    assert.deepEqual(m.calls[0].body, {
      model: 'typesafe/jev-1.13',
      state: { event: { title: 'Anora' } },
      questions: {
        category: {
          type: 'choice',
          instructions: 'Which category?',
          criteria: { koncerty: 'Concert', kino: 'Film screening' },
        },
      },
    });
  });

  it('uses JEV_MODEL when set', async () => {
    process.env.JEV_MODEL = '~typesafe/jev-latest';
    const m = mockFetch(() => answer('kino'));
    restore = () => {
      m.restore();
      delete process.env.JEV_MODEL;
    };
    await askChoices({}, questions);
    assert.equal((m.calls[0].body as { model: string }).model, '~typesafe/jev-latest');
  });

  it('treats a missing confidence as zero (so callers fall back)', async () => {
    const m = mockFetch(() =>
      jsonResponse({ answers: { category: { type: 'choice', choice: 'kino' } }, usage: { input_tokens: 1, output_tokens: 0 } }),
    );
    restore = m.restore;
    assert.equal((await askChoices({}, questions)).category.confidence, 0);
  });

  it('rejects an option that was not offered', async () => {
    const m = mockFetch(() => answer('cirkus'));
    restore = m.restore;
    await assert.rejects(askChoices({}, questions), /unknown option "cirkus"/);
  });

  it('rejects a response that does not answer the question', async () => {
    const m = mockFetch(() => jsonResponse({ answers: {}, usage: { input_tokens: 1, output_tokens: 0 } }));
    restore = m.restore;
    await assert.rejects(askChoices({}, questions), /no choice answer/);
  });

  it('retries a rate limit and succeeds', async () => {
    let n = 0;
    const m = mockFetch(() =>
      ++n === 1 ? jsonResponse({ error: { code: 429, message: 'limit' } }, 429, { 'retry-after': '0' }) : answer('kino'),
    );
    restore = m.restore;
    assert.equal((await askChoices({}, questions)).category.choice, 'kino');
    assert.equal(m.calls.length, 2);
  });

  it('surfaces a payment problem immediately as a non-retryable error', async () => {
    const m = mockFetch(() => jsonResponse({ error: { code: 402, message: 'Insufficient credits' } }, 402));
    restore = m.restore;
    await assert.rejects(
      askChoices({}, questions),
      (e: unknown) => e instanceof OpenRouterError && e.status === 402,
    );
    assert.equal(m.calls.length, 1);
  });
});
