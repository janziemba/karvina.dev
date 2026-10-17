import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Link } from 'expo-router';
import { CalendarDays, List, type LucideIcon } from 'lucide-react-native';
import { INK_3 } from '@/lib/theme';

export type ViewName = 'seznam' | 'kalendar';

const OPTIONS: { view: ViewName; label: string; path: string; Icon: LucideIcon }[] = [
  { view: 'seznam', label: 'Seznam', path: '/', Icon: List },
  { view: 'kalendar', label: 'Kalendář', path: '/kalendar', Icon: CalendarDays },
];

/** Window width from which the segments carry a word next to the icon. */
const LABELS_FROM = 520;

/** Switches between the day-by-day list and the month calendar; `query` carries the filters across. */
export default function ViewSwitch({ view, query }: { view: ViewName; query: string }) {
  const { width } = useWindowDimensions();
  const showLabels = width >= LABELS_FROM;

  return (
    <View
      role="navigation"
      aria-label="Zobrazení událostí"
      accessibilityLabel="Zobrazení událostí"
      className="flex-row gap-0.5 rounded-full border border-line-strong bg-surface p-0.5"
    >
      {OPTIONS.map(({ view: v, label, path, Icon }) => {
        const active = v === view;
        return (
          <Link
            key={v}
            href={(query ? `${path}?${query}` : path) as never}
            replace
            asChild
          >
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${label}${active ? ', právě zobrazeno' : ''}`}
              aria-current={active ? 'page' : undefined}
              className={`min-h-11 min-w-11 flex-row items-center justify-center gap-1.5 rounded-full border px-3 ${
                active
                  ? 'border-blue-600 bg-linear-to-b from-blue-500 to-blue-600'
                  : 'border-transparent hover:bg-blue-50 active:bg-muted'
              }`}
            >
              <Icon size={18} color={active ? '#ffffff' : INK_3} {...({ 'aria-hidden': true } as object)} />
              {showLabels ? (
                <Text className={`font-sans-medium text-[15px] ${active ? 'text-white' : 'text-ink'}`}>
                  {label}
                </Text>
              ) : null}
            </Pressable>
          </Link>
        );
      })}
    </View>
  );
}
