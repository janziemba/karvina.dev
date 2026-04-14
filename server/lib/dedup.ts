import type { AggregatedEvent } from '../types';

function normalize(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function trigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i <= s.length - 3; i++) {
    out.add(s.slice(i, i + 3));
  }
  return out;
}

function jaccardSets(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const v of a) {
    if (b.has(v)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function wordSet(s: string): Set<string> {
  return new Set(s.split(/\s+/).filter(Boolean));
}

const TRIGRAM_THRESHOLD = 0.55;
const WORD_JACCARD_THRESHOLD = 0.75;

function isTitleMatch(normA: string, normB: string): boolean {
  if (normA === normB) return true;
  if (normA.includes(normB) || normB.includes(normA)) return true;
  // Trigram similarity handles Czech inflection (different word endings)
  if (normA.length >= 6 && normB.length >= 6) {
    if (jaccardSets(trigrams(normA), trigrams(normB)) >= TRIGRAM_THRESHOLD) return true;
  }
  if (jaccardSets(wordSet(normA), wordSet(normB)) >= WORD_JACCARD_THRESHOLD) return true;
  return false;
}

const SOURCE_PRIORITY: Record<string, number> = {
  'medk': 10,
  'kino-centrum': 10,
  'rkka': 10,
  'hardcafe': 10,
  'lodicky-dokoran': 9,
  'lodickydokoran-web': 9,
  'livesport': 8,
  'goout-karvina': 7,
  'facebook': 5,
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

/**
 * Remove cross-source duplicates by comparing normalized titles within
 * the same start date. Uses trigram similarity to handle Czech inflection
 * (e.g. "prohlídka" vs "prohlídky"). When a duplicate pair is found, the
 * event with more populated fields is kept and missing fields are copied
 * from the other.
 */
export function deduplicateCrossSources(events: AggregatedEvent[]): AggregatedEvent[] {
  const byDate = new Map<string, AggregatedEvent[]>();
  for (const ev of events) {
    const arr = byDate.get(ev.start) ?? [];
    arr.push(ev);
    byDate.set(ev.start, arr);
  }

  const dropped = new Set<AggregatedEvent>();

  for (const group of byDate.values()) {
    if (group.length < 2) continue;

    const norms = group.map((ev) => normalize(ev.title));
    for (let i = 0; i < group.length; i++) {
      if (dropped.has(group[i])) continue;
      for (let j = i + 1; j < group.length; j++) {
        if (dropped.has(group[j])) continue;
        if (!isTitleMatch(norms[i], norms[j])) continue;

        const scoreI = eventScore(group[i]);
        const scoreJ = eventScore(group[j]);

        const keep = scoreI >= scoreJ ? group[i] : group[j];
        const drop = keep === group[i] ? group[j] : group[i];

        const merged = mergeFields(keep, drop);
        const keepIdx = group.indexOf(keep);
        group[keepIdx] = merged;
        dropped.add(drop);
      }
    }
  }

  return events.filter((ev) => !dropped.has(ev));
}
