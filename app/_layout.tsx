import '../global.css';
import { createElement, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, View, type ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

const webRoot: ViewStyle = { minHeight: '100dvh' as never, overflow: 'visible' };
const webInner: ViewStyle = { ...webRoot, backgroundColor: '#020617' };

function SkipLink() {
  if (Platform.OS !== 'web') return null;
  return createElement(
    'a',
    { href: '#obsah', className: 'skip-link' },
    'Přeskočit na obsah',
  );
}

export default function RootLayout() {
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

  return (
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView style={Platform.OS === 'web' ? webRoot : { flex: 1 }}>
        <View style={Platform.OS === 'web' ? webInner : { flex: 1, backgroundColor: '#020617' }}>
          <StatusBar style="light" />
          <SkipLink />
          <Stack
            screenOptions={{
              headerShown: false,
              title: 'Kam v Karviné – akce v Karviné',
              contentStyle: Platform.OS === 'web'
                ? { backgroundColor: '#020617', overflow: 'visible' as never, minHeight: '100dvh' as never }
                : { backgroundColor: '#020617' },
            }}
          />
        </View>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );
}
