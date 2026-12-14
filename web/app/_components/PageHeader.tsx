import type { ReactNode } from 'react';
import Link from 'next/link';
import { formatUpdatedAt, isFreshUpdate } from '@lib/formatting';

type Props = {
  title: string;
  /** Where the title links to (the project's own start page). Leave it out when the title would point at the page it is on. */
  href?: string;
  tagline: string;
  lastUpdated: string;
  /** How old `lastUpdated` may be and still count as fresh; the default suits the daily event scrape. */
  freshForMs?: number;
  /**
   * Opposite the title, on the same line (the events' list/calendar switch, the news' briefing button). It goes straight
   * into the wrapping title row, so an element that needs a line of its own (the briefing's text panel) can have one.
   */
  aside?: ReactNode;
  /** Under the freshness line: the filters of a page that has them. */
  children?: ReactNode;
};

/**
 * The white band on top of the project pages (Kam v Karviné, Zprávy, Počasí): title, tagline and how fresh the data is.
 * What a project adds to it (switch, filters, button) comes in through `aside` and `children`, so this knows nothing of them.
 */
export default function PageHeader({ title, href, tagline, lastUpdated, freshForMs, aside, children }: Props) {
  return (
    <div className="w-full border-b border-line bg-surface">
      <div className="mx-auto w-full max-w-5xl px-4 pt-6 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-3">
          <h1 className="font-sans-bold text-[32px] leading-9 tracking-tight text-ink">
            {href ? (
              <Link href={href} aria-label={`${title}, domů`}>
                {title}
              </Link>
            ) : (
              title
            )}
          </h1>
          {aside}
        </div>
        <p className="mt-1.5 font-sans text-base text-ink-2">{tagline}</p>
        {lastUpdated ? (
          <div className="mt-1.5 flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isFreshUpdate(lastUpdated, new Date(), freshForMs) ? 'bg-green-600' : 'bg-red-500'
              }`}
              aria-hidden="true"
            />
            <p className="font-sans text-sm text-ink-3">Naposledy aktualizováno {formatUpdatedAt(lastUpdated)}</p>
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
