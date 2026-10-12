/**
 * LLM clean-up of event titles and descriptions (Czech editorial rules), via OpenRouter.
 * Identical inputs (e.g. the same film screened many times) are sent only once, and every
 * model answer is sanity-checked before it replaces the original text.
 */
import { z } from 'zod';
import { normalizeTitle } from '../../lib/titleMatch';
import type { AggregatedEvent } from '../types';
import { chunk, mapWithConcurrency } from './concurrency';
import { chatJson, hasOpenRouterKey, warn } from './openrouter';

const TITLE_BATCH = 25;
const DESC_BATCH = 10;
const CONCURRENCY = 4;
export const MAX_DESCRIPTION_LENGTH = 500;

/**
 * Runs `run` over batches of `items`; if a batch fails, retries its items one by one so a single
 * problematic entry cannot take the others down. `run` returns results keyed by batch-local index.
 */
async function runInBatches<I, O>(
  items: readonly I[],
  batchSize: number,
  label: string,
  run: (batch: readonly I[]) => Promise<Map<number, O>>,
): Promise<Map<number, O>> {
  const batches = chunk(items.map((item, index) => ({ item, index })), batchSize);
  const perBatch = await mapWithConcurrency(batches, CONCURRENCY, async (batch) => {
    const found = new Map<number, O>();
    try {
      const res = await run(batch.map((b) => b.item));
      for (const [local, value] of res) {
        if (Number.isInteger(local) && local >= 0 && local < batch.length) found.set(batch[local].index, value);
      }
      return found;
    } catch (err) {
      console.error(`[${label}] batch failed${batch.length > 1 ? ', retrying one by one' : ''}:`, err instanceof Error ? err.message : err);
      if (batch.length === 1) return found;
    }
    for (const b of batch) {
      try {
        const res = await run([b.item]);
        const value = res.get(0);
        if (value !== undefined) found.set(b.index, value);
      } catch {
        console.warn(`[${label}]   ⚠ skipped item ${b.index}`);
      }
    }
    return found;
  });

  const merged = new Map<number, O>();
  for (const m of perBatch) for (const [k, v] of m) merged.set(k, v);
  return merged;
}

// ── Phase 1: titles ─────────────────────────────────────────────────────────

const titleSchema = z.object({
  results: z.array(z.object({ index: z.number(), title: z.string() })),
});

const TITLE_SYSTEM = `Jsi editor kulturního webu "Kam v Karviné". Tvým úkolem je vyčistit a sjednotit titulky událostí.

Pravidla:
- Odstraň POUZE:
  • prefix žánru nebo cyklu před názvem filmu či díla, např. "FK:", "FILMOVÝ KLUB –", "Kino:", "Film:"
  • datum, čas, místo konání a cenu (jsou v jiných polích)
  • uvozovky kolem názvu díla, pokud po odstranění prefixu zbyl samotný název (z "FILMOVÝ KLUB – „Otec“" udělej "Otec")
- Vše ostatní ZACHOVEJ: jména osob a účinkujících, názvy cyklů a festivalů (Bookstart, Tady Vary…), popisek druhu akce (beseda, výstava, koncert) i podtitulky oddělené pomlčkou nebo dvojtečkou
- Použij správnou českou typografii (pomlčka – místo -, české uvozovky „ “)
- Titulky psané celé VELKÝMI PÍSMENY převeď na běžnou velikost písmen, zkratky (MěDK, HC, TJ…) ponech
- U sportovních zápasů zachovej formát "Domácí – Hosté"
- Opravuj jen zjevné překlepy. Nikdy nepřidávej informace, které v původním titulku nejsou. Neměň jména osob, názvy děl ani čísla dílů.
- Pokud je titulek v pořádku, vrať ho beze změny

Vstup je JSON pole objektů {index, title, category}. Vrať objekt {"results": [{"index", "title"}]} se všemi indexy ze vstupu.`;

/** Accepts a polished title only if it is still recognisably the same title. */
export function isSaneTitleChange(original: string, polished: string): boolean {
  const next = polished.trim();
  // Typography fixes (quotes, dashes) add a few characters at most; the model must not add information.
  if (!next || next.length > original.length + 8) return false;
  const a = normalizeTitle(original);
  const b = normalizeTitle(next);
  if (!a || !b) return next.length > 0;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  // Word overlap: most words of the shorter title must survive.
  const wa = new Set(a.split(' '));
  const wb = b.split(' ');
  const shared = wb.filter((w) => wa.has(w)).length;
  return shared / Math.min(wa.size, wb.length) >= 0.6;
}

export async function polishTitles(events: AggregatedEvent[]): Promise<AggregatedEvent[]> {
  if (events.length === 0) return events;
  if (!hasOpenRouterKey()) {
    warn('[polish-titles] OPENROUTER_API_KEY not set, skipping');
    return events;
  }

  const unique = new Map<string, { title: string; category: string }>();
  for (const e of events) unique.set(`${e.title}\u0000${e.category}`, { title: e.title, category: e.category });
  const entries = [...unique.entries()];
  console.log(`[polish-titles] Polishing ${entries.length} distinct titles (of ${events.length} events)…`);

  const results = await runInBatches(entries, TITLE_BATCH, 'polish-titles', async (batch) => {
    const input = batch.map(([, v], index) => ({ index, title: v.title, category: v.category }));
    const out = await chatJson({
      system: TITLE_SYSTEM,
      prompt: JSON.stringify(input),
      schema: titleSchema,
      schemaName: 'polished_titles',
      maxTokens: 4096,
    });
    return new Map(out.results.map((r) => [r.index, r.title.trim()]));
  });

  const polishedByKey = new Map<string, string>();
  let changed = 0;
  let rejected = 0;
  entries.forEach(([key, v], i) => {
    const ai = results.get(i);
    if (ai === undefined) return;
    if (ai === v.title) return;
    if (!isSaneTitleChange(v.title, ai)) {
      rejected++;
      console.warn(`[polish-titles]   ✗ rejected "${v.title}" → "${ai}"`);
      return;
    }
    changed++;
    console.log(`[polish-titles]   ✎ "${v.title}" → "${ai}"`);
    polishedByKey.set(key, ai);
  });

  console.log(`[polish-titles] Done: ${changed}/${entries.length} titles modified, ${rejected} rejected`);
  return events.map((e) => {
    const next = polishedByKey.get(`${e.title}\u0000${e.category}`);
    return next ? { ...e, title: next } : e;
  });
}

// ── Phase 2: descriptions ───────────────────────────────────────────────────

const descSchema = z.object({
  results: z.array(z.object({ index: z.number(), description: z.string() })),
});

const DESC_SYSTEM = `Jsi editor kulturního webu "Kam v Karviné". Tvým úkolem je vyčistit a sjednotit popisky událostí.

Pravidla:
- Odstraň HTML tagy, entity (&amp; apod.), zbytky HTML
- Odstraň organizační poznámky, upozornění typu "Změna programu vyhrazena", "Vstupenky na pokladně"
- Odstraň kontaktní údaje, telefonní čísla, e-maily
- Odstraň opakování informací, které jsou v jiných polích (datum, čas, cena, místo konání)
- Odstraň reklamní balast ("Těšíme se na Vás!", "Přijďte!", "Nenechte si ujít!")
- Lehce přeformuluj text tak, aby byl plynulý a čtivý, ale zachovej faktický obsah. Nic si nevymýšlej.
- Piš česky; je-li originál v jiném jazyce (např. polsky), stručně ho česky shrň
- Popis, který obsahuje jen tým a soutěž (např. "HCB Karviná · Evropská liga"), převeď na jednu stručnou větu (např. "Zápas evropské ligy.")
- Pokud je popis jinak bezvýznamný, vrať prázdný řetězec
- Maximální délka popisu: ${MAX_DESCRIPTION_LENGTH} znaků

Vstup je JSON pole objektů {index, title, description, venue}. Vrať objekt {"results": [{"index", "description"}]} se všemi indexy ze vstupu.`;

/** Cuts at a sentence (or word) boundary so a trimmed description does not end mid-word. */
export function clampDescription(text: string, max = MAX_DESCRIPTION_LENGTH): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (sentence >= max * 0.5) return cut.slice(0, sentence + 1);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > 0 ? space : max - 1).trimEnd()}…`;
}

export async function polishDescriptions(events: AggregatedEvent[]): Promise<AggregatedEvent[]> {
  if (events.length === 0) return events;
  if (!hasOpenRouterKey()) {
    warn('[polish-desc] OPENROUTER_API_KEY not set, skipping');
    return events;
  }

  const keyOf = (e: AggregatedEvent) => `${e.title}\u0000${e.description ?? ''}\u0000${e.venue ?? ''}`;
  const unique = new Map<string, AggregatedEvent>();
  for (const e of events) if (e.description?.trim()) unique.set(keyOf(e), e);
  const entries = [...unique.entries()];
  console.log(`[polish-desc] Polishing ${entries.length} distinct descriptions (of ${events.length} events)…`);

  const results = await runInBatches(entries, DESC_BATCH, 'polish-desc', async (batch) => {
    const input = batch.map(([, e], index) => ({
      index,
      title: e.title,
      description: (e.description ?? '').slice(0, 800),
      venue: e.venue ?? '',
    }));
    const out = await chatJson({
      system: DESC_SYSTEM,
      prompt: JSON.stringify(input),
      schema: descSchema,
      schemaName: 'polished_descriptions',
      maxTokens: 8192,
    });
    return new Map(out.results.map((r) => [r.index, clampDescription(r.description)]));
  });

  const polishedByKey = new Map<string, string>();
  let changed = 0;
  entries.forEach(([key, e], i) => {
    const ai = results.get(i);
    if (ai === undefined || ai === (e.description ?? '').trim()) return;
    changed++;
    console.log(`[polish-desc]   ✎ "${e.title}": "${(e.description ?? '').slice(0, 60)}…" → "${ai.slice(0, 60)}…"`);
    polishedByKey.set(key, ai);
  });

  console.log(`[polish-desc] Done: ${changed}/${entries.length} descriptions modified`);
  return events.map((e) => {
    const next = polishedByKey.get(keyOf(e));
    if (next === undefined) return e;
    return { ...e, description: next || undefined };
  });
}
