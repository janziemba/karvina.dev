import { Pressable, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { monthTitle } from '@/lib/calendar';
import { BLUE } from '@/lib/theme';

type Props = {
  month: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
};

const BUTTON = 'min-h-11 min-w-11 items-center justify-center rounded-full border border-line-strong bg-surface hover:border-blue-200 active:bg-muted';

function NavButton({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      className={`${BUTTON} ${disabled ? 'opacity-40' : ''}`}
    >
      {children}
    </Pressable>
  );
}

/** Month name on the left, "Dnes" and the previous/next arrows on the right. */
export default function CalendarToolbar({ month, canPrev, canNext, onPrev, onNext, onToday }: Props) {
  return (
    <View className="flex-row items-center gap-2">
      <Text
        accessibilityRole="header"
        aria-level={2}
        accessibilityLiveRegion="polite"
        aria-live="polite"
        className="flex-1 font-sans-bold text-xl leading-7 text-ink"
      >
        {monthTitle(month)}
      </Text>
      <Pressable
        onPress={onToday}
        accessibilityRole="button"
        accessibilityLabel="Přejít na dnešek"
        className="min-h-11 justify-center rounded-full border border-line-strong bg-surface px-4 hover:border-blue-200 active:bg-muted"
      >
        <Text className="font-sans-medium text-[15px] text-ink">Dnes</Text>
      </Pressable>
      <NavButton label="Předchozí měsíc" disabled={!canPrev} onPress={onPrev}>
        <ChevronLeft size={20} color={BLUE} {...({ 'aria-hidden': true } as object)} />
      </NavButton>
      <NavButton label="Další měsíc" disabled={!canNext} onPress={onNext}>
        <ChevronRight size={20} color={BLUE} {...({ 'aria-hidden': true } as object)} />
      </NavButton>
    </View>
  );
}
