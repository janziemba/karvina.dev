import { AQI_LEVELS, aqiBand, type AirQuality } from '@lib/weather';

function micrograms(v: number): string {
  return `${Math.round(v)} µg/m³`;
}

/**
 * The European Air Quality Index for Karviná, a six-step bar and a line of advice. The steps are told apart
 * by how many are filled, not by colour (the site's accents are not for grading things).
 */
export default function AirQualityCard({ air }: { air: AirQuality }) {
  if (air.aqi === null) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p className="font-sans text-base text-ink-2">Index kvality ovzduší teď není k dispozici.</p>
      </div>
    );
  }
  const band = aqiBand(air.aqi);
  const peak = air.peakNext24h !== null ? aqiBand(air.peakNext24h) : null;
  const worseLater = peak !== null && peak.level > band.level;
  const spoken = [
    `Kvalita ovzduší: ${band.label.toLowerCase()}, index ${Math.round(air.aqi)}`,
    air.pm25 !== null ? `jemné částice PM2,5 ${micrograms(air.pm25)}` : '',
    air.pm10 !== null ? `PM10 ${micrograms(air.pm10)}` : '',
    worseLater ? `během 24 hodin se může zhoršit na ${peak.label.toLowerCase()}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <section role="group" aria-label={spoken} className="rounded-2xl border border-line bg-surface p-4">
      <div aria-hidden="true">
        <div className="flex items-baseline gap-3">
          <p className="font-sans-bold text-[32px] leading-9 tracking-tight text-ink">{Math.round(air.aqi)}</p>
          <p className="min-w-0 flex-1 font-sans-semibold text-lg leading-6 text-ink">{band.label}</p>
        </div>

        <div className="mt-3 flex gap-1">
          {Array.from({ length: AQI_LEVELS }, (_, i) => (
            <div key={i} className={`h-2 flex-1 rounded-full ${i < band.level ? 'bg-ink-2' : 'bg-muted'}`} />
          ))}
        </div>

        <p className="mt-3 font-sans text-base leading-6 text-ink-2">{band.advice}</p>
        {worseLater ? (
          <p className="mt-1 font-sans text-[15px] leading-5 text-ink-2">
            Během 24 hodin se může zhoršit na „{peak.label.toLowerCase()}“.
          </p>
        ) : null}

        <div className="mt-3 flex gap-6 border-t border-line pt-3">
          {air.pm25 !== null ? (
            <div>
              <p className="font-sans text-[13px] leading-4 text-ink-3">Prach PM2,5</p>
              <p className="font-sans-semibold text-base leading-5 text-ink">{micrograms(air.pm25)}</p>
            </div>
          ) : null}
          {air.pm10 !== null ? (
            <div>
              <p className="font-sans text-[13px] leading-4 text-ink-3">Prach PM10</p>
              <p className="font-sans-semibold text-base leading-5 text-ink">{micrograms(air.pm10)}</p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
