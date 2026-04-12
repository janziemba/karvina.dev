import type { EventCategory } from './types';

export function categoryLabel(c: EventCategory): string {
  const m: Record<EventCategory, string> = {
    koncert: 'Koncert',
    divadlo: 'Divadlo',
    kino: 'Kino',
    sport: 'Sport',
    vystavy: 'Výstavy',
    'prednasky-besedy': 'Přednášky a besedy',
    'kurzy-workshopy': 'Kurzy a workshopy',
    ostatni: 'Ostatní',
  };
  return m[c] ?? c;
}

export function categoryBadgeClasses(c: EventCategory): string {
  const m: Record<EventCategory, string> = {
    koncert: 'bg-violet-900/60 text-violet-100 border-violet-700/50',
    divadlo: 'bg-rose-900/50 text-rose-100 border-rose-700/50',
    kino: 'bg-blue-950/70 text-blue-100 border-blue-500/45',
    sport: 'bg-emerald-900/50 text-emerald-100 border-emerald-700/50',
    vystavy: 'bg-amber-950/50 text-amber-100 border-amber-600/45',
    'prednasky-besedy': 'bg-sky-950/60 text-sky-100 border-sky-600/45',
    'kurzy-workshopy': 'bg-lime-950/60 text-lime-100 border-lime-600/45',
    ostatni: 'bg-stone-800/90 text-stone-100 border-stone-500/45',
  };
  return m[c] ?? m.ostatni;
}

const ALL_CATEGORIES: EventCategory[] = [
  'koncert',
  'divadlo',
  'kino',
  'sport',
  'vystavy',
  'prednasky-besedy',
  'kurzy-workshopy',
  'ostatni',
];

export { ALL_CATEGORIES };
