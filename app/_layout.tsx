import '../global.css';
import { createElement, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, View, type ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { FontDisplay, useFonts } from 'expo-font';
import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
} from '@expo-google-fonts/figtree';
import SiteLock from '@/components/SiteLock';
import { CANVAS } from '@/lib/theme';

const webRoot: ViewStyle = { minHeight: '100dvh' as never, overflow: 'visible' };
const webInner: ViewStyle = { ...webRoot, backgroundColor: CANVAS };

/** On the web, show the fallback font at once and swap when Figtree arrives instead of hiding text. */
function font(source: number) {
  return Platform.OS === 'web' ? { uri: source, display: FontDisplay.SWAP } : source;
}

const FONTS = {
  Figtree_400Regular: font(Figtree_400Regular),
  Figtree_500Medium: font(Figtree_500Medium),
  Figtree_600SemiBold: font(Figtree_600SemiBold),
  Figtree_700Bold: font(Figtree_700Bold),
};

function SkipLink() {
  if (Platform.OS !== 'web') return null;
  return createElement(
    'a',
    { href: '#obsah', className: 'skip-link' },
    'Přeskočit na obsah',
  );
}

export default function RootLayout() {
  // Server rendering registers the fonts in the page head, so the web never waits for them here.
  const [fontsLoaded, fontError] = useFonts(FONTS);

  // One client per app instance (not module-level, so server rendering never shares state between requests).
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // The data changes once a day, so a few minutes of caching is plenty. Leave `gcTime` at its
          // default: it is Infinity on the server, whereas a custom value schedules a timer per query
          // during server rendering and keeps `expo export` (and the deploy job) alive for that long.
          queries: { staleTime: 5 * 60_000, retry: 2 },
        },
      }),
  );

  if (Platform.OS !== 'web' && !fontsLoaded && !fontError) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView style={Platform.OS === 'web' ? webRoot : { flex: 1 }}>
        <View style={Platform.OS === 'web' ? webInner : { flex: 1, backgroundColor: CANVAS }}>
          <StatusBar style="dark" />
          <SkipLink />
          <SiteLock>
            <Stack
              screenOptions={{
                headerShown: false,
                title: 'Kam v Karviné – akce v Karviné',
                contentStyle: Platform.OS === 'web'
                  ? { backgroundColor: CANVAS, overflow: 'visible' as never, minHeight: '100dvh' as never }
                  : { backgroundColor: CANVAS },
              }}
            />
          </SiteLock>
        </View>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}
