import Link from 'next/link';
import { CalendarDays, List, type LucideIcon } from 'lucide-react';
import { INK_3 } from '@lib/theme';
import { PATHS } from '@/app/karvinok/_lib/paths';

export type ViewName = 'seznam' | 'kalendar';

const OPTIONS: { view: ViewName; label: string; path: string; Icon: LucideIcon }[] = [
  { view: 'seznam', label: 'Seznam', path: PATHS.home, Icon: List },
  { view: 'kalendar', label: 'Kalendář', path: PATHS.calendar, Icon: CalendarDays },
];

/**
 * Switches between the day-by-day list and the month calendar; `query` carries the filters across. The segments carry a
 * word next to the icon from 520 px up: a CSS breakpoint instead of the Expo version's `useWindowDimensions`.
 */
export default function ViewSwitch({ view, query }: { view: ViewName; query: string }) {
  return (
    <nav
      aria-label="Zobrazení událostí"
      className="flex gap-0.5 rounded-full border border-line-strong bg-surface p-0.5"
    >
      {OPTIONS.map(({ view: v, label, path, Icon }) => {
        const active = v === view;
        return (
          <Link
            key={v}
            href={query ? `${path}?${query}` : path}
            replace
            aria-label={`${label}${active ? ', právě zobrazeno' : ''}`}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border px-3 ${
              active
                ? 'border-blue-600 bg-linear-to-b from-blue-500 to-blue-600'
                : 'border-transparent hover:bg-blue-50 active:bg-muted'
            }`}
          >
            <Icon size={18} color={active ? '#ffffff' : INK_3} aria-hidden="true" />
            <span className={`hidden font-sans-medium text-[15px] min-[520px]:inline ${active ? 'text-white' : 'text-ink'}`}>
              {label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
