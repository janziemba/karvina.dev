import { z } from 'zod';
import { normalizeTitle, titlesLookSimilar } from '../../lib/titleMatch';
import type { AggregatedEvent } from '../types';
import { chunk } from './concurrency';
import { chatJson, hasOpenRouterKey, warn } from './openrouter';

// ── Source priority & scoring ───────────────────────────────────────────────

const SOURCE_PRIORITY: Record<string, number> = {
  'medk': 10, 'kino-centrum': 10, 'rkka': 10, 'hardcafe': 10,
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

export const normalize = normalizeTitle;
export const mightBeDuplicate = titlesLookSimilar;

// ── LLM judgement of ambiguous pairs ────────────────────────────────────────

type Pair = { i: number; j: number };

const pairKey = (i: number, j: number) => `${i}:${j}`;

const dedupSchema = z.object({
  duplicates: z.array(z.object({ i: z.number(), j: z.number() })),
});

const SYSTEM = `Jsi detektor duplicitních kulturních/sportovních akcí.
Dostaneš seznam kandidátních párů událostí (se stejným datem konání) z různých zdrojů.
Pro každý pár rozhodni, zda jde o STEJNOU akci (i když mají mírně odlišný název,
různé skloňování, různé zdroje, nebo jeden název obsahuje víc detailů).

Dvě události jsou duplikáty pokud:
- Mají stejný nebo velmi podobný název (i s odlišným skloňováním, interpunkcí, velkými/malými písmeny)
- Konají se ve stejný den a případně ve stejný čas
- Případně na stejném místě (ale místo nemusí být uvedeno u obou)

Dvě události NEJSOU duplikáty pokud:
- Jsou to zjevně různé akce (různá témata, různí interpreti)
- Mají stejné místo ale jiný obsah (např. dvě různé přednášky ve stejné knihovně)
- Začínají v zásadně jiný čas (např. dvě samostatná promítání téhož filmu)

Vrať POUZE páry [i, j] z dotazu, které jsou skutečné duplikáty, ve tvaru {"duplicates": [{"i", "j"}]}.
Pokud žádné duplikáty nejsou, vrať prázdné pole.`;

function describe(ev: AggregatedEvent): string {
  const when = `${ev.start.slice(0, 10)}${ev.time ? ` ${ev.time}` : ''}`;
  return `"${ev.title}"${ev.venue ? ` (${ev.venue})` : ''} [zdroj: ${ev.sourceLabel}, ${when}]`;
}

function buildPrompt(pairs: Pair[], events: AggregatedEvent[]): string {
  const lines: string[] = [];
  for (const { i, j } of pairs) {
    lines.push(`Pár [${i}, ${j}]:`);
    lines.push(`  A: ${describe(events[i])}`);
    lines.push(`  B: ${describe(events[j])}`);
    lines.push('');
  }
  return lines.join('\n');
}

const PAIRS_PER_REQUEST = 40;

async function askModel(pairs: Pair[], events: AggregatedEvent[]): Promise<Set<string>> {
  const confirmed = new Set<string>();

  for (const batch of chunk(pairs, PAIRS_PER_REQUEST)) {
    const asked = new Set(batch.map((p) => pairKey(p.i, p.j)));
    try {
      const out = await chatJson({
        system: SYSTEM,
        prompt: buildPrompt(batch, events),
        schema: dedupSchema,
        schemaName: 'duplicate_pairs',
        maxTokens: 2048,
      });
      for (const d of out.duplicates) {
        // Only trust answers about pairs that were actually asked.
        const key = asked.has(pairKey(d.i, d.j)) ? pairKey(d.i, d.j) : pairKey(d.j, d.i);
        if (asked.has(key)) confirmed.add(key);
      }
    } catch (err) {
      console.error('[dedup] model batch failed:', err instanceof Error ? err.message : err);
    }
  }

  return confirmed;
}

// ── Main entry point ────────────────────────────────────────────────────────

function startDay(iso: string): string {
  return iso.slice(0, 10);
}

const MAX_RANGE_DAYS = 90;

/** Start times further apart than this mean two separate showings, not one event reported twice. */
const MAX_SAME_EVENT_TIME_GAP_MIN = 90;

function minutesOfDay(time: string | undefined): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

export function startTimesConflict(a: AggregatedEvent, b: AggregatedEvent): boolean {
  const x = minutesOfDay(a.time);
  const y = minutesOfDay(b.time);
  return x !== undefined && y !== undefined && Math.abs(x - y) >= MAX_SAME_EVENT_TIME_GAP_MIN;
}

function addToDateGroup(map: Map<string, number[]>, key: string, idx: number) {
  const arr = map.get(key) ?? [];
  arr.push(idx);
  map.set(key, arr);
}

/**
 * Removes the same event reported by different sources. Entries from the same source are never
 * merged (they are distinct by construction, e.g. two screenings of one film on the same day),
 * and neither are entries that start at clearly different times.
 */
export async function deduplicateCrossSources(events: AggregatedEvent[]): Promise<AggregatedEvent[]> {
  const byDate = new Map<string, number[]>();
  for (let i = 0; i < events.length; i++) {
    const sKey = startDay(events[i].start);
    addToDateGroup(byDate, sKey, i);

    const end = events[i].end;
    const eKey = end ? startDay(end) : undefined;
    if (eKey && eKey !== sKey) {
      const cur = new Date(sKey);
      const last = new Date(eKey);
      for (let d = 0; d < MAX_RANGE_DAYS && cur <= last; d++) {
        cur.setUTCDate(cur.getUTCDate() + 1);
        addToDateGroup(byDate, cur.toISOString().slice(0, 10), i);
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
        if (events[i].source === events[j].source) continue;
        if (startTimesConflict(events[i], events[j])) continue;
        const pk = i < j ? pairKey(i, j) : pairKey(j, i);
        if (seenPairs.has(pk)) continue;
        if (mightBeDuplicate(norms[i], norms[j])) {
          candidatePairs.push(i < j ? { i, j } : { i: j, j: i });
          seenPairs.add(pk);
        }
      }
    }
  }

  if (candidatePairs.length === 0) return events;

  console.log(`[dedup] ${candidatePairs.length} candidate pairs from ${events.length} events`);

  // Exact normalized matches can be resolved without the model
  const dropped = new Set<number>();
  const ambiguous: Pair[] = [];

  for (const { i, j } of candidatePairs) {
    if (dropped.has(i) || dropped.has(j)) continue;
    if (norms[i] === norms[j]) {
      const keep = eventScore(events[i]) >= eventScore(events[j]) ? i : j;
      const drop = keep === i ? j : i;
      console.log(`[dedup]   exact: "${events[drop].title}" [${events[drop].source}] → merged into [${events[keep].source}]`);
      events[keep] = mergeFields(events[keep], events[drop]);
      dropped.add(drop);
    } else {
      ambiguous.push({ i, j });
    }
  }

  // Phase 2: ask the model about ambiguous pairs
  if (ambiguous.length > 0 && hasOpenRouterKey()) {
    console.log(`[dedup] asking the model about ${ambiguous.length} ambiguous pairs:`);
    for (const { i, j } of ambiguous) {
      console.log(`[dedup]   ? "${events[i].title}" [${events[i].source}] vs "${events[j].title}" [${events[j].source}]`);
    }
    const confirmed = await askModel(ambiguous, events);

    for (const { i, j } of ambiguous) {
      if (dropped.has(i) || dropped.has(j)) continue;
      if (!confirmed.has(pairKey(i, j))) continue;
      const keep = eventScore(events[i]) >= eventScore(events[j]) ? i : j;
      const drop = keep === i ? j : i;
      console.log(`[dedup]   model: "${events[drop].title}" [${events[drop].source}] → merged into "${events[keep].title}" [${events[keep].source}]`);
      events[keep] = mergeFields(events[keep], events[drop]);
      dropped.add(drop);
    }
  } else if (ambiguous.length > 0) {
    warn('[dedup] OPENROUTER_API_KEY not set, skipping model dedup for ambiguous pairs');
  }

  console.log(`[dedup] removed ${dropped.size} duplicates`);
  return events.filter((_, i) => !dropped.has(i));
}
