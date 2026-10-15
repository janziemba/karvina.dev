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
import { EVENT_CATEGORIES, type EventCategory } from './types';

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

const ALL_CATEGORIES: EventCategory[] = [...EVENT_CATEGORIES];

export { ALL_CATEGORIES };
