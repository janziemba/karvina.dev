import { ALIASES, PARTS } from '../_data/harmonogram';
import type { BioRouteId } from '../_data/harmonogram';
import type { PartId, Weekday } from './types';

/** What a street (or a whole part of the city) is entered under in the harmonograms. */
export type StreetEntry = {
  /** Stable address-safe key, used in the URL and in the calendar file's event ids. */
  id: string;
  /** The street, as the register names it; for a whole part of the city, the part's name. */
  name: string;
  part: PartId;
  /** A stretch of the street that has its own days ("od č.p. 1887/45 po restauraci u Tesarčíka"). */
  segment?: string;
  kind: 'street' | 'part';
  /** Number of address points in the register: the longer streets come first in the suggestions. */
  addresses: number;
  /** False for a street that a harmonogram names but the register does not know (mostly small side streets). */
  inRegister: boolean;
  /** Mixed waste from 120 l bins at family houses (RD document): the weekday. */
  rd?: { weekday: Weekday; note?: string };
  /** Bio waste (BRKO document): which of the five routes. */
  bio?: { route: BioRouteId; note?: string };
  /** The street is on the list of streets whose black bags / manual dump go on Thursday. */
  bags?: { note?: string };
};

/** Lower case without diacritics: how search compares. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}


/** The same street in the other parts of the city (the harmonograms differ between them). */
export function sameNameEntries(entries: StreetEntry[], entry: StreetEntry): StreetEntry[] {
  return entries.filter((e) => e.kind === 'street' && e.name === entry.name && e.id !== entry.id);
}

/** Title of an entry: "Mickiewiczova, Hranice", "Žižkova (od č.p. 1887/45 po restauraci u Tesarčíka), Hranice" or "Celá část Mizerov". */
export function entryLabel(entry: StreetEntry): string {
  if (entry.kind === 'part') return `Celá část ${entry.name}`;
  return `${entry.name}${entry.segment ? ` (${entry.segment})` : ''}, ${PARTS[entry.part]}`;
}

/** How the same street in another place is named in the "it is also in …" line: the part, and the stretch if it is one. */
export function siblingLabel(entry: StreetEntry): string {
  return entry.segment ? `${PARTS[entry.part]} (${entry.segment})` : PARTS[entry.part];
}

/** The ways the documents spell a street that differ from the register's ("ČSA" for "Čsl. armády"), so they can be searched too. */
const ALIAS_WORDS = new Map<string, string[]>();
for (const [alias, canonical] of Object.entries(ALIASES)) {
  ALIAS_WORDS.set(canonical, [...(ALIAS_WORDS.get(canonical) ?? []), fold(alias)]);
}

/**
 * Suggestions for what the visitor has typed: every word they typed has to start a word of the street's name (or of its part), so
 * "zizkova miz" finds Žižkova in Mizerov; streets that begin with the text come first, then the longer streets.
 */
export function searchEntries(entries: StreetEntry[], query: string, limit = 8): StreetEntry[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const scored: { entry: StreetEntry; score: number }[] = [];
  for (const entry of entries) {
    const label = fold(entry.kind === 'part' ? `Celá část ${entry.name}` : entry.name);
    const labelWords = [...label.split(' '), ...(ALIAS_WORDS.get(entry.name) ?? []).flatMap((a) => a.split(' '))];
    const partWords = fold(PARTS[entry.part]).split(' ');
    const matches = words.every(
      (w) => labelWords.some((lw) => lw.startsWith(w)) || (entry.kind === 'street' && partWords.some((pw) => pw.startsWith(w))),
    );
    if (!matches) continue;
    const startsWithText = label.startsWith(words.join(' ')) || (entry.kind === 'part' && fold(entry.name).startsWith(words[0]));
    scored.push({ entry, score: (startsWithText ? 0 : 1) * 1_000_000 - entry.addresses });
  }
  return scored.sort((a, b) => a.score - b.score || a.entry.name.localeCompare(b.entry.name, 'cs')).slice(0, limit).map((s) => s.entry);
}
