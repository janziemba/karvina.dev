import { useMemo, useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { Link } from 'expo-router';
import {
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
  dayLabel,
  dayNumber,
  monthOf,
  monthTitle,
  monthWeeks,
} from '@/lib/calendar';
import { eventCountLabel, stripVenueNoise, visibleTime } from '@/lib/formatting';
import type { EventRow } from '@/lib/types';

/** Container width from which a day cell has room for event titles (same breakpoint as `TileGrid`). */
const TITLES_FROM = 640;
const MAX_CHIPS = 3;
const WIDE_CELL_MIN_HEIGHT = 148;

type Props = {
  /** `YYYY-MM` to show. */
  month: string;
  today: string;
  /** Day whose events are listed under the grid. */
  selected: string;
  /** Events per day; days before today are never looked up. */
  days: Map<string, EventRow[]>;
  onSelect: (ymd: string) => void;
};

const NO_EVENTS: EventRow[] = [];

function moreLabel(n: number): string {
  return n === 1 ? '+1 další' : n <= 4 ? `+${n} další` : `+${n} dalších`;
}

function DayNumber({ ymd, isToday, isSelected, muted }: { ymd: string; isToday: boolean; isSelected: boolean; muted: boolean }) {
  const filled = isToday || isSelected;
  const fill = isToday
    ? 'bg-linear-to-b from-red-500 to-red-600'
    : isSelected
      ? 'bg-linear-to-b from-blue-500 to-blue-600'
      : '';
  return (
    <View className={`h-8 min-w-8 items-center justify-center rounded-full px-1 ${fill}`}>
      <Text
        className={`font-sans-semibold text-sm tabular-nums ${filled ? 'text-white' : muted ? 'text-ink-3' : 'text-ink'}`}
      >
        {dayNumber(ymd)}
      </Text>
    </View>
  );
}

function EventChip({ event }: { event: EventRow }) {
  const time = visibleTime(event.time);
  const venue = event.venue ? stripVenueNoise(event.venue) : '';
  const label = [event.title, time, venue].filter(Boolean).join(', ');
  return (
    <Link href={`/udalost/${event.slug}` as never} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        className="min-h-7 justify-center rounded-lg bg-muted px-1.5 hover:bg-blue-100 active:bg-blue-100"
      >
        <Text numberOfLines={1} className="font-sans-medium text-[13px] leading-4 text-ink">
          {time ? <Text className="font-sans-semibold text-blue-600 tabular-nums">{time} </Text> : null}
          {event.title}
        </Text>
      </Pressable>
    </Link>
  );
}

/**
 * One month as a Monday-first grid. Wide containers show the first events in each day; narrow ones show
 * dots, since titles do not fit seven across. Either way a day is selected to read its events below.
 */
export default function MonthCalendar({ month, today, selected, days, onSelect }: Props) {
  const [width, setWidth] = useState(0);
  const wide = width >= TITLES_FROM;
  const weeks = useMemo(() => monthWeeks(month), [month]);

  return (
    <View
      role="grid"
      aria-label={monthTitle(month)}
      accessibilityLabel={monthTitle(month)}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      className="gap-px overflow-hidden rounded-2xl border border-line bg-line"
    >
      <View role="row" className="flex-row gap-px">
        {WEEKDAYS_SHORT.map((d, i) => (
          <View
            key={d}
            role="columnheader"
            aria-label={WEEKDAYS_LONG[i]}
            className="min-w-0 flex-1 items-center bg-surface py-2"
          >
            <Text className="font-sans-semibold text-[13px] leading-4 text-ink-3" aria-hidden>
              {d}
            </Text>
          </View>
        ))}
      </View>

      {weeks.map((week) => (
        <View key={week[0]} role="row" className="flex-row gap-px">
          {week.map((ymd) => {
            const past = ymd < today;
            const events = past ? NO_EVENTS : (days.get(ymd) ?? NO_EVENTS);
            const isToday = ymd === today;
            const isSelected = ymd === selected;
            const outside = monthOf(ymd) !== month;
            const label = `${dayLabel(ymd)}${isToday ? ', dnes' : ''}, ${
              events.length > 0 ? eventCountLabel(events.length) : 'nic nenajdeme'
            }`;
            const surface = isSelected ? 'bg-blue-50' : past || outside ? 'bg-canvas' : 'bg-surface';
            const number = (
              <DayNumber ymd={ymd} isToday={isToday} isSelected={isSelected} muted={past || outside} />
            );
            const cellProps = {
              role: 'gridcell',
              'aria-selected': isSelected,
            } as object;

            if (!wide) {
              return (
                <View key={ymd} {...cellProps} className={`min-w-0 flex-1 ${surface}`}>
                  <Pressable
                    onPress={() => onSelect(ymd)}
                    disabled={past}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ disabled: past, selected: isSelected }}
                    aria-current={isToday ? 'date' : undefined}
                    className="min-h-14 w-full items-center py-1.5 active:bg-blue-100"
                  >
                    {number}
                    <View className="mt-1 h-1.5 flex-row gap-1" {...({ 'aria-hidden': true } as object)}>
                      {events.slice(0, 3).map((e, i) => (
                        <View key={`${e.id}-${i}`} className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                      ))}
                    </View>
                  </Pressable>
                </View>
              );
            }

            const shown = events.slice(0, MAX_CHIPS);
            const more = events.length - shown.length;
            return (
              <View
                key={ymd}
                {...cellProps}
                className={`min-w-0 flex-1 ${surface}`}
                style={past ? undefined : { minHeight: WIDE_CELL_MIN_HEIGHT }}
              >
                <Pressable
                  onPress={() => onSelect(ymd)}
                  disabled={past}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ disabled: past, selected: isSelected }}
                  aria-current={isToday ? 'date' : undefined}
                  className="min-h-11 w-full flex-row items-center px-2 hover:bg-blue-50"
                >
                  {number}
                </Pressable>
                <View className="gap-1 px-1.5 pb-2">
                  {shown.map((e) => (
                    <EventChip key={e.id} event={e} />
                  ))}
                  {more > 0 ? (
                    <Pressable
                      onPress={() => onSelect(ymd)}
                      accessibilityRole="button"
                      accessibilityLabel={`Zobrazit všech ${events.length} akcí, ${dayLabel(ymd)}`}
                      className="min-h-7 justify-center px-1.5"
                    >
                      <Text className="font-sans-semibold text-[13px] leading-4 text-blue-600">
                        {moreLabel(more)}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
