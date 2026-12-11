'use client';

import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthTitle } from '@lib/calendar';
import { BLUE } from '@lib/theme';

type Props = {
  month: string;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
};

const BUTTON =
  'flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line-strong bg-surface hover:border-blue-200 active:bg-muted';

function NavButton({ label, disabled, onPress, children }: { label: string; disabled: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      aria-label={label}
      className={`${BUTTON} ${disabled ? 'opacity-40' : ''}`}
    >
      {children}
    </button>
  );
}

/** Month name on the left, "Dnes" and the previous/next arrows on the right. */
export default function CalendarToolbar({ month, canPrev, canNext, onPrev, onNext, onToday }: Props) {
  return (
    <div className="flex items-center gap-2">
      <h2 aria-live="polite" className="min-w-0 flex-1 font-sans-bold text-xl leading-7 text-ink">
        {monthTitle(month)}
      </h2>
      <button
        type="button"
        onClick={onToday}
        aria-label="Přejít na dnešek"
        className="min-h-11 rounded-full border border-line-strong bg-surface px-4 hover:border-blue-200 active:bg-muted"
      >
        <span className="font-sans-medium text-[15px] text-ink">Dnes</span>
      </button>
      <NavButton label="Předchozí měsíc" disabled={!canPrev} onPress={onPrev}>
        <ChevronLeft size={20} color={BLUE} aria-hidden="true" />
      </NavButton>
      <NavButton label="Další měsíc" disabled={!canNext} onPress={onNext}>
        <ChevronRight size={20} color={BLUE} aria-hidden="true" />
      </NavButton>
    </div>
  );
}
