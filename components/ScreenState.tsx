import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BLUE, CANVAS } from '@/lib/theme';

/** `what` is the plural the visitor is waiting for: "události", "zprávy". */
export function LoadingScreen({ what = 'události' }: { what?: string }) {
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: CANVAS, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        role="status"
        accessibilityLiveRegion="polite"
        aria-live="polite"
        style={{ alignItems: 'center' }}
      >
        <ActivityIndicator size="large" color={BLUE} accessibilityLabel="Načítám" />
        <Text className="mt-4 font-sans text-base text-ink-2">Načítám {what}…</Text>
      </View>
    </SafeAreaView>
  );
}

export function LoadErrorScreen({
  onRetry,
  retrying,
  what = 'Události',
}: {
  onRetry: () => void;
  retrying: boolean;
  /** Nominative plural for the message, capitalised: "Události", "Zprávy". */
  what?: string;
}) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: CANVAS, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
      <View accessibilityRole="alert" accessibilityLiveRegion="assertive" aria-live="assertive">
        <Text className="max-w-md text-center font-sans-medium text-base text-red-600">
          {what} se nepodařilo načíst. Zkontrolujte připojení k internetu a zkuste to znovu.
        </Text>
      </View>
      <Pressable
        onPress={onRetry}
        disabled={retrying}
        accessibilityRole="button"
        accessibilityLabel={`Zkusit načíst ${what.toLowerCase()} znovu`}
        className={`mt-4 min-h-11 justify-center rounded-xl border border-line-strong bg-surface px-5 active:bg-muted ${retrying ? 'opacity-60' : ''}`}
      >
        <Text className="font-sans-semibold text-base text-blue-600">
          {retrying ? 'Načítám…' : 'Zkusit znovu'}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}
