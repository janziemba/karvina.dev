import { Text, View } from 'react-native';
import { Droplets } from 'lucide-react-native';
import {
  dayName,
  formatDegrees,
  formatMillimetres,
  formatTemperature,
  type DayForecast,
} from '@/lib/weather';
import { weatherLabel } from '@/lib/weatherCode';
import { weatherIcon } from '@/lib/weatherIcon';
import { INK, INK_3 } from '@/lib/theme';

const HIDDEN = { 'aria-hidden': true } as object;

function Day({ day, todayYmd }: { day: DayForecast; todayYmd: string }) {
  const Icon = weatherIcon(day.weatherCode);
  const { name, short } = dayName(day.date, todayYmd);
  const label = weatherLabel(day.weatherCode);
  const rain = day.precipitationProbabilityMax !== null && day.precipitationProbabilityMax >= 10 ? Math.round(day.precipitationProbabilityMax) : null;
  const spoken = [
    `${name} ${short}`,
    label.toLowerCase(),
    `nejvyšší teplota ${formatTemperature(day.temperatureMax)}`,
    `nejnižší ${formatTemperature(day.temperatureMin)}`,
    rain !== null ? `pravděpodobnost srážek ${rain} %` : '',
    day.precipitationSum >= 0.5 ? `srážky ${formatMillimetres(day.precipitationSum)}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View
      role="listitem"
      accessible
      accessibilityLabel={spoken}
      className="min-h-14 flex-row items-center gap-3 border-b border-line px-4 py-2 last:border-b-0"
    >
      <View className="w-24" {...HIDDEN}>
        <Text className="font-sans-semibold text-base leading-5 text-ink" numberOfLines={1}>
          {name.charAt(0).toUpperCase() + name.slice(1)}
        </Text>
        <Text className="font-sans text-[13px] leading-4 text-ink-3">{short}</Text>
      </View>
      <View {...HIDDEN}>
        <Icon size={26} color={INK} strokeWidth={1.75} />
      </View>
      <View className="flex-1" {...HIDDEN}>
        <Text className="font-sans text-[15px] leading-5 text-ink-2" numberOfLines={1}>
          {label}
        </Text>
        {rain !== null ? (
          <View className="flex-row items-center gap-1">
            <Droplets size={12} color={INK_3} />
            <Text className="font-sans text-[13px] leading-4 text-ink-3">
              {rain} %{day.precipitationSum >= 0.5 ? ` · ${formatMillimetres(day.precipitationSum)}` : ''}
            </Text>
          </View>
        ) : null}
      </View>
      <View className="flex-row items-baseline gap-1.5" {...HIDDEN}>
        <Text className="font-sans-semibold text-base leading-5 text-ink">{formatDegrees(day.temperatureMax)}</Text>
        <Text className="font-sans text-[15px] leading-5 text-ink-3">{formatDegrees(day.temperatureMin)}</Text>
      </View>
    </View>
  );
}

/** One row per day: weekday, sky, chance of rain, highest and lowest temperature. */
export default function DailyForecast({ days, todayYmd }: { days: DayForecast[]; todayYmd: string }) {
  return (
    <View
      role="list"
      accessibilityRole="list"
      aria-label="Počasí na týden"
      accessibilityLabel="Počasí na týden"
      className="overflow-hidden rounded-2xl border border-line bg-surface"
    >
      {days.map((d) => (
        <Day key={d.date} day={d} todayYmd={todayYmd} />
      ))}
    </View>
  );
}
