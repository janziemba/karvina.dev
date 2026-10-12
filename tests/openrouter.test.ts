import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { z } from 'zod';
import { chatJson, OpenRouterError, usageSummary } from '../server/lib/openrouter';
import { jsonResponse, mockFetch, saveEnv } from './helpers';

const schema = z.object({ results: z.array(z.object({ index: z.number(), title: z.string() })) });
const ok = (content: string, extra: Record<string, unknown> = {}) =>
  jsonResponse({
    choices: [{ finish_reason: 'stop', message: { content } }],
    usage: { prompt_tokens: 100, completion_tokens: 20, cost: 0.0001 },
    ...extra,
  });

describe('chatJson', () => {
  const restoreEnv = saveEnv(['OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'OPENROUTER_REASONING_EFFORT']);
  let restore: (() => void) | undefined;

  before(() => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    delete process.env.OPENROUTER_MODEL;
    delete process.env.OPENROUTER_REASONING_EFFORT;
  });
  afterEach(() => restore?.());
  after(restoreEnv);

  it('sends a strict JSON-schema request with reasoning off and returns validated output', async () => {
    const m = mockFetch(() => ok('{"results":[{"index":0,"title":"Anora"}]}'));
    restore = m.restore;
    const out = await chatJson({ system: 'sys', prompt: 'usr', schema, schemaName: 'titles' });
    assert.deepEqual(out, { results: [{ index: 0, title: 'Anora' }] });

    const body = m.calls[0].body as Record<string, any>;
    assert.equal(m.calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(body.model, 'anthropic/claude-haiku-5.5');
    assert.deepEqual(body.reasoning, { effort: 'none' });
    assert.equal(body.response_format.type, 'json_schema');
    assert.equal(body.response_format.json_schema.strict, true);
    assert.equal(body.response_format.json_schema.schema.$schema, undefined);
    assert.deepEqual(body.provider, { require_parameters: true });
    assert.deepEqual(body.messages.map((x: { role: string }) => x.role), ['system', 'user']);
  });

  it('honours model and reasoning overrides, and "default" omits the reasoning setting', async () => {
    process.env.OPENROUTER_MODEL = 'some/model';
    process.env.OPENROUTER_REASONING_EFFORT = 'default';
    const m = mockFetch(() => ok('{"results":[]}'));
    restore = () => {
      m.restore();
      delete process.env.OPENROUTER_MODEL;
      delete process.env.OPENROUTER_REASONING_EFFORT;
    };
    await chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' });
    const body = m.calls[0].body as Record<string, unknown>;
    assert.equal(body.model, 'some/model');
    assert.ok(!('reasoning' in body));
  });

  it('accepts JSON wrapped in a markdown code fence', async () => {
    const m = mockFetch(() => ok('```json\n{"results":[]}\n```'));
    restore = m.restore;
    assert.deepEqual(await chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' }), { results: [] });
  });

  it('retries once when the answer does not match the schema', async () => {
    let n = 0;
    const m = mockFetch(() => ok(++n === 1 ? '{"nope":true}' : '{"results":[]}'));
    restore = m.restore;
    await chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' });
    assert.equal(m.calls.length, 2);
  });

  it('gives up after a second invalid answer', async () => {
    const m = mockFetch(() => ok('not json at all'));
    restore = m.restore;
    await assert.rejects(chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' }));
    assert.equal(m.calls.length, 2);
  });

  it('fails fast when the output was cut off by the token limit', async () => {
    const m = mockFetch(() => jsonResponse({ choices: [{ finish_reason: 'length', message: { content: '{"res' } }] }));
    restore = m.restore;
    await assert.rejects(chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' }), /truncated/);
    assert.equal(m.calls.length, 1);
  });

  it('retries transient errors (429 with Retry-After: 0) and then succeeds', async () => {
    let n = 0;
    const m = mockFetch(() =>
      ++n === 1
        ? jsonResponse({ error: { code: 429, message: 'slow down' } }, 429, { 'retry-after': '0' })
        : ok('{"results":[]}'),
    );
    restore = m.restore;
    await chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' });
    assert.equal(m.calls.length, 2);
  });

  it('does not retry client errors such as an invalid key', async () => {
    const m = mockFetch(() => jsonResponse({ error: { code: 401, message: 'No auth credentials' } }, 401));
    restore = m.restore;
    await assert.rejects(
      chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' }),
      (e: unknown) => e instanceof OpenRouterError && e.status === 401 && !e.retryable,
    );
    assert.equal(m.calls.length, 1);
  });

  it('treats an error object inside a 200 response as a failure', async () => {
    const m = mockFetch(() => jsonResponse({ error: { code: 401, message: 'bad key' } }, 200));
    restore = m.restore;
    await assert.rejects(chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' }), /bad key/);
  });

  it('records token usage and cost per model', async () => {
    const before = usageSummary().find((u) => u.model === 'anthropic/claude-haiku-5.5')?.calls ?? 0;
    const m = mockFetch(() => ok('{"results":[]}'));
    restore = m.restore;
    await chatJson({ system: 's', prompt: 'p', schema, schemaName: 't' });
    const row = usageSummary().find((u) => u.model === 'anthropic/claude-haiku-5.5');
    assert.equal(row?.calls, before + 1);
    assert.ok((row?.costUsd ?? 0) >= 0.0001);
  });
});
