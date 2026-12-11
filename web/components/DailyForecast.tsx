import { Droplets } from 'lucide-react';
import { dayName, formatDegrees, formatMillimetres, formatTemperature, type DayForecast } from '@lib/weather';
import { weatherLabel } from '@lib/weatherCode';
import { weatherIcon } from '@lib/weatherIcon';
import { INK, INK_3 } from '@lib/theme';

function Day({ day, todayYmd }: { day: DayForecast; todayYmd: string }) {
  const Icon = weatherIcon(day.weatherCode);
  const { name, short } = dayName(day.date, todayYmd);
  const label = weatherLabel(day.weatherCode);
  const rain =
    day.precipitationProbabilityMax !== null && day.precipitationProbabilityMax >= 10 ? Math.round(day.precipitationProbabilityMax) : null;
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
    <li aria-label={spoken} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 last:border-b-0">
      <div className="w-24 shrink-0" aria-hidden="true">
        <p className="truncate font-sans-semibold text-base leading-5 text-ink">{name.charAt(0).toUpperCase() + name.slice(1)}</p>
        <p className="font-sans text-[13px] leading-4 text-ink-3">{short}</p>
      </div>
      <div className="shrink-0" aria-hidden="true">
        <Icon size={26} color={INK} strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1" aria-hidden="true">
        <p className="truncate font-sans text-[15px] leading-5 text-ink-2">{label}</p>
        {rain !== null ? (
          <div className="flex items-center gap-1">
            <Droplets size={12} color={INK_3} />
            <p className="font-sans text-[13px] leading-4 text-ink-3">
              {rain} %{day.precipitationSum >= 0.5 ? ` · ${formatMillimetres(day.precipitationSum)}` : ''}
            </p>
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-baseline gap-1.5" aria-hidden="true">
        <p className="font-sans-semibold text-base leading-5 text-ink">{formatDegrees(day.temperatureMax)}</p>
        <p className="font-sans text-[15px] leading-5 text-ink-3">{formatDegrees(day.temperatureMin)}</p>
      </div>
    </li>
  );
}

/** One row per day: weekday, sky, chance of rain, highest and lowest temperature. */
export default function DailyForecast({ days, todayYmd }: { days: DayForecast[]; todayYmd: string }) {
  return (
    <ul aria-label="Počasí na týden" className="overflow-hidden rounded-2xl border border-line bg-surface">
      {days.map((d) => (
        <Day key={d.date} day={d} todayYmd={todayYmd} />
      ))}
    </ul>
  );
}
