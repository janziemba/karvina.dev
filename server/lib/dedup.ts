import { z } from 'zod';
import { normalizeTitle, titlesLookSimilar } from '../../lib/titleMatch';
import type { AggregatedEvent } from '../types';
import { chunk } from './concurrency';
import { chatJson, hasOpenRouterKey, warn } from './openrouter';

// ── Source priority & scoring ───────────────────────────────────────────────

const SOURCE_PRIORITY: Record<string, number> = {
  'medk': 10, 'kino-centrum': 10, 'rkka': 10, 'hardcafe': 10,
  'livesport': 8, 'hokejbal': 8, 'goout-karvina': 7, 'facebook': 5,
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
  verdicts: z.array(z.object({ pair: z.number(), same: z.boolean(), reason: z.string() })),
});

const SYSTEM = `Jsi detektor duplicitních kulturních/sportovních akcí.
Dostaneš očíslované dvojice událostí (se stejným datem konání) z různých zdrojů.
Pro každou dvojici rozhodni, zda jde o STEJNOU akci, která je jen nahlášena dvakrát.

Jde o stejnou akci, pokud:
- název je stejný nebo velmi podobný – i s jiným skloňováním, pořadím jmen, interpunkcí, velikostí písmen, nebo když jeden obsahuje navíc číslo ročníku (#7), název cyklu, město či místo konání
- datum a čas začátku sedí (nebo jeden z časů chybí)
- místo ani popis tomu neodporují. Místo může být u jednoho zdroje název („Kulturní dům Mír“) a u druhého ulice s adresou („Nádražní 18, Karviná“); to je stejné místo, takový rozdíl v zápisu NENÍ důvod akce rozlišovat

Nejde o stejnou akci, pokud:
- jsou to zjevně různé akce nebo vystupují různí interpreti
- jde o související, ale samostatnou akci, která sdílí část názvu: doprovodný nebo předchozí program, vernisáž k výstavě, autogramiáda, after-party
- název je stejný, ale obsah, pořadatel nebo místo jsou zjevně jiné (např. koncert kapely a přednáška o ní)

Chyby nejsou stejně drahé: omylem sloučená dvojice znamená, že návštěvník skutečnou akci vůbec neuvidí, kdežto přehlédnutý duplikát jen zobrazí akci dvakrát. Při pochybnostech proto odpověz same=false.

Vrať pro KAŽDOU dvojici objekt {"pair", "same", "reason"}; reason je nejvýše 12 slov česky.`;

function describe(ev: AggregatedEvent): string {
  const days = ev.end && ev.end.slice(0, 10) !== ev.start.slice(0, 10) ? `${ev.start.slice(0, 10)} až ${ev.end.slice(0, 10)}` : ev.start.slice(0, 10);
  const parts = [`"${ev.title}"`, `zdroj: ${ev.sourceLabel}`, `datum: ${days}`, ev.time ? `začátek: ${ev.time}` : 'začátek neuveden'];
  if (ev.venue) parts.push(`místo: ${ev.venue}`);
  if (ev.price) parts.push(`vstupné: ${ev.price}`);
  const text = (ev.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (text) parts.push(`popis: ${text}`);
  return parts.join(' · ');
}

function buildPrompt(pairs: Pair[], events: AggregatedEvent[]): string {
  const lines: string[] = [];
  pairs.forEach(({ i, j }, n) => {
    lines.push(`Pár ${n + 1}:`);
    lines.push(`  A: ${describe(events[i])}`);
    lines.push(`  B: ${describe(events[j])}`);
    lines.push('');
  });
  return lines.join('\n');
}

const PAIRS_PER_REQUEST = 25;

/** Asks the model about each pair; returns the confirmed duplicates (by pair key) with the model's reason. */
async function askModel(pairs: Pair[], events: AggregatedEvent[]): Promise<Map<string, string>> {
  const confirmed = new Map<string, string>();

  for (const batch of chunk(pairs, PAIRS_PER_REQUEST)) {
    try {
      const out = await chatJson({
        system: SYSTEM,
        prompt: buildPrompt(batch, events),
        schema: dedupSchema,
        schemaName: 'duplicate_verdicts',
        maxTokens: 3072,
      });
      // A pair counts only if the model said so for a pair that was really asked, and never said otherwise.
      const said = new Map<number, { same: boolean; reason: string }>();
      for (const v of out.verdicts) {
        if (!Number.isInteger(v.pair) || v.pair < 1 || v.pair > batch.length) continue;
        const prev = said.get(v.pair);
        said.set(v.pair, { same: v.same && (prev?.same ?? true), reason: v.reason.trim() });
      }
      batch.forEach((p, n) => {
        const verdict = said.get(n + 1);
        if (!verdict) warn(`[dedup] the model skipped the pair "${events[p.i].title}" / "${events[p.j].title}"; keeping both`);
        else if (verdict.same) confirmed.set(pairKey(p.i, p.j), verdict.reason);
      });
    } catch (err) {
      warn(`[dedup] model batch failed, its pairs are kept as they are: ${err instanceof Error ? err.message : err}`);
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
      const reason = confirmed.get(pairKey(i, j));
      if (reason === undefined) continue;
      const keep = eventScore(events[i]) >= eventScore(events[j]) ? i : j;
      const drop = keep === i ? j : i;
      console.log(`[dedup]   model: "${events[drop].title}" [${events[drop].source}] → merged into "${events[keep].title}" [${events[keep].source}] (${reason})`);
      events[keep] = mergeFields(events[keep], events[drop]);
      dropped.add(drop);
    }
  } else if (ambiguous.length > 0) {
    warn('[dedup] OPENROUTER_API_KEY not set, skipping model dedup for ambiguous pairs');
  }

  console.log(`[dedup] removed ${dropped.size} duplicates`);
  return events.filter((_, i) => !dropped.has(i));
}
