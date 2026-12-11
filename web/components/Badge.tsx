import type { LucideIcon } from 'lucide-react';
import { GREEN, INK_3 } from '@lib/theme';

type Tone = 'neutral' | 'green';

const TONES: Record<Tone, { box: string; text: string; icon: string }> = {
  neutral: { box: 'bg-muted', text: 'text-ink-2', icon: INK_3 },
  green: { box: 'bg-green-50', text: 'text-green-700', icon: GREEN },
};

/** A small label with an icon: grey for the category, green for the audience ("who is it for"). */
export default function Badge({
  icon: Icon,
  label,
  tone = 'neutral',
}: {
  icon: LucideIcon;
  label: string;
  tone?: Tone;
}) {
  const t = TONES[tone];
  return (
    // `whitespace-nowrap`: React Native lets a badge run past its column into the card's padding instead of wrapping its label
    // onto a second line, and the two renderings only match with this.
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 ${t.box}`}>
      <Icon size={13} color={t.icon} aria-hidden="true" />
      <span className={`font-sans-medium text-[13px] leading-4 ${t.text}`}>{label}</span>
    </span>
  );
}
