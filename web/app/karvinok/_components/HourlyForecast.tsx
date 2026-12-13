'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatDegrees, formatTemperature, type HourForecast } from '@lib/weather';
import { weatherLabel } from '@lib/weatherCode';
import { weatherIcon } from '@lib/weatherIcon';
import { BLUE, INK } from '@lib/theme';

const FIRST_HOURS = 12;

function Hour({ hour }: { hour: HourForecast }) {
  const Icon = weatherIcon(hour.weatherCode, hour.isDay);
  const time = hour.time.slice(11, 16);
  const rain =
    hour.precipitationProbability !== null && hour.precipitationProbability >= 10 ? Math.round(hour.precipitationProbability) : null;
  const label = [
    time,
    formatTemperature(hour.temperature),
    weatherLabel(hour.weatherCode).toLowerCase(),
    rain !== null ? `pravděpodobnost srážek ${rain} %` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div role="group" aria-label={label} className="flex flex-col items-center gap-1 py-2">
      <p className="font-sans text-[13px] leading-4 text-ink-3" aria-hidden="true">
        {time}
      </p>
      <div aria-hidden="true">
        <Icon size={26} color={INK} strokeWidth={1.75} />
      </div>
      <p className="font-sans-semibold text-base leading-5 text-ink" aria-hidden="true">
        {formatDegrees(hour.temperature)}
      </p>
      <p className="font-sans text-[13px] leading-4 text-ink-3" aria-hidden="true">
        {rain !== null ? `${rain} %` : ' '}
      </p>
    </div>
  );
}

/**
 * The coming hours as a wrapping grid (nothing on this site scrolls sideways): the next twelve, and a button
 * for the twelve after that. Four cells to a row, six from a card 420 px wide (a container query; the Expo version
 * measures the card with `onLayout`).
 */
export default function HourlyForecast({ hours }: { hours: HourForecast[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? hours : hours.slice(0, FIRST_HOURS);

  return (
    <section aria-label="Počasí po hodinách" className="@container rounded-2xl border border-line bg-surface px-3 pt-2 pb-2">
      <ul aria-label="Hodiny" className="grid grid-cols-4 @min-[394px]:grid-cols-6">
        {shown.map((h) => (
          <li key={h.time}>
            <Hour hour={h} />
          </li>
        ))}
      </ul>
      {hours.length > FIRST_HOURS ? (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          aria-label={all ? 'Zobrazit jen nejbližších 12 hodin' : 'Zobrazit dalších 12 hodin'}
          aria-expanded={all}
          className="mt-1 flex min-h-11 w-full items-center justify-center gap-1.5 border-t border-line active:bg-blue-50"
        >
          <span className="font-sans-semibold text-base text-blue-600">{all ? 'Méně hodin' : 'Dalších 12 hodin'}</span>
          {all ? <ChevronUp size={18} color={BLUE} aria-hidden="true" /> : <ChevronDown size={18} color={BLUE} aria-hidden="true" />}
        </button>
      ) : null}
    </section>
  );
}
