import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import Head from 'expo-router/head';

/**
 * `<Head>` (title/meta tags) only matters on the web. On iOS/Android `expo-router/head` throws unless a
 * hosted `origin` is configured for Handoff in the native build, which made every detail screen crash.
 */
export default function WebHead({ children }: { children: ReactNode }) {
  return Platform.OS === 'web' ? <Head>{children}</Head> : null;
}
