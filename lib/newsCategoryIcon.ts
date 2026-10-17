import {
  Briefcase,
  Building2,
  Bus,
  GraduationCap,
  HeartPulse,
  Landmark,
  LayoutGrid,
  Siren,
  Ticket,
  Trophy,
  type LucideIcon,
} from 'lucide-react-native';
import type { NewsCategory } from './newsCategory';

const ICONS: Record<NewsCategory, LucideIcon> = {
  politika: Landmark,
  mesto: Building2,
  doprava: Bus,
  krimi: Siren,
  ekonomika: Briefcase,
  skolstvi: GraduationCap,
  zdravi: HeartPulse,
  kultura: Ticket,
  sport: Trophy,
  ostatni: LayoutGrid,
};

export function newsCategoryIcon(c: NewsCategory): LucideIcon {
  return ICONS[c] ?? LayoutGrid;
}
