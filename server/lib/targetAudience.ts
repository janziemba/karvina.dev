import { google } from '@ai-sdk/google';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import type { AggregatedEvent, EventCategory, TargetAudience } from '../types';

const BATCH_SIZE = 20;
const DEFAULT_AUDIENCE: TargetAudience = 'dospeli';
const DEFAULT_CATEGORY: EventCategory = 'ostatni';

type ClassificationResult = {
  targetAudience: TargetAudience;
  category: EventCategory;
};

const classificationSchema = z.object({
  results: z.array(
    z.object({
      index: z.number(),
      targetAudience: z.enum(['deti', 'mladistvi', 'dospeli', 'seniori']),
      category: z.enum([
        'koncerty',
        'divadlo',
        'predstaveni-show',
        'kino',
        'sport',
        'vystavy',
        'prednasky-besedy',
        'kurzy-workshopy',
        'ostatni',
      ]),
    }),
  ),
});

const SYSTEM_PROMPT = `Jsi klasifikátor kulturních a sportovních akcí. Pro každou akci urči DVĚ věci:

1) Cílovou věkovou skupinu publika (targetAudience):
- "deti" – akce primárně pro děti do 15 let (pohádky, dětské dílny, rodinné akce výslovně pro děti)
- "mladistvi" – akce cílené na mládež 15–26 let (studentské akce, teenagerské koncerty, e-sport)
- "dospeli" – akce pro obecné/dospělé publikum (koncerty, divadlo, kino, sport, přednášky)
- "seniori" – akce primárně pro seniory (univerzita třetího věku, seniorské aktivity)
Pokud akce není zaměřena na konkrétní skupinu, vrať "dospeli".

2) Kategorii akce (category):
- "koncert" – koncerty, hudební vystoupení, festivaly
- "divadlo" – divadelní představení, muzikály, loutkové divadlo
- "predstaveni-show" – představení, show, kabaret, varieté, one-man show, stand-up, cirkus
- "kino" – filmová promítání, filmové festivaly
- "sport" – sportovní utkání, závody, turnaje
- "vystavy" – výstavy, expozice, vernisáže
- "prednasky-besedy" – přednášky, besedy, diskuze, autorská čtení, talk show, univerzita třetího věku
- "kurzy-workshopy" – kurzy, workshopy, kroužky, tvořivé dílny, semináře, lekce
- "ostatni" – vše ostatní co nepatří do žádné z výše uvedených kategorií

Odpověz POUZE ve formátu JSON.`;

function buildUserPrompt(
  batch: { index: number; title: string; description: string; venue: string }[],
): string {
  const lines = batch.map(
    (e) =>
      `[${e.index}] ${e.title}${e.description ? ' — ' + e.description.slice(0, 200) : ''}${e.venue ? ' (místo: ' + e.venue + ')' : ''}`,
  );
  return `Klasifikuj tyto akce (targetAudience + category):\n\n${lines.join('\n')}`;
}

async function classifyBatch(
  events: AggregatedEvent[],
  startIndex: number,
): Promise<Map<number, ClassificationResult>> {
  const batch = events.map((e, i) => ({
    index: startIndex + i,
    title: e.title,
    description: e.description ?? '',
    venue: e.venue ?? '',
  }));

  try {
    const { output } = await generateText({
      model: google('gemini-2.5-flash'),
      output: Output.object({ schema: classificationSchema }),
      system: SYSTEM_PROMPT,
      prompt: buildUserPrompt(batch),
    });

    const map = new Map<number, ClassificationResult>();
    if (output) {
      for (const r of output.results) {
        map.set(r.index, {
          targetAudience: r.targetAudience,
          category: r.category,
        });
      }
    }
    return map;
  } catch (err) {
    console.error('[classifyEvents] Gemini batch failed:', err);
    return new Map();
  }
}

export async function classifyEvents(
  events: AggregatedEvent[],
): Promise<AggregatedEvent[]> {
  if (events.length === 0) return events;

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.warn('[classifyEvents] GOOGLE_GENERATIVE_AI_API_KEY not set, skipping AI classification');
    return events.map((e) => ({ ...e, targetAudience: e.targetAudience ?? DEFAULT_AUDIENCE }));
  }

  const results = new Map<number, ClassificationResult>();

  const batches: Promise<Map<number, ClassificationResult>>[] = [];
  for (let i = 0; i < events.length; i += BATCH_SIZE) {
    const slice = events.slice(i, i + BATCH_SIZE);
    batches.push(classifyBatch(slice, i));
  }

  const settled = await Promise.all(batches);
  for (const map of settled) {
    for (const [k, v] of map) {
      results.set(k, v);
    }
  }

  return events.map((e, i) => {
    const ai = results.get(i);
    return {
      ...e,
      targetAudience: ai?.targetAudience ?? DEFAULT_AUDIENCE,
      category: ai?.category ?? e.category ?? DEFAULT_CATEGORY,
    };
  });
}
