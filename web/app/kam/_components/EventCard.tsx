'use client';

import Link from 'next/link';
import type { EventRow } from '@lib/types';
import { categoryLabel, categoryIcon } from '@lib/eventCategory';
import { audienceLabel, audienceIcon } from '@lib/targetAudience';
import { formatWhenLine, stripVenueNoise, visibleTime } from '@lib/formatting';
import { INK_3 } from '@lib/theme';
import { PATHS } from '@/app/kam/_lib/paths';
import Badge from '@/app/_components/Badge';
import Poster from '@/app/_components/Poster';

type Props = {
  event: EventRow;
  showDate?: boolean;
  replace?: boolean;
  /** Called just before the card navigates (by mouse, touch or keyboard); the list uses it to remember its scroll. */
  onOpen?: () => void;
};

/** One event as a horizontal card: poster, then when and where, title, badges. */
export default function EventCard({ event, showDate, replace, onOpen }: Props) {
  const cat = event.category;
  const aud = event.targetAudience;
  const CategoryIcon = categoryIcon(cat);
  const vClean = event.venue ? stripVenueNoise(event.venue) : '';
  const when =
    event.isLongRunning || showDate
      ? formatWhenLine(event.start, event.time || undefined, event.end || undefined, true)
      : visibleTime(event.time || undefined);

  const labelParts: string[] = [event.title, categoryLabel(cat)];
  if (aud !== 'dospeli') labelParts.push(audienceLabel(aud));
  if (when) labelParts.push(when);
  if (vClean) labelParts.push(vClean);

  return (
    <Link
      href={PATHS.event(event.slug)}
      replace={replace}
      onClick={onOpen}
      aria-label={labelParts.join(', ')}
      className="flex min-h-30 flex-1 overflow-hidden rounded-2xl border border-line bg-surface hover:border-blue-200 active:bg-blue-50"
    >
      <Poster
        uri={event.imageUrl}
        fallback={<CategoryIcon size={28} color={INK_3} aria-hidden="true" />}
        className="w-28"
        aria-hidden
      />

      <div className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3" aria-hidden="true">
        {when || vClean ? (
          <p className="line-clamp-2 font-sans text-sm text-ink-3">
            {when ? <span className="font-sans-semibold text-blue-600 tabular-nums">{when}</span> : null}
            {when && vClean ? ' · ' : ''}
            {vClean}
          </p>
        ) : null}

        <p className="mt-1 line-clamp-3 font-sans-semibold text-[17px] leading-5.5 text-ink">{event.title}</p>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <Badge icon={CategoryIcon} label={categoryLabel(cat)} />
          {aud !== 'dospeli' && <Badge icon={audienceIcon(aud)} label={audienceLabel(aud)} tone="green" />}
        </div>
      </div>
    </Link>
  );
}
