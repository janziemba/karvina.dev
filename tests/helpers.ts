import type { AggregatedEvent } from '../lib/types';

export function makeEvent(overrides: Partial<AggregatedEvent> = {}): AggregatedEvent {
  return {
    id: 'a'.repeat(20),
    title: 'Test event',
    start: '2099-01-10T12:00:00.000Z',
    url: 'https://example.com/e',
    source: 'medk',
    sourceLabel: 'MěDK Karviná',
    category: 'ostatni',
    ...overrides,
  };
}

/** Remembers the given environment variables; call the returned function to put them back. */
export function saveEnv(keys: string[]): () => void {
  const saved = keys.map((k) => [k, process.env[k]] as const);
  return () => {
    for (const [k, v] of saved) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
}

type FetchHandler =(url: string, init: RequestInit) => Response | Promise<Response>;

/** Replaces global fetch for the duration of a test; returns the recorded calls and a restore function. */
export function mockFetch(handler: FetchHandler) {
  const original = globalThis.fetch;
  const calls: { url: string; body: unknown }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : undefined });
    return handler(url, init);
  }) as typeof fetch;
  return { calls, restore: () => void (globalThis.fetch = original) };
}

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}
