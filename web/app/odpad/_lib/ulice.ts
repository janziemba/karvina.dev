import register from '../_data/ulice-ruian.json';
import {
  ALIASES,
  BIO_ROUTES,
  PARTS,
  RD_ROUTES,
  THURSDAY_BAGS,
  type StreetGroup,
  type StreetToken,
} from '../_data/harmonogram';
import { fold, type StreetEntry } from './hledani';
import type { PartId } from './types';

function idOf(name: string, part: PartId): string {
  return `${fold(name).replace(/ /g, '-')}-${part}`;
}

/** Notes are whole sentences; the same one is not repeated when a street is listed twice. */
function mergeNote(a: string | undefined, b: string | undefined): string | undefined {
  if (!b) return a;
  if (!a) return b;
  return a.includes(b) ? a : `${a} ${b}`;
}

export type StreetIndex = {
  entries: StreetEntry[];
  /** Harmonogram streets that could not be placed on any street of the register (they get no events). */
  unplaced: string[];
  /** Harmonogram streets the register does not know, so they were added from the harmonogram under their part. */
  addedFromDocuments: string[];
};

let cached: StreetIndex | null = null;

/**
 * The street list of the page: every street of Karviná from the register (RÚIAN), each with what the three documents
 * say about it, plus one entry for each whole part of the city. The documents and the register spell some streets
 * differently, `ALIASES` bridges that; a street the register does not know is added from the document.
 */
export function buildIndex(): StreetIndex {
  if (cached) return cached;

  const map = new Map<string, StreetEntry>();
  const byName = new Map<string, StreetEntry[]>();
  const segments = new Map<string, StreetEntry>();
  const unplaced: string[] = [];
  const addedFromDocuments: string[] = [];

  function add(name: string, part: PartId, addresses: number, inRegister: boolean): StreetEntry {
    const entry: StreetEntry = { id: idOf(name, part), name, part, kind: 'street', addresses, inRegister };
    map.set(`${name}|${part}`, entry);
    byName.set(name, [...(byName.get(name) ?? []), entry]);
    return entry;
  }

  for (const street of register.streets) add(street.name, street.part as PartId, street.addresses, true);

  const partEntries = (Object.keys(PARTS) as PartId[]).map<StreetEntry>((part) => ({
    id: `cast-${part}`,
    name: PARTS[part],
    part,
    kind: 'part',
    addresses: 0,
    inRegister: true,
  }));

  /** Finds the entries a harmonogram street stands for; adds one under the first allowed part when there is none. */
  function resolve(token: StreetToken, group: StreetGroup | null): StreetEntry[] {
    const { name: documentName, parts: ownParts } = typeof token === 'string' ? { name: token, parts: undefined } : token;
    const name = ALIASES[documentName] ?? documentName;
    const parts = ownParts ?? group?.parts ?? null;
    const found = parts
      ? parts.flatMap((part) => map.get(`${name}|${part}`) ?? [])
      : [...(byName.get(name) ?? [])];
    if (found.length > 0) return found;
    if (!parts) {
      unplaced.push(name);
      return [];
    }
    addedFromDocuments.push(`${name} (${PARTS[parts[0]]})`);
    return [add(name, parts[0], 0, false)];
  }

  /** A stretch of a street with its own day: an entry of its own, next to the street's (which keeps the other days). */
  function segmentOf(token: Exclude<StreetToken, string>, group: StreetGroup): StreetEntry[] {
    const name = ALIASES[token.name] ?? token.name;
    return (token.parts ?? group.parts).flatMap((part) => {
      const base = map.get(`${name}|${part}`);
      if (!base || !token.segment) return [];
      const id = `${base.id}-${fold(token.segment).split(' ').slice(0, 3).join('-')}`;
      const existing = segments.get(id);
      if (existing) return [existing];
      // the stretch is part of the street, so whatever the street has from other documents it has too (the 120 l bins)
      const entry: StreetEntry = { ...base, id, segment: token.segment, addresses: base.addresses - 0.5, rd: base.rd, bio: undefined, bags: base.bags };
      segments.set(id, entry);
      return [entry];
    });
  }

  /** Every entry a table row covers, each with the note of the street it came from ("celé" = the whole part). */
  function targetsOf(group: StreetGroup): { entry: StreetEntry; note?: string }[] {
    if (group.streets === 'celé') {
      return [...map.values(), ...partEntries].filter((e) => group.parts.includes(e.part)).map((entry) => ({ entry }));
    }
    return group.streets.flatMap((token) => {
      const note = typeof token === 'string' ? undefined : token.note;
      const entries = typeof token !== 'string' && token.segment ? segmentOf(token, group) : resolve(token, group);
      return entries.map((entry) => ({ entry, note }));
    });
  }

  // 120 l bins at family houses
  for (const route of RD_ROUTES) {
    for (const group of route.groups) {
      for (const { entry, note } of targetsOf(group)) {
        if (entry.rd && entry.rd.weekday !== route.weekday) {
          throw new Error(`${entry.name} (${PARTS[entry.part]}) má v dokumentu RD dva různé dny svozu`);
        }
        entry.rd = { weekday: route.weekday, note: mergeNote(entry.rd?.note, note) };
      }
    }
  }

  // bio waste
  for (const route of BIO_ROUTES) {
    for (const group of route.groups) {
      for (const { entry, note } of targetsOf(group)) {
        if (entry.bio && entry.bio.route !== route.id) {
          throw new Error(`${entry.name} (${PARTS[entry.part]}) je v dokumentu o bioodpadu ve dvou trasách`);
        }
        entry.bio = { route: route.id, note: mergeNote(entry.bio?.note, note) };
      }
    }
  }

  // black bags on Thursday
  for (const token of THURSDAY_BAGS) {
    const note = typeof token === 'string' ? undefined : token.note;
    for (const entry of resolve(token, null)) entry.bags = { note: mergeNote(entry.bags?.note, note) };
  }

  const entries = [
    ...[...map.values(), ...segments.values()].sort((a, b) => a.name.localeCompare(b.name, 'cs') || a.part.localeCompare(b.part)),
    ...partEntries,
  ];
  cached = { entries, unplaced, addedFromDocuments };
  return cached;
}

export function findEntry(id: string): StreetEntry | undefined {
  return buildIndex().entries.find((e) => e.id === id);
}

export { fold, entryLabel, sameNameEntries, searchEntries, type StreetEntry } from './hledani';
