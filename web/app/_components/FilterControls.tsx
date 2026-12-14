'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Search, SlidersHorizontal, X } from 'lucide-react';
import { BLUE, INK_2, INK_3, RED } from '@lib/theme';

/** Building blocks of the filter bars of the events and the news. */

export const CHIP = 'flex min-h-11 items-center gap-1.5 rounded-full border px-4';
export const IDLE_CHIP = 'border-line-strong bg-surface hover:border-blue-200 active:bg-muted';
export const ACTIVE_CHIP = 'border-blue-600 bg-linear-to-b from-blue-500 to-blue-600';

/** `list` with `item` removed if it is in there, added at the end otherwise. */
export function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

type ChipProps = {
  label: string;
  a11yLabel: string;
  active: boolean;
  onPress: () => void;
  icon?: (color: string) => ReactNode;
};

/** A toggle: tap to switch on, tap again to switch off. Chips of one group are independent of each other. */
export function Chip({ label, a11yLabel, active, onPress, icon }: ChipProps) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={a11yLabel}
      aria-pressed={active}
      className={`${CHIP} ${active ? ACTIVE_CHIP : IDLE_CHIP}`}
    >
      {icon?.(active ? '#ffffff' : INK_3)}
      <span className={`font-sans-medium text-[15px] ${active ? 'text-white' : 'text-ink'}`}>{label}</span>
    </button>
  );
}

/** The "Filtry" button that opens the panel with the secondary filters; `count` of them are on. */
export function FilterToggle({ count, expanded, onPress }: { count: number; expanded: boolean; onPress: () => void }) {
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const on = count > 0;
  return (
    <button
      type="button"
      onClick={onPress}
      aria-expanded={expanded}
      aria-label={on ? `Další filtry, aktivních ${count}` : 'Další filtry'}
      className={`${CHIP} ${on ? 'border-blue-200 bg-blue-50 active:bg-blue-100' : IDLE_CHIP}`}
    >
      <SlidersHorizontal size={16} color={on ? BLUE : INK_2} aria-hidden="true" />
      <span className={`font-sans-medium text-[15px] ${on ? 'text-blue-700' : 'text-ink'}`}>Filtry</span>
      {on ? (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5">
          <span className="font-sans-bold text-xs leading-4 text-white">{count}</span>
        </span>
      ) : null}
      <Chevron size={16} color={on ? BLUE : INK_2} aria-hidden="true" />
    </button>
  );
}

/** The grey panel under the chips that holds the secondary filters. */
export function FilterPanel({ children }: { children: ReactNode }) {
  return <div className="mt-3 flex flex-col gap-5 rounded-2xl border border-line bg-canvas p-4">{children}</div>;
}

/** A titled group of chips. */
export function FilterSection({ label, children }: { label: string; children: ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId}>
      <p className="mb-2 font-sans-semibold text-sm text-ink-2" id={labelId}>
        {label}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

type SearchProps = {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  a11yLabel: string;
};

/**
 * The value lives in the URL, and Next applies a `history.replaceState` to `useSearchParams` in a transition, a moment
 * after the keystroke. An input bound straight to it would drop or reorder fast typing, so the field keeps its own
 * text and only follows `value` when the URL changed from somewhere else (a link, "Zrušit filtry", back).
 */
export function SearchField({ value, onChange, placeholder, a11yLabel }: SearchProps) {
  const labelId = useId();
  const inputId = useId();
  const [draft, setDraft] = useState(value);
  const lastSent = useRef(value);

  useEffect(() => {
    if (value !== lastSent.current) {
      lastSent.current = value;
      setDraft(value);
    }
  }, [value]);

  function update(next: string) {
    lastSent.current = next;
    setDraft(next);
    onChange(next);
  }

  return (
    <div>
      <label className="mb-2 block font-sans-semibold text-sm text-ink-2" id={labelId} htmlFor={inputId}>
        Hledat
      </label>
      <div className="relative flex flex-col justify-center">
        <input
          id={inputId}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          value={draft}
          onChange={(e) => update(e.target.value)}
          placeholder={placeholder}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          aria-label={a11yLabel}
          aria-labelledby={labelId}
          className="min-h-12 w-full rounded-xl border border-field bg-surface py-2 pr-12 pl-11 font-sans text-base text-ink placeholder:text-ink-3"
        />
        <span className="pointer-events-none absolute left-3.5" aria-hidden="true">
          <Search size={18} color={INK_3} />
        </span>
        {draft ? (
          <button
            type="button"
            onClick={() => update('')}
            aria-label="Smazat hledání"
            className="absolute right-0 flex h-12 w-12 items-center justify-center"
          >
            <X size={18} color={INK_2} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** "Zobrazeno 3 z 40" with the reset button; empty while no filter is on. */
export function ActiveSummary({
  active,
  visibleCount,
  totalCount,
  onReset,
}: {
  active: boolean;
  visibleCount: number;
  totalCount: number;
  onReset: () => void;
}) {
  return (
    <div aria-live="polite">
      {active ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-4">
          <p className="font-sans text-sm text-ink-2">
            Zobrazeno {visibleCount} z {totalCount}
          </p>
          <button
            type="button"
            onClick={onReset}
            aria-label="Zrušit všechny filtry"
            className="flex min-h-11 items-center gap-1"
          >
            <X size={16} color={RED} aria-hidden="true" />
            <span className="font-sans-semibold text-sm text-red-600">Zrušit filtry</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
