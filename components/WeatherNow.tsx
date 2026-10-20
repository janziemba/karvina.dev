import { useState, type ReactElement } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import { Droplets, Gauge, Sun, Sunrise, Sunset, Umbrella, Wind, type LucideIcon } from 'lucide-react-native';
import {
  formatMillimetres,
  formatTemperature,
  formatWindSpeed,
  windDirectionLabel,
  type DayForecast,
  type CurrentWeather,
} from '@/lib/weather';
import { weatherLabel } from '@/lib/weatherCode';
import { weatherIcon } from '@/lib/weatherIcon';
import { INK, INK_3 } from '@/lib/theme';

const HIDDEN = { 'aria-hidden': true } as object;
/** Container width from which the facts sit four to a row instead of two. */
const FOUR_COLUMNS_FROM = 560;

function Fact({ icon: Icon, label, value, detail }: { icon: LucideIcon; label: string; value: string; detail?: string }) {
  return (
    <View className="flex-row items-center gap-3" accessible accessibilityLabel={`${label}: ${value}${detail ? `, ${detail}` : ''}`}>
      <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted" {...HIDDEN}>
        <Icon size={18} color={INK_3} />
      </View>
      <View className="flex-1" {...HIDDEN}>
        <Text className="font-sans text-[13px] leading-4 text-ink-3">{label}</Text>
        <Text className="font-sans-semibold text-base leading-5 text-ink" numberOfLines={1}>
          {value}
        </Text>
        {detail ? (
          <Text className="font-sans text-[13px] leading-4 text-ink-3" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The conditions right now: temperature and sky, then wind, humidity, pressure, rain and the sun. */
export default function WeatherNow({ current, today }: { current: CurrentWeather; today: DayForecast }) {
  const [width, setWidth] = useState(0);
  const columns = width >= FOUR_COLUMNS_FROM ? 4 : 2;
  const Icon = weatherIcon(current.weatherCode, current.isDay);
  const label = weatherLabel(current.weatherCode);
  const feelsLike =
    current.apparentTemperature !== null &&
    Math.round(current.apparentTemperature) !== Math.round(current.temperature)
      ? `Pocitově ${formatTemperature(current.apparentTemperature)}`
      : '';

  const facts: { key: string; node: ReactElement }[] = [];
  if (current.windSpeed !== null) {
    const from = current.windDirection !== null ? ` ${windDirectionLabel(current.windDirection)}` : '';
    facts.push({
      key: 'wind',
      node: (
        <Fact
          icon={Wind}
          label="Vítr"
          value={`${formatWindSpeed(current.windSpeed)}${from}`}
          detail={current.windGusts !== null ? `nárazy ${formatWindSpeed(current.windGusts)}` : undefined}
        />
      ),
    });
  }
  if (current.humidity !== null) {
    facts.push({ key: 'humidity', node: <Fact icon={Droplets} label="Vlhkost" value={`${Math.round(current.humidity)} %`} /> });
  }
  if (current.pressure !== null) {
    facts.push({ key: 'pressure', node: <Fact icon={Gauge} label="Tlak" value={`${Math.round(current.pressure)} hPa`} /> });
  }
  facts.push({
    key: 'rain',
    node: (
      <Fact
        icon={Umbrella}
        label="Srážky dnes"
        value={formatMillimetres(today.precipitationSum)}
        detail={
          today.precipitationProbabilityMax !== null ? `šance ${Math.round(today.precipitationProbabilityMax)} %` : undefined
        }
      />
    ),
  });
  if (today.sunrise) facts.push({ key: 'sunrise', node: <Fact icon={Sunrise} label="Východ slunce" value={today.sunrise} /> });
  if (today.sunset) facts.push({ key: 'sunset', node: <Fact icon={Sunset} label="Západ slunce" value={today.sunset} /> });
  if (today.uvIndexMax !== null) {
    facts.push({
      key: 'uv',
      node: <Fact icon={Sun} label="UV index dnes" value={String(Math.round(today.uvIndexMax * 10) / 10).replace('.', ',')} />,
    });
  }

  return (
    <View
      role="region"
      aria-label="Počasí teď"
      accessibilityLabel="Počasí teď"
      className="rounded-2xl border border-line bg-surface p-4"
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
    >
      <View className="flex-row items-center gap-4" accessible accessibilityLabel={`Teď ${formatTemperature(current.temperature)}, ${label.toLowerCase()}${feelsLike ? `, ${feelsLike.toLowerCase()}` : ''}`}>
        <View {...HIDDEN}>
          <Icon size={56} color={INK} strokeWidth={1.5} />
        </View>
        <View className="flex-1" {...HIDDEN}>
          <Text className="font-sans-bold text-[44px] leading-12 tracking-tight text-ink">
            {formatTemperature(current.temperature)}
          </Text>
          <Text className="font-sans-medium text-lg leading-6 text-ink-2">{label}</Text>
          {feelsLike ? <Text className="font-sans text-sm leading-5 text-ink-3">{feelsLike}</Text> : null}
        </View>
      </View>

      <View className="mt-4 flex-row flex-wrap gap-y-4 border-t border-line pt-4">
        {facts.map((f) => (
          <View key={f.key} style={{ width: `${100 / columns}%`, paddingRight: 12 }}>
            {f.node}
          </View>
        ))}
      </View>
    </View>
  );
}
