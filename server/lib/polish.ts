import { google } from '@ai-sdk/google';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import type { AggregatedEvent } from '../types';

const BATCH_SIZE = 15;

const polishSchema = z.object({
  results: z.array(
    z.object({
      index: z.number(),
      title: z.string(),
      description: z.string(),
    }),
  ),
});

const SYSTEM = `Jsi editor kulturního webu "Kam v Karviné". Tvým úkolem je vyčistit a sjednotit titulky a popisky událostí.

TITULEK:
- Odstraň prefixy jako "FK:", "Filmový klub:", "Kino:", pokud za nimi následuje název filmu
- Odstraň zbytečné informace v titulku (datum, čas, místo konání, cena — ty jsou v jiných polích)
- Zachovej podtitulky oddělené pomlčkou/dvojtečkou pokud mají smysl (např. "Koncert — Jan Novák")
- Použij správnou českou typografii (velká písmena na začátku, správné uvozovky atd.)
- Pokud je titulek v pořádku, vrať ho beze změny

POPIS:
- Odstraň HTML tagy, entity (&amp; apod.), zbytky HTML
- Odstraň organizační poznámky, upozornění typu "Změna programu vyhrazena", "Vstupenky na pokladně", kontaktní údaje, telefonní čísla
- Odstraň opakování informací, které jsou v jiných polích (datum, čas, cena, místo konání)
- Odstraň reklamní balast ("Těšíme se na Vás!", "Přijďte!", "Nenechte si ujít!")
- Lehce přeformuluj text tak, aby byl plynulý a čtivý, ale zachovej faktický obsah
- Pokud je popis prázdný nebo bezvýznamný, vrať prázdný řetězec
- Maximální délka popisu: 500 znaků

Odpověz POUZE ve formátu JSON.`;

type EventInput = {
  index: number;
  title: string;
  description: string;
  venue: string;
  category: string;
};

function buildPrompt(batch: EventInput[]): string {
  const lines = batch.map((e) => {
    const parts = [`[${e.index}]`, `Titulek: ${e.title}`];
    if (e.description) parts.push(`Popis: ${e.description.slice(0, 800)}`);
    if (e.venue) parts.push(`Místo: ${e.venue}`);
    parts.push(`Kategorie: ${e.category}`);
    return parts.join('\n  ');
  });
  return `Vyčisti a sjednoť tyto události:\n\n${lines.join('\n\n')}`;
}

async function polishBatch(
  events: AggregatedEvent[],
  startIndex: number,
): Promise<Map<number, { title: string; description: string }>> {
  const batch: EventInput[] = events.map((e, i) => ({
    index: startIndex + i,
    title: e.title,
    description: e.description ?? '',
    venue: e.venue ?? '',
    category: e.category,
  }));

  try {
    const { output } = await generateText({
      model: google('gemini-2.5-flash'),
      output: Output.object({ schema: polishSchema }),
      system: SYSTEM,
      prompt: buildPrompt(batch),
    });

    const map = new Map<number, { title: string; description: string }>();
    if (output) {
      for (const r of output.results) {
        map.set(r.index, { title: r.title, description: r.description });
      }
    }
    return map;
  } catch (err) {
    console.error('[polish] Gemini batch failed:', err);
    return new Map();
  }
}

export async function polishEvents(
  events: AggregatedEvent[],
): Promise<AggregatedEvent[]> {
  if (events.length === 0) return events;

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.warn('[polish] GOOGLE_GENERATIVE_AI_API_KEY not set, skipping');
    return events;
  }

  console.log(`[polish] Polishing ${events.length} events in batches of ${BATCH_SIZE}…`);

  const results = new Map<number, { title: string; description: string }>();

  for (let i = 0; i < events.length; i += BATCH_SIZE) {
    const slice = events.slice(i, i + BATCH_SIZE);
    const batch = await polishBatch(slice, i);
    for (const [k, v] of batch) {
      results.set(k, v);
    }
  }

  let changed = 0;
  const polished = events.map((e, i) => {
    const ai = results.get(i);
    if (!ai) {
      console.log(`[polish]   ✗ [${i}] "${e.title}" — no AI response`);
      return e;
    }
    const titleChanged = ai.title !== e.title;
    const descChanged = ai.description !== (e.description ?? '');
    if (titleChanged || descChanged) {
      changed++;
      if (titleChanged) {
        console.log(`[polish]   ✎ [${i}] title: "${e.title}" → "${ai.title}"`);
      } else {
        console.log(`[polish]   ✓ [${i}] title unchanged: "${e.title}"`);
      }
      if (descChanged) {
        const before = (e.description ?? '').slice(0, 80);
        const after = ai.description.slice(0, 80);
        console.log(`[polish]       desc: "${before}…" → "${after}…"`);
      }
    } else {
      console.log(`[polish]   ✓ [${i}] "${e.title}" — unchanged`);
    }
    return {
      ...e,
      title: ai.title || e.title,
      description: ai.description || undefined,
    };
  });

  console.log(`[polish] Done: ${changed}/${events.length} events modified`);
  return polished;
}
