'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { EventRow } from '@lib/types';
import { BLUE } from '@lib/theme';
import EventCard from './EventCard';
import TileGrid from '@/app/_components/TileGrid';

/**
 * Exhibitions and other long-running events. Collapsed to one line so the list leads with what is on
 * soon; `forceOpen` keeps it open when it is all the current filter leaves.
 */
export default function LongRunningSection({
  events,
  forceOpen,
  onOpenEvent,
}: {
  events: EventRow[];
  forceOpen?: boolean;
  onOpenEvent?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (events.length === 0) return null;

  const expanded = open || !!forceOpen;
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={expanded}
        aria-label={`Dlouhodobé akce, ${events.length}`}
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 hover:border-blue-200 active:bg-blue-50"
      >
        <span className="flex items-center gap-2">
          <span className="font-sans-semibold text-base text-ink">Dlouhodobé akce</span>
          <span className="flex min-w-6 items-center justify-center rounded-full bg-muted px-2 py-0.5">
            <span className="font-sans-semibold text-[13px] leading-4 text-ink-2">{events.length}</span>
          </span>
        </span>
        <Chevron size={20} color={BLUE} aria-hidden="true" />
      </button>

      {expanded ? (
        <div className="mt-3 flex flex-col gap-3">
          <p className="font-sans text-sm text-ink-2">Výstavy a podobné akce na delší období.</p>
          <TileGrid label="Dlouhodobé akce">
            {events.map((item) => (
              <EventCard key={item.id} event={item} onOpen={onOpenEvent} />
            ))}
          </TileGrid>
        </div>
      ) : null}
    </section>
  );
}
