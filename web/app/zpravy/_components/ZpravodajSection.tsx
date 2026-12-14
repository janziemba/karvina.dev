'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { NewsItem } from '@lib/news';
import { BLUE } from '@lib/theme';
import { ZPRAVODAJ_LABEL, zpravodajIssueLabel } from '@lib/zpravodaj';
import TileGrid from '@/app/_components/TileGrid';
import ZpravodajCard from './ZpravodajCard';

/**
 * The newest issues of Karvinský zpravodaj, newest first. Collapsed to one line (naming the latest issue) so
 * the page leads with the news, like the long-running events on the events page.
 */
export default function ZpravodajSection({ issues }: { issues: NewsItem[] }) {
  const [open, setOpen] = useState(false);
  if (issues.length === 0) return null;

  const latest = zpravodajIssueLabel(issues[0].title);
  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${ZPRAVODAJ_LABEL}, nejnovější číslo ${latest}`}
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 text-left hover:border-blue-200 active:bg-blue-50"
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 py-2">
          <span className="font-sans-semibold text-base text-ink">{ZPRAVODAJ_LABEL}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 font-sans-semibold text-[13px] leading-4 text-ink-2">{latest}</span>
        </span>
        <Chevron size={20} color={BLUE} aria-hidden="true" />
      </button>

      {open ? (
        <div className="mt-3 flex flex-col gap-3">
          <p className="font-sans text-sm text-ink-2">Měsíčník města Karviné. Číslo se otevře jako PDF.</p>
          <TileGrid label={ZPRAVODAJ_LABEL}>
            {issues.map((issue) => (
              <ZpravodajCard key={issue.id} issue={issue} />
            ))}
          </TileGrid>
        </div>
      ) : null}
    </section>
  );
}
