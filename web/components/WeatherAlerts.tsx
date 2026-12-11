'use client';

import { ExternalLink, Info, ShieldCheck, TriangleAlert, type LucideIcon } from 'lucide-react';
import { formatNewsAge } from '@lib/news';
import { activeAlerts, alertLevelName, alertsAreStale, formatAlertWindow, useWeatherAlerts, type WeatherAlert } from '@lib/weatherAlerts';
import { BLUE, INK_3 } from '@lib/theme';
import WeatherSection from './WeatherSection';

const CHMI_WARNINGS = 'https://vystrahy-cr.chmi.cz/';

function ChmiLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (otevře se v novém okně)`}
      className="flex min-h-11 items-center gap-1.5 self-start"
    >
      <span className="font-sans-semibold text-base text-blue-600">{label}</span>
      <ExternalLink size={16} color={BLUE} aria-hidden="true" />
    </a>
  );
}

/** The three Meteoalarm levels as steps filled in, not as colours: the site's accents are not for grading things. */
function LevelSteps({ level }: { level: 2 | 3 | 4 }) {
  return (
    <div className="flex gap-1" aria-hidden="true">
      {[2, 3, 4].map((l) => (
        <div key={l} className={`h-1.5 w-8 rounded-full ${l <= level ? 'bg-ink-2' : 'bg-muted'}`} />
      ))}
    </div>
  );
}

function AlertCard({ alert, now }: { alert: WeatherAlert; now: Date }) {
  const outlook = alert.kind === 'outlook';
  const Icon = outlook ? Info : TriangleAlert;
  const when = formatAlertWindow(alert.onset, alert.expires, now);
  const kind = outlook || alert.level === null ? 'Předběžné varování' : `${alertLevelName(alert.level)} výstraha`;

  return (
    <li aria-label={`${alert.event}, ${kind.toLowerCase()}, ${when}`} className="flex flex-col gap-2 rounded-2xl border border-line-strong bg-surface p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted" aria-hidden="true">
          <Icon size={18} color={INK_3} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-sans-semibold text-[17px] leading-6 text-ink">{alert.event}</p>
          <p className="font-sans text-[15px] leading-5 text-ink-2">
            {kind} · {when}
          </p>
        </div>
      </div>
      {!outlook && alert.level !== null ? <LevelSteps level={alert.level} /> : null}
      {alert.description ? <p className="font-sans text-base leading-6 whitespace-pre-wrap text-ink">{alert.description}</p> : null}
      {alert.instruction ? <p className="font-sans text-[15px] leading-5 whitespace-pre-wrap text-ink-2">{alert.instruction}</p> : null}
      <ChmiLink href={alert.url || CHMI_WARNINGS} label="Podrobnosti na webu ČHMÚ" />
    </li>
  );
}

function Notice({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted" aria-hidden="true">
        <Icon size={18} color={INK_3} />
      </span>
      <p className="min-w-0 flex-1 font-sans text-base leading-6 text-ink-2">{children}</p>
    </div>
  );
}

/**
 * ČHMÚ's warnings for Karviná. A file that is missing, unreadable or old is said to be exactly that: the page
 * never turns "we could not check" into "no warnings".
 */
export default function WeatherAlerts({ now }: { now: Date }) {
  const { data, isLoading } = useWeatherAlerts();
  if (isLoading) return null;

  if (!data) {
    return (
      <WeatherSection title="Výstrahy ČHMÚ">
        <div className="flex flex-col gap-1">
          <Notice icon={TriangleAlert}>Výstrahy se nepodařilo načíst, nevíme tedy, zda nějaké platí.</Notice>
          <ChmiLink href={CHMI_WARNINGS} label="Aktuální výstrahy na webu ČHMÚ" />
        </div>
      </WeatherSection>
    );
  }

  const alerts = activeAlerts(data, now);
  const stale = alertsAreStale(data, now);
  const checked = formatNewsAge(data.fetchedAt, now);

  return (
    <WeatherSection title="Výstrahy ČHMÚ" note={checked ? `zkontrolováno ${checked}` : undefined}>
      <div className="flex flex-col gap-3">
        {stale ? (
          <div className="flex flex-col gap-1">
            <Notice icon={TriangleAlert}>
              {`Výstrahy se naposledy podařilo zkontrolovat ${checked || 'dávno'}. Mohou být neaktuální.`}
            </Notice>
            <ChmiLink href={CHMI_WARNINGS} label="Aktuální výstrahy na webu ČHMÚ" />
          </div>
        ) : alerts.length === 0 ? (
          <Notice icon={ShieldCheck}>Pro Karvinou teď neplatí žádná výstraha ČHMÚ.</Notice>
        ) : null}
        {alerts.length ? (
          <ul aria-label="Platné výstrahy" className="flex flex-col gap-3">
            {alerts.map((a) => (
              <AlertCard key={`${a.event}|${a.onset}|${a.expires}`} alert={a} now={now} />
            ))}
          </ul>
        ) : null}
      </div>
    </WeatherSection>
  );
}
