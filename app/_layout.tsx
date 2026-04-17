import '../global.css';
import 'react-native-get-random-values';
import { createElement } from 'react';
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
  return (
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
  );
}
