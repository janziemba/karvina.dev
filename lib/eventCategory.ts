import {
  Music,
  Theater,
  Sparkles,
  Film,
  Trophy,
  Image,
  Mic,
  GraduationCap,
  LayoutGrid,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { EventCategory } from './types';

export function categoryLabel(c: EventCategory): string {
  const m: Record<EventCategory, string> = {
    koncerty: 'Koncerty',
    divadlo: 'Divadlo',
    'predstaveni-show': 'Představení a show',
    kino: 'Kino',
    sport: 'Sport',
    vystavy: 'Výstavy',
    'prednasky-besedy': 'Přednášky a besedy',
    'kurzy-workshopy': 'Kurzy a workshopy',
    ostatni: 'Ostatní',
  };
  return m[c] ?? c;
}

export function categoryIcon(c: EventCategory): LucideIcon {
  const m: Record<EventCategory, LucideIcon> = {
    koncerty: Music,
    divadlo: Theater,
    'predstaveni-show': Sparkles,
    kino: Film,
    sport: Trophy,
    vystavy: Image,
    'prednasky-besedy': Mic,
    'kurzy-workshopy': GraduationCap,
    ostatni: LayoutGrid,
  };
  return m[c] ?? LayoutGrid;
}

export function categoryBadgeClasses(c: EventCategory): string {
  const m: Record<EventCategory, string> = {
    koncerty: 'bg-violet-900/60 text-violet-100 border-violet-700/50',
    divadlo: 'bg-rose-900/50 text-rose-100 border-rose-700/50',
    'predstaveni-show': 'bg-fuchsia-900/50 text-fuchsia-100 border-fuchsia-700/50',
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
  'koncerty',
  'divadlo',
  'predstaveni-show',
  'kino',
  'sport',
  'vystavy',
  'prednasky-besedy',
  'kurzy-workshopy',
  'ostatni',
];

export { ALL_CATEGORIES };
