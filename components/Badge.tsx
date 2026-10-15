import { Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { GREEN, INK_3 } from '@/lib/theme';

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
    <View className={`flex-row items-center gap-1 rounded-full px-2.5 py-1 ${t.box}`}>
      <Icon size={13} color={t.icon} {...({ 'aria-hidden': true } as object)} />
      <Text className={`font-sans-medium text-[13px] leading-4 ${t.text}`}>{label}</Text>
    </View>
  );
}
