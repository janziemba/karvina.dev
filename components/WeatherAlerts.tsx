import { Pressable, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { ExternalLink, Info, ShieldCheck, TriangleAlert } from 'lucide-react-native';
import { formatNewsAge } from '@/lib/news';
import {
  activeAlerts,
  alertLevelName,
  alertsAreStale,
  formatAlertWindow,
  useWeatherAlerts,
  type WeatherAlert,
} from '@/lib/weatherAlerts';
import { BLUE, INK_3 } from '@/lib/theme';
import { EXTERNAL_LINK } from './NewsCard';
import WeatherSection from './WeatherSection';

const HIDDEN = { 'aria-hidden': true } as object;
const CHMI_WARNINGS = 'https://vystrahy-cr.chmi.cz/';

function ChmiLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href as never} {...EXTERNAL_LINK} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${label} (otevře se v novém okně)`}
        className="min-h-11 flex-row items-center gap-1.5 self-start"
      >
        <Text className="font-sans-semibold text-base text-blue-600">{label}</Text>
        <ExternalLink size={16} color={BLUE} {...HIDDEN} />
      </Pressable>
    </Link>
  );
}

/** The three Meteoalarm levels as steps filled in, not as colours: the site's accents are not for grading things. */
function LevelSteps({ level }: { level: 2 | 3 | 4 }) {
  return (
    <View className="flex-row gap-1" {...HIDDEN}>
      {[2, 3, 4].map((l) => (
        <View key={l} className={`h-1.5 w-8 rounded-full ${l <= level ? 'bg-ink-2' : 'bg-muted'}`} />
      ))}
    </View>
  );
}

function AlertCard({ alert, now }: { alert: WeatherAlert; now: Date }) {
  const outlook = alert.kind === 'outlook';
  const Icon = outlook ? Info : TriangleAlert;
  const when = formatAlertWindow(alert.onset, alert.expires, now);
  const kind = outlook || alert.level === null ? 'Předběžné varování' : `${alertLevelName(alert.level)} výstraha`;

  return (
    <View
      role="listitem"
      className="gap-2 rounded-2xl border border-line-strong bg-surface p-4"
      accessibilityLabel={`${alert.event}, ${kind.toLowerCase()}, ${when}`}
    >
      <View className="flex-row items-center gap-3">
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted" {...HIDDEN}>
          <Icon size={18} color={INK_3} />
        </View>
        <View className="flex-1">
          <Text className="font-sans-semibold text-[17px] leading-6 text-ink">{alert.event}</Text>
          <Text className="font-sans text-[15px] leading-5 text-ink-2">
            {kind} · {when}
          </Text>
        </View>
      </View>
      {!outlook && alert.level !== null ? <LevelSteps level={alert.level} /> : null}
      {alert.description ? <Text className="font-sans text-base leading-6 text-ink">{alert.description}</Text> : null}
      {alert.instruction ? <Text className="font-sans text-[15px] leading-5 text-ink-2">{alert.instruction}</Text> : null}
      <ChmiLink href={alert.url || CHMI_WARNINGS} label="Podrobnosti na webu ČHMÚ" />
    </View>
  );
}

function Notice({ icon: Icon, children }: { icon: typeof Info; children: string }) {
  return (
    <View className="flex-row items-center gap-3 rounded-2xl border border-line bg-surface p-4">
      <View className="h-9 w-9 items-center justify-center rounded-xl bg-muted" {...HIDDEN}>
        <Icon size={18} color={INK_3} />
      </View>
      <Text className="flex-1 font-sans text-base leading-6 text-ink-2">{children}</Text>
    </View>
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
        <View className="gap-1">
          <Notice icon={TriangleAlert}>Výstrahy se nepodařilo načíst, nevíme tedy, zda nějaké platí.</Notice>
          <ChmiLink href={CHMI_WARNINGS} label="Aktuální výstrahy na webu ČHMÚ" />
        </View>
      </WeatherSection>
    );
  }

  const alerts = activeAlerts(data, now);
  const stale = alertsAreStale(data, now);
  const checked = formatNewsAge(data.fetchedAt, now);

  return (
    <WeatherSection title="Výstrahy ČHMÚ" note={checked ? `zkontrolováno ${checked}` : undefined}>
      <View className="gap-3">
        {stale ? (
          <View className="gap-1">
            <Notice icon={TriangleAlert}>
              {`Výstrahy se naposledy podařilo zkontrolovat ${checked || 'dávno'}. Mohou být neaktuální.`}
            </Notice>
            <ChmiLink href={CHMI_WARNINGS} label="Aktuální výstrahy na webu ČHMÚ" />
          </View>
        ) : alerts.length === 0 ? (
          <Notice icon={ShieldCheck}>Pro Karvinou teď neplatí žádná výstraha ČHMÚ.</Notice>
        ) : null}
        {alerts.length ? (
          <View role="list" accessibilityRole="list" aria-label="Platné výstrahy" className="gap-3">
            {alerts.map((a) => (
              <AlertCard key={`${a.event}|${a.onset}|${a.expires}`} alert={a} now={now} />
            ))}
          </View>
        ) : null}
      </View>
    </WeatherSection>
  );
}
