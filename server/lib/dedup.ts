import { google } from '@ai-sdk/google';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import type { AggregatedEvent } from '../types';

// ── Source priority & scoring ───────────────────────────────────────────────

const SOURCE_PRIORITY: Record<string, number> = {
  'medk': 10, 'kino-centrum': 10, 'rkka': 10, 'hardcafe': 10,
  'lodickydokoran-web': 9,
  'livesport': 8, 'goout-karvina': 7, 'facebook': 5,
};

function eventScore(ev: AggregatedEvent): number {
  let score = SOURCE_PRIORITY[ev.source] ?? 6;
  if (ev.description) score += 1;
  if (ev.imageUrl) score += 1;
  if (ev.venue) score += 1;
  if (ev.price) score += 1;
  if (ev.time) score += 1;
  return score;
}

function mergeFields(keep: AggregatedEvent, drop: AggregatedEvent): AggregatedEvent {
  return {
    ...keep,
    description: keep.description || drop.description,
    imageUrl: keep.imageUrl || drop.imageUrl,
    venue: keep.venue || drop.venue,
    price: keep.price || drop.price,
    time: keep.time || drop.time,
    end: keep.end || drop.end,
    durationMinutes: keep.durationMinutes || drop.durationMinutes,
  };
}

// ── Pre-filter: group candidate pairs by date ───────────────────────────────

export function normalize(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function trigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i <= s.length - 3; i++) out.add(s.slice(i, i + 3));
  return out;
}

function jaccardSets(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const v of a) { if (b.has(v)) inter++; }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

const PREFILTER_TRIGRAM = 0.35;

export function mightBeDuplicate(normA: string, normB: string): boolean {
  if (normA === normB) return true;
  if (normA.includes(normB) || normB.includes(normA)) return true;
  if (normA.length >= 6 && normB.length >= 6) {
    if (jaccardSets(trigrams(normA), trigrams(normB)) >= PREFILTER_TRIGRAM) return true;
  }
  return false;
}

// ── Gemini dedup ────────────────────────────────────────────────────────────

type Pair = { i: number; j: number };

const dedupSchema = z.object({
  duplicates: z.array(z.object({
    i: z.number(),
    j: z.number(),
  })),
});

const SYSTEM = `Jsi detektor duplicitních kulturních/sportovních akcí.
Dostaneš seznam kandidátních párů událostí (se stejným datem konání).
Pro každý pár rozhodni, zda jde o STEJNOU akci (i když mají mírně odlišný název,
různé skloňování, různé zdroje, nebo jeden název obsahuje víc detailů).

Dvě události jsou duplikáty pokud:
- Mají stejný nebo velmi podobný název (i s odlišným skloňováním, interpunkcí, velkými/malými písmeny)
- Konají se ve stejný den
- Případně na stejném místě (ale místo nemusí být uvedeno u obou)

Dvě události NEJSOU duplikáty pokud:
- Jsou to zjevně různé akce (různá témata, různí interpreti)
- Mají stejné místo ale jiný obsah (např. dvě různé přednášky ve stejné knihovně)

Vrať POUZE indexy párů [i, j] které jsou skutečné duplikáty.
Pokud žádné duplikáty nejsou, vrať prázdné pole.`;

function buildPrompt(pairs: Pair[], events: AggregatedEvent[]): string {
  const lines: string[] = [];
  for (const { i, j } of pairs) {
    const a = events[i];
    const b = events[j];
    lines.push(`Pár [${i}, ${j}]:`);
    lines.push(`  A: "${a.title}"${a.venue ? ` (${a.venue})` : ''} [zdroj: ${a.sourceLabel}]`);
    lines.push(`  B: "${b.title}"${b.venue ? ` (${b.venue})` : ''} [zdroj: ${b.sourceLabel}]`);
    lines.push('');
  }
  return lines.join('\n');
}

const GEMINI_BATCH = 40;

async function askGemini(pairs: Pair[], events: AggregatedEvent[]): Promise<Set<string>> {
  const confirmedPairs = new Set<string>();

  for (let i = 0; i < pairs.length; i += GEMINI_BATCH) {
    const batch = pairs.slice(i, i + GEMINI_BATCH);
    try {
      const { output } = await generateText({
        model: google('gemini-2.5-flash'),
        output: Output.object({ schema: dedupSchema }),
        system: SYSTEM,
        prompt: buildPrompt(batch, events),
      });
      if (output) {
        for (const d of output.duplicates) {
          confirmedPairs.add(`${d.i}:${d.j}`);
        }
      }
    } catch (err) {
      console.error('[dedup] Gemini batch failed:', err);
    }
  }

  return confirmedPairs;
}

// ── Main entry point ────────────────────────────────────────────────────────

function startDay(iso: string): string {
  return iso.slice(0, 10);
}

const MAX_RANGE_DAYS = 90;

function addToDateGroup(map: Map<string, number[]>, key: string, idx: number) {
  const arr = map.get(key) ?? [];
  arr.push(idx);
  map.set(key, arr);
}

export async function deduplicateCrossSources(events: AggregatedEvent[]): Promise<AggregatedEvent[]> {
  const byDate = new Map<string, number[]>();
  for (let i = 0; i < events.length; i++) {
    const sKey = startDay(events[i].start);
    addToDateGroup(byDate, sKey, i);

    const eKey = events[i].end ? startDay(events[i].end) : undefined;
    if (eKey && eKey !== sKey) {
      const cur = new Date(sKey);
      const end = new Date(eKey);
      for (let d = 0; d < MAX_RANGE_DAYS && cur <= end; d++) {
        cur.setDate(cur.getDate() + 1);
        const key = cur.toISOString().slice(0, 10);
        addToDateGroup(byDate, key, i);
      }
    }
  }

  // Phase 1: pre-filter candidate pairs using trigram similarity
  const candidatePairs: Pair[] = [];
  const seenPairs = new Set<string>();
  const norms = events.map((ev) => normalize(ev.title));

  for (const indices of byDate.values()) {
    if (indices.length < 2) continue;
    for (let a = 0; a < indices.length; a++) {
      for (let b = a + 1; b < indices.length; b++) {
        const i = indices[a], j = indices[b];
        const pk = i < j ? `${i}:${j}` : `${j}:${i}`;
        if (seenPairs.has(pk)) continue;
        if (mightBeDuplicate(norms[i], norms[j])) {
          candidatePairs.push({ i, j });
          seenPairs.add(pk);
        }
      }
    }
  }

  if (candidatePairs.length === 0) return events;

  console.log(`[dedup] ${candidatePairs.length} candidate pairs from ${events.length} events`);

  // Exact normalized matches can be resolved without Gemini
  const dropped = new Set<number>();
  const geminiPairs: Pair[] = [];

  for (const { i, j } of candidatePairs) {
    if (dropped.has(i) || dropped.has(j)) continue;
    if (norms[i] === norms[j]) {
      const keep = eventScore(events[i]) >= eventScore(events[j]) ? i : j;
      const drop = keep === i ? j : i;
      console.log(`[dedup]   exact: "${events[drop].title}" [${events[drop].source}] → merged into [${events[keep].source}]`);
      events[keep] = mergeFields(events[keep], events[drop]);
      dropped.add(drop);
    } else {
      geminiPairs.push({ i, j });
    }
  }

  // Phase 2: ask Gemini about ambiguous pairs
  if (geminiPairs.length > 0 && process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.log(`[dedup] asking Gemini about ${geminiPairs.length} ambiguous pairs:`);
    for (const { i, j } of geminiPairs) {
      console.log(`[dedup]   ? "${events[i].title}" [${events[i].source}] vs "${events[j].title}" [${events[j].source}]`);
    }
    const confirmed = await askGemini(geminiPairs, events);

    for (const { i, j } of geminiPairs) {
      if (dropped.has(i) || dropped.has(j)) continue;
      if (!confirmed.has(`${i}:${j}`)) continue;
      const keep = eventScore(events[i]) >= eventScore(events[j]) ? i : j;
      const drop = keep === i ? j : i;
      console.log(`[dedup]   gemini: "${events[drop].title}" [${events[drop].source}] → merged into "${events[keep].title}" [${events[keep].source}]`);
      events[keep] = mergeFields(events[keep], events[drop]);
      dropped.add(drop);
    }
  } else if (geminiPairs.length > 0) {
    console.warn('[dedup] GOOGLE_GENERATIVE_AI_API_KEY not set, skipping Gemini dedup for ambiguous pairs');
  }

  console.log(`[dedup] removed ${dropped.size} duplicates`);
  return events.filter((_, i) => !dropped.has(i));
}
