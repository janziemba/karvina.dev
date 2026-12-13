'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { WEEKDAYS_LONG, WEEKDAYS_SHORT, dayLabel, dayNumber, monthOf, monthTitle, monthWeeks } from '@lib/calendar';
import { eventCountLabel, stripVenueNoise, visibleTime } from '@lib/formatting';
import type { EventRow } from '@lib/types';
import { PATHS } from '@/app/karvinok/_lib/paths';

const MAX_CHIPS = 3;

type Props = {
  /** `YYYY-MM` to show. */
  month: string;
  today: string;
  /** Day whose events are listed under the grid. */
  selected: string;
  /** Events per day; days before today are never looked up. */
  days: Record<string, EventRow[]>;
  onSelect: (ymd: string) => void;
};

const NO_EVENTS: EventRow[] = [];

function moreLabel(n: number): string {
  return n === 1 ? '+1 další' : n <= 4 ? `+${n} další` : `+${n} dalších`;
}

function DayNumber({ ymd, isToday, isSelected, muted }: { ymd: string; isToday: boolean; isSelected: boolean; muted: boolean }) {
  const filled = isToday || isSelected;
  const fill = isToday ? 'bg-linear-to-b from-red-500 to-red-600' : isSelected ? 'bg-linear-to-b from-blue-500 to-blue-600' : '';
  return (
    <span className={`flex h-8 min-w-8 items-center justify-center rounded-full px-1 ${fill}`}>
      <span className={`font-sans-semibold text-sm leading-5 tabular-nums ${filled ? 'text-white' : muted ? 'text-ink-3' : 'text-ink'}`}>
        {dayNumber(ymd)}
      </span>
    </span>
  );
}

function EventChip({ event }: { event: EventRow }) {
  const time = visibleTime(event.time);
  const venue = event.venue ? stripVenueNoise(event.venue) : '';
  const label = [event.title, time, venue].filter(Boolean).join(', ');
  return (
    <Link
      href={PATHS.event(event.slug)}
      aria-label={label}
      className="flex min-h-7 items-center rounded-lg bg-muted px-1.5 hover:bg-blue-100 active:bg-blue-100"
    >
      <span className="min-w-0 truncate font-sans-medium text-[13px] leading-4 text-ink">
        {time ? <span className="font-sans-semibold text-blue-600 tabular-nums">{time} </span> : null}
        {event.title}
      </span>
    </Link>
  );
}

/**
 * One month as a Monday-first grid. Wide containers show the first events in each day; narrow ones show dots, since
 * titles do not fit seven across. Both layouts are in the markup and a container query (640 px, the same breakpoint as
 * `TileGrid`) shows one of them, so the server-rendered HTML is right at any width. The Expo version measures the
 * container with `onLayout` and keeps the width in state.
 */
export default function MonthCalendar({ month, today, selected, days, onSelect }: Props) {
  const weeks = useMemo(() => monthWeeks(month), [month]);

  return (
    <div className="@container">
      <div role="grid" aria-label={monthTitle(month)} className="flex flex-col gap-px overflow-hidden rounded-2xl border border-line bg-line">
        <div role="row" className="grid grid-cols-7 gap-px">
          {WEEKDAYS_SHORT.map((d, i) => (
            <div key={d} role="columnheader" aria-label={WEEKDAYS_LONG[i]} className="flex min-w-0 items-center justify-center bg-surface py-2">
              <span className="font-sans-semibold text-[13px] leading-4 text-ink-3" aria-hidden="true">
                {d}
              </span>
            </div>
          ))}
        </div>

        {weeks.map((week) => (
          <div key={week[0]} role="row" className="grid grid-cols-7 gap-px">
            {week.map((ymd) => {
              const past = ymd < today;
              const events = past ? NO_EVENTS : (days[ymd] ?? NO_EVENTS);
              const isToday = ymd === today;
              const isSelected = ymd === selected;
              const outside = monthOf(ymd) !== month;
              const label = `${dayLabel(ymd)}${isToday ? ', dnes' : ''}, ${
                events.length > 0 ? eventCountLabel(events.length) : 'nic nenajdeme'
              }`;
              const surface = isSelected ? 'bg-blue-50' : past || outside ? 'bg-canvas' : 'bg-surface';
              const number = <DayNumber ymd={ymd} isToday={isToday} isSelected={isSelected} muted={past || outside} />;
              const shown = events.slice(0, MAX_CHIPS);
              const more = events.length - shown.length;

              return (
                <div
                  key={ymd}
                  role="gridcell"
                  aria-selected={isSelected}
                  className={`min-w-0 ${surface} ${past ? '' : '@min-[40rem]:min-h-37'}`}
                >
                  {/* Narrow: the whole cell is the button, with a dot per event. */}
                  <button
                    type="button"
                    onClick={() => onSelect(ymd)}
                    disabled={past}
                    aria-label={label}
                    aria-current={isToday ? 'date' : undefined}
                    className="flex min-h-14 w-full flex-col items-center py-1.5 active:bg-blue-100 @min-[40rem]:hidden"
                  >
                    {number}
                    <span className="mt-1 flex h-1.5 gap-1" aria-hidden="true">
                      {events.slice(0, 3).map((e, i) => (
                        <span key={`${e.id}-${i}`} className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                      ))}
                    </span>
                  </button>

                  {/* Wide: the day number is the button, the first events are links below it. */}
                  <div className="hidden @min-[40rem]:block">
                    <button
                      type="button"
                      onClick={() => onSelect(ymd)}
                      disabled={past}
                      aria-label={label}
                      aria-current={isToday ? 'date' : undefined}
                      className="flex min-h-11 w-full items-center px-2 hover:bg-blue-50"
                    >
                      {number}
                    </button>
                    <div className="flex flex-col gap-1 px-1.5 pb-2">
                      {shown.map((e) => (
                        <EventChip key={e.id} event={e} />
                      ))}
                      {more > 0 ? (
                        <button
                          type="button"
                          onClick={() => onSelect(ymd)}
                          aria-label={`Zobrazit všech ${events.length} akcí, ${dayLabel(ymd)}`}
                          className="flex min-h-7 items-center px-1.5 text-left"
                        >
                          <span className="font-sans-semibold text-[13px] leading-4 text-blue-600">{moreLabel(more)}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
