import { Pressable, Text, View } from 'react-native';
import { Link } from 'expo-router';

export type SectionName = 'akce' | 'zpravy' | 'pocasi';

const TABS: { section: SectionName; label: string; path: string }[] = [
  { section: 'akce', label: 'Akce', path: '/' },
  { section: 'zpravy', label: 'Zprávy', path: '/zpravy' },
  { section: 'pocasi', label: 'Počasí', path: '/pocasi' },
];

/** The parts of the site, as tabs under the title. */
export default function SectionTabs({ section }: { section: SectionName }) {
  return (
    <View
      role="navigation"
      aria-label="Části webu"
      accessibilityLabel="Části webu"
      className="flex-row gap-6"
    >
      {TABS.map(({ section: s, label, path }) => {
        const active = s === section;
        return (
          <Link key={s} href={path as never} replace asChild>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${label}${active ? ', právě zobrazeno' : ''}`}
              aria-current={active ? 'page' : undefined}
              className={`min-h-11 justify-center border-b-[3px] ${
                active ? 'border-blue-600' : 'border-transparent hover:border-line-strong'
              }`}
            >
              <Text className={`font-sans-semibold text-lg ${active ? 'text-ink' : 'text-ink-2'}`}>{label}</Text>
            </Pressable>
          </Link>
        );
      })}
    </View>
  );
}
