import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageScrollView } from '@/components/PageScrollView';
import PageHeader from '@/components/PageHeader';
import AirQualityCard from '@/components/AirQualityCard';
import DailyForecast from '@/components/DailyForecast';
import HourlyForecast from '@/components/HourlyForecast';
import RainNowcast from '@/components/RainNowcast';
import RainRadar from '@/components/RainRadar';
import WeatherAlerts from '@/components/WeatherAlerts';
import WeatherAttribution from '@/components/WeatherAttribution';
import WeatherNow from '@/components/WeatherNow';
import WeatherSection from '@/components/WeatherSection';
import WebHead from '@/components/WebHead';
import { LoadErrorScreen, LoadingScreen } from '@/components/ScreenState';
import { pragueLocalNow, todayPragueYmd } from '@/lib/formatting';
import { useNow } from '@/lib/useNow';
import {
  WEATHER_FRESH_MS,
  hoursFrom,
  nowcastSummary,
  useAirQuality,
  useWeather,
} from '@/lib/weather';
import { BLUE, CANVAS, SURFACE } from '@/lib/theme';

/** Two blocks sit side by side once the column is wide enough for both, and stack below that. */
const TWO_UP = { flexGrow: 1, flexShrink: 1, flexBasis: 440, maxWidth: '100%' } as const;

/** Weather for Karviná: now, the next two hours of rain, the coming hours and days, and the air. */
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
    <SafeAreaView
      style={Platform.OS === 'web'
        ? { minHeight: '100dvh' as never, backgroundColor: CANVAS, overflow: 'visible' as never }
        : { flex: 1, backgroundColor: SURFACE }}
      edges={['top']}
    >
      <WebHead>
        <title>Počasí v Karviné – Kam v Karviné</title>
        <meta
          name="description"
          content="Počasí v Karviné: aktuální teplota, déšť v příštích dvou hodinách, předpověď po hodinách i na týden a kvalita ovzduší."
        />
      </WebHead>
      <PageScrollView
        style={{ flex: 1, backgroundColor: CANVAS }}
        contentContainerClassName="w-full pb-20"
        role="main"
        nativeID="obsah"
      >
        <PageHeader section="pocasi" lastUpdated={data.updatedAt} freshForMs={WEATHER_FRESH_MS} />

        <View className="w-full max-w-5xl gap-6 self-center px-4 pt-5">
          {isError ? (
            <Text role="alert" className="font-sans-medium text-sm text-red-600">
              Předpověď se nepodařilo obnovit, zobrazujeme poslední načtenou.
            </Text>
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

          <View className="flex-row flex-wrap gap-6">
            <View style={TWO_UP}>
              <WeatherSection title="Po hodinách">
                <HourlyForecast hours={hours} />
              </WeatherSection>
            </View>
            <View style={TWO_UP}>
              <WeatherSection title="Na týden">
                <DailyForecast days={days} todayYmd={todayYmd} />
              </WeatherSection>
            </View>
          </View>

          <WeatherSection title="Kvalita ovzduší">
            {air.data ? (
              <AirQualityCard air={air.data} />
            ) : air.isError ? (
              <View className="items-start gap-3 rounded-2xl border border-line bg-surface p-4">
                <Text className="font-sans text-base text-ink-2">Kvalitu ovzduší se nepodařilo načíst.</Text>
                <Pressable
                  onPress={() => air.refetch()}
                  disabled={air.isRefetching}
                  accessibilityRole="button"
                  accessibilityLabel="Zkusit načíst kvalitu ovzduší znovu"
                  className={`min-h-11 justify-center rounded-xl border border-line-strong bg-surface px-5 active:bg-muted ${air.isRefetching ? 'opacity-60' : ''}`}
                >
                  <Text className="font-sans-semibold text-base text-blue-600">
                    {air.isRefetching ? 'Načítám…' : 'Zkusit znovu'}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View className="items-center rounded-2xl border border-line bg-surface p-6">
                <ActivityIndicator color={BLUE} accessibilityLabel="Načítám kvalitu ovzduší" />
              </View>
            )}
          </WeatherSection>

          <WeatherAttribution />
        </View>
      </PageScrollView>
    </SafeAreaView>
  );
}
