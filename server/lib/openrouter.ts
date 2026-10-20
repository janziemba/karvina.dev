/**
 * Minimal OpenRouter client used by the scraper pipeline.
 *
 * - `chatJson`  – structured JSON output from a (cheap) chat model, validated with zod.
 * - `postJson`  – shared transport (retries, backoff, timeouts) also used by the Jev client.
 * - usage accounting – tokens and cost per model, printed at the end of a run.
 *
 * Configuration (environment):
 *   OPENROUTER_API_KEY            required, otherwise the AI steps are skipped
 *   OPENROUTER_MODEL              chat model for title/description cleanup and dedup
 *   OPENROUTER_REASONING_EFFORT   none (default) | minimal | low | medium | high | default (= model's own)
 */
import { z } from 'zod';
import { sleep } from './concurrency';

const CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Cheap model that is good enough for short Czech editing. Compared on the real data against
 * GPT-6 Luna, DeepSeek V4 Flash, Gemini 3 Flash and Solar Mini 4: Haiku 5.5 rewrote most faithfully
 * (Luna dropped information, Solar corrupted text, the others burned their budget on hidden
 * reasoning) at roughly one cent per full run.
 */
export const DEFAULT_CHAT_MODEL = 'anthropic/claude-haiku-5.5';

/** Reasoning only costs tokens for this kind of editing task. "default" omits the setting. */
export const DEFAULT_REASONING_EFFORT = 'none';

export function hasOpenRouterKey(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

export function chatModel(): string {
  return process.env.OPENROUTER_MODEL || DEFAULT_CHAT_MODEL;
}

/** Prints a GitHub Actions annotation when running in CI, a plain warning otherwise. */
export function warn(message: string): void {
  if (process.env.GITHUB_ACTIONS) console.log(`::warning::${message}`);
  else console.warn(message);
}

// ── Usage accounting ───────────────────────────────────────────────────────

type UsageTotals = { calls: number; inputTokens: number; outputTokens: number; costUsd: number };
const usageByModel = new Map<string, UsageTotals>();

export function recordUsage(
  model: string,
  usage: { inputTokens: number; outputTokens: number; costUsd?: number },
): void {
  const t = usageByModel.get(model) ?? { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  t.calls += 1;
  t.inputTokens += usage.inputTokens;
  t.outputTokens += usage.outputTokens;
  t.costUsd += usage.costUsd ?? 0;
  usageByModel.set(model, t);
}

export function usageSummary(): { model: string; calls: number; inputTokens: number; outputTokens: number; costUsd: number }[] {
  return [...usageByModel.entries()].map(([model, t]) => ({ model, ...t }));
}

export function logUsageSummary(): void {
  const rows = usageSummary();
  if (rows.length === 0) return;
  let total = 0;
  for (const r of rows) {
    total += r.costUsd;
    console.log(
      `[openrouter] ${r.model}: ${r.calls} calls, ${r.inputTokens} in / ${r.outputTokens} out tokens, $${r.costUsd.toFixed(5)}`,
    );
  }
  console.log(`[openrouter] total cost this run: $${total.toFixed(5)}`);
}

// ── Transport ──────────────────────────────────────────────────────────────

export class OpenRouterError extends Error {
  readonly status?: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(message: string, opts: { status?: number; retryable: boolean; retryAfterMs?: number }) {
    super(message);
    this.name = 'OpenRouterError';
    this.status = opts.status;
    this.retryable = opts.retryable;
    this.retryAfterMs = opts.retryAfterMs;
  }
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? Math.min(seconds * 1000, 30_000) : undefined;
}

function backoffMs(attempt: number, err: unknown): number {
  if (err instanceof OpenRouterError && err.retryAfterMs !== undefined) return err.retryAfterMs;
  const base = Math.min(1000 * 2 ** (attempt - 1), 30_000);
  return base + Math.random() * 250;
}

export type PostOptions = { timeoutMs?: number; maxAttempts?: number };

/**
 * POSTs JSON to an OpenRouter endpoint. Retries transient failures (network errors, timeouts,
 * 408/429/5xx) with exponential backoff; everything else (401, 402, 400, …) fails immediately.
 */
export async function postJson(url: string, body: unknown, opts: PostOptions = {}): Promise<unknown> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new OpenRouterError('OPENROUTER_API_KEY is not set', { retryable: false });

  const { timeoutMs = 90_000, maxAttempts = 4 } = opts;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          // Attribution headers (must stay ASCII).
          'HTTP-Referer': 'https://kamvkarvine.cz',
          'X-Title': 'Kam v Karvine',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
      const apiError = (json as { error?: { message?: string; code?: number } } | undefined)?.error;

      if (res.ok && !apiError) return json;

      const status = res.ok ? (apiError?.code ?? 502) : res.status;
      const message = apiError?.message ?? text.slice(0, 200);
      const retryable = status === 408 || status === 429 || status >= 500;
      const err = new OpenRouterError(`HTTP ${status}: ${message}`, {
        status,
        retryable,
        retryAfterMs: parseRetryAfter(res.headers.get('retry-after')),
      });
      if (!retryable) throw err;
      lastError = err;
    } catch (e) {
      if (e instanceof OpenRouterError && !e.retryable) throw e;
      lastError = e; // network error or timeout: worth another attempt
    }
    if (attempt < maxAttempts) await sleep(backoffMs(attempt, lastError));
  }

  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new OpenRouterError(`OpenRouter request failed after ${maxAttempts} attempts: ${reason}`, { retryable: false });
}

/**
 * POSTs JSON and returns the raw bytes of the answer, for endpoints that reply with a file (text-to-speech replies
 * with audio, not JSON). Retries the same transient failures as `postJson`. A reply is only accepted when its
 * content type starts with `expectedType`: an error arrives as JSON, sometimes with a 200.
 */
export async function postBinary(
  url: string,
  body: unknown,
  expectedType: string,
  opts: PostOptions = {},
): Promise<Buffer> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new OpenRouterError('OPENROUTER_API_KEY is not set', { retryable: false });

  const { timeoutMs = 120_000, maxAttempts = 3 } = opts;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://kamvkarvine.cz',
          'X-Title': 'Kam v Karvine',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const type = res.headers.get('content-type') ?? '';
      if (res.ok && type.toLowerCase().startsWith(expectedType)) return Buffer.from(await res.arrayBuffer());

      const text = await res.text();
      let apiMessage: string | undefined;
      try {
        apiMessage = (JSON.parse(text) as { error?: { message?: string } }).error?.message;
      } catch {
        // not JSON: the first characters below say what it was
      }
      const status = res.ok ? 502 : res.status;
      const message = apiMessage ?? (res.ok ? `unexpected content type "${type}"` : text.slice(0, 200));
      const retryable = status === 408 || status === 429 || status >= 500;
      const err = new OpenRouterError(`HTTP ${status}: ${message}`, {
        status,
        retryable,
        retryAfterMs: parseRetryAfter(res.headers.get('retry-after')),
      });
      if (!retryable) throw err;
      lastError = err;
    } catch (e) {
      if (e instanceof OpenRouterError && !e.retryable) throw e;
      lastError = e;
    }
    if (attempt < maxAttempts) await sleep(backoffMs(attempt, lastError));
  }

  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new OpenRouterError(`OpenRouter request failed after ${maxAttempts} attempts: ${reason}`, { retryable: false });
}

// ── Structured chat output ─────────────────────────────────────────────────

const chatResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({ content: z.string().nullish() }),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      cost: z.number().optional(),
    })
    .optional(),
});

export type ChatJsonOptions<S extends z.ZodType> = {
  system: string;
  prompt: string;
  schema: S;
  /** Identifier for the JSON schema (letters, digits, underscores). */
  schemaName: string;
  model?: string;
  /** Overrides OPENROUTER_REASONING_EFFORT for this call, for a model that cannot run without reasoning. */
  reasoningEffort?: string;
  maxTokens?: number;
};

function stripCodeFence(s: string): string {
  const m = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(s);
  return (m ? m[1] : s).trim();
}

/**
 * Asks a chat model for JSON matching `schema` (via OpenRouter structured outputs) and returns
 * the validated result. An invalid answer is retried once before giving up.
 */
export async function chatJson<S extends z.ZodType>(opts: ChatJsonOptions<S>): Promise<z.infer<S>> {
  const model = opts.model ?? chatModel();
  const jsonSchema = z.toJSONSchema(opts.schema) as Record<string, unknown>;
  delete jsonSchema.$schema;

  const effort = opts.reasoningEffort ?? (process.env.OPENROUTER_REASONING_EFFORT || DEFAULT_REASONING_EFFORT);
  const body = {
    model,
    messages: [
      { role: 'system', content: opts.system },
      { role: 'user', content: opts.prompt },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: opts.schemaName, strict: true, schema: jsonSchema },
    },
    // Only route to providers that really support structured outputs.
    provider: { require_parameters: true },
    usage: { include: true },
    max_tokens: opts.maxTokens ?? 4096,
    ...(effort !== 'default' ? { reasoning: { effort } } : {}),
  };

  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const raw = await postJson(CHAT_URL, body);
    const res = chatResponseSchema.safeParse(raw);
    if (!res.success) {
      lastError = new Error(`Unexpected OpenRouter response shape: ${res.error.message}`);
      continue;
    }
    const { choices, usage } = res.data;
    recordUsage(model, {
      inputTokens: usage?.prompt_tokens ?? 0,
      outputTokens: usage?.completion_tokens ?? 0,
      costUsd: usage?.cost,
    });

    const choice = choices[0];
    const content = choice.message.content;
    if (!content) {
      lastError = new Error(`Model returned no content (finish_reason=${choice.finish_reason})`);
      continue;
    }
    if (choice.finish_reason === 'length') {
      // The answer was cut off; asking again with the same limit would not help.
      throw new Error(`Model output truncated (max_tokens=${body.max_tokens})`);
    }
    try {
      return opts.schema.parse(JSON.parse(stripCodeFence(content)));
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
