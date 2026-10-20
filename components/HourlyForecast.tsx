import { useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { formatDegrees, formatTemperature, type HourForecast } from '@/lib/weather';
import { weatherLabel } from '@/lib/weatherCode';
import { weatherIcon } from '@/lib/weatherIcon';
import { BLUE, INK } from '@/lib/theme';

const HIDDEN = { 'aria-hidden': true } as object;
const FIRST_HOURS = 12;
/** Container width from which an hour row holds six cells instead of four. */
const SIX_COLUMNS_FROM = 420;

function Hour({ hour }: { hour: HourForecast }) {
  const Icon = weatherIcon(hour.weatherCode, hour.isDay);
  const time = hour.time.slice(11, 16);
  const rain = hour.precipitationProbability !== null && hour.precipitationProbability >= 10 ? Math.round(hour.precipitationProbability) : null;
  const label = [
    time,
    formatTemperature(hour.temperature),
    weatherLabel(hour.weatherCode).toLowerCase(),
    rain !== null ? `pravděpodobnost srážek ${rain} %` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View className="items-center gap-1 py-2" accessible accessibilityLabel={label}>
      <Text className="font-sans text-[13px] leading-4 text-ink-3" {...HIDDEN}>
        {time}
      </Text>
      <View {...HIDDEN}>
        <Icon size={26} color={INK} strokeWidth={1.75} />
      </View>
      <Text className="font-sans-semibold text-base leading-5 text-ink" {...HIDDEN}>
        {formatDegrees(hour.temperature)}
      </Text>
      <Text className="font-sans text-[13px] leading-4 text-ink-3" {...HIDDEN}>
        {rain !== null ? `${rain} %` : ' '}
      </Text>
    </View>
  );
}

/**
 * The coming hours as a wrapping grid (nothing on this site scrolls sideways): the next twelve, and a button
 * for the twelve after that.
 */
export default function HourlyForecast({ hours }: { hours: HourForecast[] }) {
  const [width, setWidth] = useState(0);
  const [all, setAll] = useState(false);
  const columns = width >= SIX_COLUMNS_FROM ? 6 : 4;
  const shown = all ? hours : hours.slice(0, FIRST_HOURS);

  return (
    <View
      role="region"
      aria-label="Počasí po hodinách"
      accessibilityLabel="Počasí po hodinách"
      className="rounded-2xl border border-line bg-surface px-3 pb-2 pt-2"
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      <View role="list" accessibilityRole="list" aria-label="Hodiny" className="flex-row flex-wrap">
        {shown.map((h) => (
          <View key={h.time} role="listitem" style={{ width: `${100 / columns}%` }}>
            <Hour hour={h} />
          </View>
        ))}
      </View>
      {hours.length > FIRST_HOURS ? (
        <Pressable
          onPress={() => setAll((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={all ? 'Zobrazit jen nejbližších 12 hodin' : 'Zobrazit dalších 12 hodin'}
          aria-expanded={all}
          className="mt-1 min-h-11 flex-row items-center justify-center gap-1.5 border-t border-line active:bg-blue-50"
        >
          <Text className="font-sans-semibold text-base text-blue-600">{all ? 'Méně hodin' : 'Dalších 12 hodin'}</Text>
          {all ? <ChevronUp size={18} color={BLUE} {...HIDDEN} /> : <ChevronDown size={18} color={BLUE} {...HIDDEN} />}
        </Pressable>
      ) : null}
    </View>
  );
}
