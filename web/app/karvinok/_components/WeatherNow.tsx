import type { ReactElement } from 'react';
import { Droplets, Gauge, Sun, Sunrise, Sunset, Umbrella, Wind, type LucideIcon } from 'lucide-react';
import {
  formatMillimetres,
  formatTemperature,
  formatWindSpeed,
  windDirectionLabel,
  type DayForecast,
  type CurrentWeather,
} from '@lib/weather';
import { weatherLabel } from '@lib/weatherCode';
import { weatherIcon } from '@lib/weatherIcon';
import { INK, INK_3 } from '@lib/theme';

function Fact({ icon: Icon, label, value, detail }: { icon: LucideIcon; label: string; value: string; detail?: string }) {
  return (
    <div role="group" aria-label={`${label}: ${value}${detail ? `, ${detail}` : ''}`} className="flex items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted" aria-hidden="true">
        <Icon size={18} color={INK_3} />
      </span>
      <div className="min-w-0 flex-1" aria-hidden="true">
        <p className="font-sans text-[13px] leading-4 text-ink-3">{label}</p>
        <p className="truncate font-sans-semibold text-base leading-5 text-ink">{value}</p>
        {detail ? <p className="truncate font-sans text-[13px] leading-4 text-ink-3">{detail}</p> : null}
      </div>
    </div>
  );
}

/**
 * The conditions right now: temperature and sky, then wind, humidity, pressure, rain and the sun. The facts sit two to
 * a row, four from a card 560 px wide (a container query, measured on the content box: 560 less padding and border).
 */
export default function WeatherNow({ current, today }: { current: CurrentWeather; today: DayForecast }) {
  const Icon = weatherIcon(current.weatherCode, current.isDay);
  const label = weatherLabel(current.weatherCode);
  const feelsLike =
    current.apparentTemperature !== null && Math.round(current.apparentTemperature) !== Math.round(current.temperature)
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
        detail={today.precipitationProbabilityMax !== null ? `šance ${Math.round(today.precipitationProbabilityMax)} %` : undefined}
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
    <section aria-label="Počasí teď" className="@container rounded-2xl border border-line bg-surface p-4">
      <div
        role="group"
        aria-label={`Teď ${formatTemperature(current.temperature)}, ${label.toLowerCase()}${feelsLike ? `, ${feelsLike.toLowerCase()}` : ''}`}
        className="flex items-center gap-4"
      >
        <div className="shrink-0" aria-hidden="true">
          <Icon size={56} color={INK} strokeWidth={1.5} />
        </div>
        <div className="min-w-0 flex-1" aria-hidden="true">
          <p className="font-sans-bold text-[44px] leading-12 tracking-tight text-ink">{formatTemperature(current.temperature)}</p>
          <p className="font-sans-medium text-lg leading-6 text-ink-2">{label}</p>
          {feelsLike ? <p className="font-sans text-sm leading-5 text-ink-3">{feelsLike}</p> : null}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-y-4 border-t border-line pt-4 @min-[526px]:grid-cols-4">
        {facts.map((f) => (
          <div key={f.key} className="min-w-0 pr-3">
            {f.node}
          </div>
        ))}
      </div>
    </section>
  );
}
