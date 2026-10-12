/**
 * Client for Jev (TypeSafe "System One" decision model) through OpenRouter's Decisions API.
 *
 * Jev is not a chat model: it answers typed questions about a piece of text and returns the
 * selected option plus probabilities and a confidence value. That makes it a fast, very cheap
 * classifier (billed per input token only). Docs: https://openrouter.ai/docs/guides/community/jev
 *
 * The endpoint is still `alpha`, so every response is validated and anything unexpected fails
 * loudly (callers fall back to the heuristic classification).
 *
 * Environment:  JEV_MODEL   optional override, e.g. "~typesafe/jev-latest" to follow new releases
 */
import { z } from 'zod';
import { postJson, recordUsage } from './openrouter';

const DECISIONS_URL = 'https://openrouter.ai/api/alpha/decisions';

/** Pinned for reproducible classification; set JEV_MODEL=~typesafe/jev-latest to track new releases. */
export const DEFAULT_JEV_MODEL = 'typesafe/jev-1.13';

export type ChoiceQuestion = {
  instructions: string;
  /** option name -> description of when to pick it */
  options: Record<string, string>;
};

export type ChoiceAnswer = {
  choice: string;
  /** 0–1, how concentrated the probability is on one option (low = the model is torn). */
  confidence: number;
};

const responseSchema = z.object({
  answers: z.record(
    z.string(),
    z.object({
      type: z.string(),
      choice: z.string().optional(),
      confidence: z.number().optional(),
    }),
  ),
  usage: z
    .object({
      input_tokens: z.number().optional(),
      output_tokens: z.number().optional(),
      cost: z.number().optional(),
    })
    .optional(),
});

export function jevModel(): string {
  return process.env.JEV_MODEL || DEFAULT_JEV_MODEL;
}

/**
 * Asks several independent choice questions about the same `state` in one request.
 * Questions are answered in parallel by the model and cannot see each other's answers.
 */
export async function askChoices(
  state: unknown,
  questions: Record<string, ChoiceQuestion>,
): Promise<Record<string, ChoiceAnswer>> {
  const model = jevModel();
  const raw = await postJson(DECISIONS_URL, {
    model,
    state,
    questions: Object.fromEntries(
      Object.entries(questions).map(([name, q]) => [
        name,
        { type: 'choice', instructions: q.instructions, criteria: q.options },
      ]),
    ),
  });

  const parsed = responseSchema.parse(raw);
  recordUsage(model, {
    inputTokens: parsed.usage?.input_tokens ?? 0,
    outputTokens: parsed.usage?.output_tokens ?? 0,
    costUsd: parsed.usage?.cost,
  });

  const out: Record<string, ChoiceAnswer> = {};
  for (const [name, question] of Object.entries(questions)) {
    const answer = parsed.answers[name];
    if (!answer || answer.type !== 'choice' || answer.choice === undefined) {
      throw new Error(`Jev gave no choice answer for "${name}"`);
    }
    if (!Object.hasOwn(question.options, answer.choice)) {
      throw new Error(`Jev returned unknown option "${answer.choice}" for "${name}"`);
    }
    out[name] = { choice: answer.choice, confidence: answer.confidence ?? 0 };
  }
  return out;
}
