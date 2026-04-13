import { createHash } from 'crypto';

export function makeEventId(parts: string[]): string {
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 20);
}

const DIACRITICS: Record<string, string> = {
  á: 'a', č: 'c', ď: 'd', é: 'e', ě: 'e', í: 'i', ň: 'n',
  ó: 'o', ř: 'r', š: 's', ť: 't', ú: 'u', ů: 'u', ý: 'y', ž: 'z',
};

export function makeSlug(title: string, eventId: string): string {
  const base = title
    .toLowerCase()
    .replace(/[áčďéěíňóřšťúůýž]/g, (ch) => DIACRITICS[ch] ?? ch)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const suffix = eventId.slice(0, 6);
  return `${base}-${suffix}`;
}
