import Link from 'next/link';
import { PATHS } from '@/app/karvinok/_lib/paths';

export type SectionName = 'akce' | 'zpravy' | 'pocasi';

const TABS: { section: SectionName; label: string; path: string }[] = [
  { section: 'akce', label: 'Akce', path: PATHS.home },
  { section: 'zpravy', label: 'Zprávy', path: PATHS.news },
  { section: 'pocasi', label: 'Počasí', path: PATHS.weather },
];

/** The parts of the site, as tabs under the title. */
export default function SectionTabs({ section }: { section: SectionName }) {
  return (
    <nav aria-label="Části webu" className="flex gap-6">
      {TABS.map(({ section: s, label, path }) => {
        const active = s === section;
        return (
          <Link
            key={s}
            href={path}
            replace
            aria-label={`${label}${active ? ', právě zobrazeno' : ''}`}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-11 items-center border-b-[3px] ${
              active ? 'border-blue-600' : 'border-transparent hover:border-line-strong'
            }`}
          >
            <span className={`font-sans-semibold text-lg ${active ? 'text-ink' : 'text-ink-2'}`}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
