import { createHash } from 'crypto';

export function makeEventId(parts: string[]): string {
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 20);
}

/** Letters that do not decompose into base letter + combining mark. */
const EXTRA_LETTERS: Record<string, string> = { ł: 'l', đ: 'd', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe' };

/** Characters of the event id appended to the slug; the app resolves outdated slugs by this suffix. */
export const SLUG_ID_LENGTH = 8;
const MAX_SLUG_BASE = 80;

/**
 * URL slug: readable title part plus a stable id suffix, e.g. `koncert-jana-nováka-1a2b3c4d`
 * (diacritics removed). The title part may change when the title is re-polished; the suffix
 * never does, so links keep working (see `fetchEventBySlug`).
 */
export function makeSlug(title: string, eventId: string, idLength: number = SLUG_ID_LENGTH): string {
  const base = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[łđøßæœ]/g, (ch) => EXTRA_LETTERS[ch] ?? ch)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_BASE)
    .replace(/-+$/g, '');

  return `${base || 'udalost'}-${eventId.slice(0, idLength)}`;
}
