/** Letters that do not decompose into base letter + combining mark (frequent in Polish names). */
const NON_DECOMPOSING: Record<string, string> = { ł: 'l', đ: 'd', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe' };

/** Title without diacritics, case and punctuation; used to compare titles across sources and dates. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[łđøßæœ]/g, (ch) => NON_DECOMPOSING[ch] ?? ch)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function trigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i <= s.length - 3; i++) out.add(s.slice(i, i + 3));
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const v of a) if (b.has(v)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

const SIMILARITY_TRIGRAM = 0.35;

/**
 * Cheap check on two already-normalised titles: equal, one contains the other, or enough
 * shared character trigrams. Deliberately lenient – it only pre-filters candidates.
 */
export function titlesLookSimilar(normA: string, normB: string): boolean {
  if (normA === normB) return true;
  if (normA.includes(normB) || normB.includes(normA)) return true;
  if (normA.length >= 6 && normB.length >= 6) {
    if (jaccard(trigrams(normA), trigrams(normB)) >= SIMILARITY_TRIGRAM) return true;
  }
  return false;
}
