'use client';

import { Loader2 } from 'lucide-react';
import { pragueLocalNow, todayPragueYmd } from '@lib/formatting';
import { useNow } from '@lib/useNow';
import { WEATHER_FRESH_MS, hoursFrom, nowcastSummary, useAirQuality, useWeather } from '@lib/weather';
import { BLUE } from '@lib/theme';
import PageHeader from '@/app/_components/PageHeader';
import AirQualityCard from './AirQualityCard';
import DailyForecast from './DailyForecast';
import HourlyForecast from './HourlyForecast';
import RainNowcast from './RainNowcast';
import RainRadar from './RainRadar';
import { LoadErrorScreen, LoadingScreen } from './ScreenState';
import WeatherAlerts from './WeatherAlerts';
import WeatherAttribution from './WeatherAttribution';
import WeatherNow from './WeatherNow';
import WeatherSection from './WeatherSection';

/** Two blocks sit side by side once the column is wide enough for both, and stack below that. */
const TWO_UP = 'max-w-full min-w-0 shrink grow basis-[440px]';

/**
 * Weather for Karviná: now, the next two hours of rain, the coming hours and days, and the air. The numbers are fetched
 * in the browser, as in the Expo app (the requests come from the visitor, not from our server), so the server's HTML is
 * the loading state and the page fills in after hydration.
 */
export default function WeatherScreen() {
  const { error, data, refetch, isRefetching, isError } = useWeather();
  const air = useAirQuality();
  const now = useNow();

  // A failed background refresh must not hide the forecast we already have.
  if (error && !data) return <LoadErrorScreen what="Počasí" onRetry={() => refetch()} retrying={isRefetching} />;
  if (!data) return <LoadingScreen what="počasí" />;

  const nowLocal = pragueLocalNow(now);
  const todayYmd = todayPragueYmd(now);
  const today = data.daily.find((d) => d.date === todayYmd) ?? data.daily[0];
  const days = data.daily.filter((d) => d.date >= todayYmd).slice(0, 7);
  const hours = hoursFrom(data.hourly, nowLocal, 24);
  const nowcast = nowcastSummary(data.nowcast, data.current, nowLocal);

  return (
    <main id="obsah" className="w-full pb-20">
      <PageHeader
        title="Počasí v Karviné"
        tagline="Teď, po hodinách i na celý týden."
        lastUpdated={data.updatedAt}
        freshForMs={WEATHER_FRESH_MS}
      />

      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pt-5">
        {isError ? (
          <p role="alert" className="font-sans-medium text-sm text-red-600">
            Předpověď se nepodařilo obnovit, zobrazujeme poslední načtenou.
          </p>
        ) : null}

        <WeatherAlerts now={now} />

        <WeatherSection title="Teď v Karviné">
          <WeatherNow current={data.current} today={today} />
        </WeatherSection>

        {nowcast ? (
          <WeatherSection title="Déšť v příštích 2 hodinách">
            <RainNowcast nowcast={nowcast} />
          </WeatherSection>
        ) : null}

        <WeatherSection title="Radar srážek">
          <RainRadar now={now} />
        </WeatherSection>

        <div className="flex flex-wrap gap-6">
          <div className={TWO_UP}>
            <WeatherSection title="Po hodinách">
              <HourlyForecast hours={hours} />
            </WeatherSection>
          </div>
          <div className={TWO_UP}>
            <WeatherSection title="Na týden">
              <DailyForecast days={days} todayYmd={todayYmd} />
            </WeatherSection>
          </div>
        </div>

        <WeatherSection title="Kvalita ovzduší">
          {air.data ? (
            <AirQualityCard air={air.data} />
          ) : air.isError ? (
            <div className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-4">
              <p className="font-sans text-base text-ink-2">Kvalitu ovzduší se nepodařilo načíst.</p>
              <button
                type="button"
                onClick={() => air.refetch()}
                disabled={air.isRefetching}
                aria-label="Zkusit načíst kvalitu ovzduší znovu"
                className={`min-h-11 rounded-xl border border-line-strong bg-surface px-5 active:bg-muted ${air.isRefetching ? 'opacity-60' : ''}`}
              >
                <span className="font-sans-semibold text-base text-blue-600">{air.isRefetching ? 'Načítám…' : 'Zkusit znovu'}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center rounded-2xl border border-line bg-surface p-6">
              <Loader2 size={20} color={BLUE} className="animate-spin" aria-label="Načítám kvalitu ovzduší" />
            </div>
          )}
        </WeatherSection>

        <WeatherAttribution />
      </div>
    </main>
  );
}
