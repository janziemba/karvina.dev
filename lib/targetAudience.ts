import type { TargetAudience } from './types';

export function audienceLabel(a: TargetAudience): string {
  const m: Record<TargetAudience, string> = {
    deti: 'Pro děti',
    mladistvi: 'Pro mládež',
    dospeli: 'Pro dospělé',
    seniori: 'Pro seniory',
  };
  return m[a] ?? a;
}

export function audienceBadgeClasses(a: TargetAudience): string {
  const m: Record<TargetAudience, string> = {
    deti: 'bg-pink-900/50 text-pink-100 border-pink-700/50',
    mladistvi: 'bg-indigo-900/50 text-indigo-100 border-indigo-700/50',
    dospeli: 'bg-teal-900/50 text-teal-100 border-teal-700/50',
    seniori: 'bg-orange-900/50 text-orange-100 border-orange-700/50',
  };
  return m[a] ?? m.dospeli;
}

const ALL_AUDIENCES: TargetAudience[] = [
  'deti',
  'mladistvi',
  'dospeli',
  'seniori',
];

export { ALL_AUDIENCES };
