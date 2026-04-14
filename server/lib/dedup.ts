import type { AggregatedEvent } from '../types';

function normalize(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function wordSet(s: string): Set<string> {
  return new Set(s.split(/\s+/).filter(Boolean));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const w of a) {
    if (b.has(w)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

const JACCARD_THRESHOLD = 0.75;

function isTitleMatch(normA: string, normB: string): boolean {
  if (normA === normB) return true;
  if (normA.includes(normB) || normB.includes(normA)) return true;
  return jaccard(wordSet(normA), wordSet(normB)) >= JACCARD_THRESHOLD;
}

function richness(ev: AggregatedEvent): number {
  let score = 0;
  if (ev.description) score++;
  if (ev.imageUrl) score++;
  if (ev.venue) score++;
  if (ev.price) score++;
  if (ev.time) score++;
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

/**
 * Remove cross-source duplicates by comparing normalized titles within
 * the same start date. When a duplicate pair is found, the event with
 * more populated fields is kept and any missing fields are copied from
 * the other. Ties prefer the non-Facebook source.
 */
export function deduplicateCrossSources(events: AggregatedEvent[]): AggregatedEvent[] {
  const byDate = new Map<string, AggregatedEvent[]>();
  for (const ev of events) {
    const key = ev.start;
    const arr = byDate.get(key) ?? [];
    arr.push(ev);
    byDate.set(key, arr);
  }

  const dropped = new Set<AggregatedEvent>();

  for (const group of byDate.values()) {
    if (group.length < 2) continue;

    const norms = group.map((ev) => normalize(ev.title));
    for (let i = 0; i < group.length; i++) {
      if (dropped.has(group[i])) continue;
      for (let j = i + 1; j < group.length; j++) {
        if (dropped.has(group[j])) continue;
        if (group[i].source === group[j].source) continue;
        if (!isTitleMatch(norms[i], norms[j])) continue;

        const scoreI = richness(group[i]);
        const scoreJ = richness(group[j]);

        let keep: AggregatedEvent;
        let drop: AggregatedEvent;
        if (scoreI > scoreJ) {
          keep = group[i]; drop = group[j];
        } else if (scoreJ > scoreI) {
          keep = group[j]; drop = group[i];
        } else {
          // Tied — prefer non-Facebook
          if (group[j].source === 'facebook') {
            keep = group[i]; drop = group[j];
          } else {
            keep = group[j]; drop = group[i];
          }
        }

        const merged = mergeFields(keep, drop);
        const keepIdx = group.indexOf(keep);
        group[keepIdx] = merged;
        dropped.add(drop);
      }
    }
  }

  return events.filter((ev) => !dropped.has(ev));
}
