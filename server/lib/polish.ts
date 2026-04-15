import { google } from '@ai-sdk/google';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import type { AggregatedEvent } from '../types';

const BATCH_SIZE = 15;

// ── Phase 1: Polish titles ──────────────────────────────────────────────────

const titleSchema = z.object({
  results: z.array(
    z.object({
      index: z.number(),
      title: z.string(),
    }),
  ),
});

const TITLE_SYSTEM = `Jsi editor kulturního webu "Kam v Karviné". Tvým úkolem je vyčistit a sjednotit titulky událostí.

Pravidla:
- Odstraň prefixy jako "FK:", "Filmový klub:", "Kino:", "Film:", pokud za nimi následuje název díla
- Odstraň zbytečné informace v titulku (datum, čas, místo konání, cena — ty jsou v jiných polích)
- Zachovej podtitulky oddělené pomlčkou/dvojtečkou pokud mají smysl (např. "Koncert – Jan Novák")
- Použij správnou českou typografii (velká písmena na začátku, pomlčka – místo -, správné uvozovky)
- U sportovních zápasů zachovej formát "Domácí – Hosté"
- Pokud je titulek v pořádku, vrať ho beze změny

Odpověz POUZE ve formátu JSON.`;

function buildTitlePrompt(
  batch: { index: number; title: string; category: string }[],
): string {
  const lines = batch.map(
    (e) => `[${e.index}] "${e.title}" (${e.category})`,
  );
  return `Vyčisti titulky těchto událostí:\n\n${lines.join('\n')}`;
}

async function polishTitleBatch(
  events: AggregatedEvent[],
  startIndex: number,
): Promise<Map<number, string>> {
  const batch = events.map((e, i) => ({
    index: startIndex + i,
    title: e.title,
    category: e.category,
  }));

  try {
    const { output } = await generateText({
      model: google('gemini-2.5-flash'),
      output: Output.object({ schema: titleSchema }),
      system: TITLE_SYSTEM,
      prompt: buildTitlePrompt(batch),
    });

    const map = new Map<number, string>();
    if (output) {
      for (const r of output.results) {
        map.set(r.index, r.title);
      }
    }
    return map;
  } catch (err) {
    console.error('[polish-titles] Gemini batch failed, retrying individually:', err instanceof Error ? err.message : err);
    const map = new Map<number, string>();
    for (const item of batch) {
      try {
        const { output } = await generateText({
          model: google('gemini-2.5-flash'),
          output: Output.object({ schema: titleSchema }),
          system: TITLE_SYSTEM,
          prompt: buildTitlePrompt([item]),
        });
        if (output) {
          for (const r of output.results) {
            map.set(r.index, r.title);
          }
        }
      } catch (innerErr) {
        console.warn(`[polish-titles]   ⚠ [${item.index}] "${item.title}" — skipped (content blocked)`);
      }
    }
    return map;
  }
}

export async function polishTitles(
  events: AggregatedEvent[],
): Promise<AggregatedEvent[]> {
  if (events.length === 0) return events;

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.warn('[polish-titles] GOOGLE_GENERATIVE_AI_API_KEY not set, skipping');
    return events;
  }

  console.log(`[polish-titles] Polishing ${events.length} titles…`);

  const results = new Map<number, string>();
  for (let i = 0; i < events.length; i += BATCH_SIZE) {
    const slice = events.slice(i, i + BATCH_SIZE);
    const batch = await polishTitleBatch(slice, i);
    for (const [k, v] of batch) results.set(k, v);
  }

  let changed = 0;
  const polished = events.map((e, i) => {
    const ai = results.get(i);
    if (!ai) {
      console.log(`[polish-titles]   ✗ [${i}] "${e.title}" — no AI response`);
      return e;
    }
    if (ai !== e.title) {
      changed++;
      console.log(`[polish-titles]   ✎ [${i}] "${e.title}" → "${ai}"`);
      return { ...e, title: ai };
    }
    console.log(`[polish-titles]   ✓ [${i}] "${e.title}"`);
    return e;
  });

  console.log(`[polish-titles] Done: ${changed}/${events.length} titles modified`);
  return polished;
}

// ── Phase 2: Polish descriptions ────────────────────────────────────────────

const descSchema = z.object({
  results: z.array(
    z.object({
      index: z.number(),
      description: z.string(),
    }),
  ),
});

const DESC_SYSTEM = `Jsi editor kulturního webu "Kam v Karviné". Tvým úkolem je vyčistit a sjednotit popisky událostí.

Pravidla:
- Odstraň HTML tagy, entity (&amp; apod.), zbytky HTML
- Odstraň organizační poznámky, upozornění typu "Změna programu vyhrazena", "Vstupenky na pokladně"
- Odstraň kontaktní údaje, telefonní čísla, e-maily
- Odstraň opakování informací, které jsou v jiných polích (datum, čas, cena, místo konání)
- Odstraň reklamní balast ("Těšíme se na Vás!", "Přijďte!", "Nenechte si ujít!")
- Lehce přeformuluj text tak, aby byl plynulý a čtivý, ale zachovej faktický obsah
- Pokud je popis prázdný nebo bezvýznamný, vrať prázdný řetězec
- Maximální délka popisu: 500 znaků

Odpověz POUZE ve formátu JSON.`;

function buildDescPrompt(
  batch: { index: number; title: string; description: string; venue: string }[],
): string {
  const lines = batch.map((e) => {
    const parts = [`[${e.index}] Titulek: ${e.title}`];
    if (e.description) parts.push(`  Popis: ${e.description.slice(0, 800)}`);
    else parts.push('  Popis: (žádný)');
    if (e.venue) parts.push(`  Místo: ${e.venue}`);
    return parts.join('\n');
  });
  return `Vyčisti popisky těchto událostí:\n\n${lines.join('\n\n')}`;
}

async function polishDescBatch(
  events: AggregatedEvent[],
  startIndex: number,
): Promise<Map<number, string>> {
  const batch = events.map((e, i) => ({
    index: startIndex + i,
    title: e.title,
    description: e.description ?? '',
    venue: e.venue ?? '',
  }));

  try {
    const { output } = await generateText({
      model: google('gemini-2.5-flash'),
      output: Output.object({ schema: descSchema }),
      system: DESC_SYSTEM,
      prompt: buildDescPrompt(batch),
    });

    const map = new Map<number, string>();
    if (output) {
      for (const r of output.results) {
        map.set(r.index, r.description);
      }
    }
    return map;
  } catch (err) {
    console.error('[polish-desc] Gemini batch failed, retrying individually:', err instanceof Error ? err.message : err);
    const map = new Map<number, string>();
    for (const item of batch) {
      try {
        const { output } = await generateText({
          model: google('gemini-2.5-flash'),
          output: Output.object({ schema: descSchema }),
          system: DESC_SYSTEM,
          prompt: buildDescPrompt([item]),
        });
        if (output) {
          for (const r of output.results) {
            map.set(r.index, r.description);
          }
        }
      } catch (innerErr) {
        console.warn(`[polish-desc]   ⚠ [${item.index}] "${item.title}" — skipped (content blocked)`);
      }
    }
    return map;
  }
}

export async function polishDescriptions(
  events: AggregatedEvent[],
): Promise<AggregatedEvent[]> {
  if (events.length === 0) return events;

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.warn('[polish-desc] GOOGLE_GENERATIVE_AI_API_KEY not set, skipping');
    return events;
  }

  console.log(`[polish-desc] Polishing ${events.length} descriptions…`);

  const results = new Map<number, string>();
  for (let i = 0; i < events.length; i += BATCH_SIZE) {
    const slice = events.slice(i, i + BATCH_SIZE);
    const batch = await polishDescBatch(slice, i);
    for (const [k, v] of batch) results.set(k, v);
  }

  let changed = 0;
  const polished = events.map((e, i) => {
    const ai = results.get(i);
    if (ai === undefined) {
      console.log(`[polish-desc]   ✗ [${i}] "${e.title}" — no AI response`);
      return e;
    }
    if (ai !== (e.description ?? '')) {
      changed++;
      const before = (e.description ?? '').slice(0, 80);
      const after = ai.slice(0, 80);
      console.log(`[polish-desc]   ✎ [${i}] "${e.title}": "${before}…" → "${after}…"`);
      return { ...e, description: ai || undefined };
    }
    console.log(`[polish-desc]   ✓ [${i}] "${e.title}" — desc unchanged`);
    return e;
  });

  console.log(`[polish-desc] Done: ${changed}/${events.length} descriptions modified`);
  return polished;
}
