import { Baby, Backpack, User, HeartHandshake } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { TARGET_AUDIENCES, type TargetAudience } from './types';

export function audienceLabel(a: TargetAudience): string {
  const m: Record<TargetAudience, string> = {
    deti: 'Pro děti',
    mladistvi: 'Pro mládež',
    dospeli: 'Pro dospělé',
    seniori: 'Pro seniory',
  };
  return m[a] ?? a;
}

export function audienceIcon(a: TargetAudience): LucideIcon {
  const m: Record<TargetAudience, LucideIcon> = {
    deti: Baby,
    mladistvi: Backpack,
    dospeli: User,
    seniori: HeartHandshake,
  };
  return m[a] ?? User;
}

const ALL_AUDIENCES: TargetAudience[] = [...TARGET_AUDIENCES];

export { ALL_AUDIENCES };
