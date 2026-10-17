import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { expectedLockHash, readUnlock, writeUnlock } from '@/lib/siteLock';
import { isUnlocked, lockHash } from '@/lib/siteLockHash';
import { BLUE, CANVAS, INK_3 } from '@/lib/theme';

type State = 'checking' | 'locked' | 'open';

/**
 * Shows a password screen instead of the app until the right password has been typed in this browser.
 * Nothing below it is rendered while locked, so no data is requested either. See lib/siteLock.ts for
 * what this does and does not protect.
 */
export default function SiteLock({ children }: { children: ReactNode }) {
  const expected = expectedLockHash();
  // Server rendering and the first client render both start "checking", so they match.
  const [state, setState] = useState<State>('checking');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setState(isUnlocked(readUnlock(), expected) ? 'open' : 'locked');
  }, [expected]);

  if (state === 'open') return <>{children}</>;
  if (state === 'checking') return <View style={{ flex: 1, backgroundColor: CANVAS }} />;

  async function submit() {
    if (busy || !typed) return;
    setBusy(true);
    setError('');
    try {
      const hash = await lockHash(typed);
      if (isUnlocked(hash, expected)) {
        writeUnlock(hash);
        setState('open');
      } else {
        setError('Nesprávné heslo.');
      }
    } catch {
      setError('Heslo se v tomto prohlížeči nepodařilo ověřit.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: CANVAS, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <View className="w-full max-w-sm rounded-2xl border border-line bg-surface p-7" role="main">
        <Text accessibilityRole="header" aria-level={1} className="font-sans-bold text-2xl tracking-tight text-ink">
          Kam v Karviné
        </Text>
        <Text className="mb-5 mt-1 font-sans text-base text-ink-2">
          {expected ? 'Web je zatím soukromý. Zadejte heslo.' : 'Web není nastaven (chybí WEBSITE_PASSWORD).'}
        </Text>

        {expected ? (
          <>
            <Text className="mb-1.5 font-sans-semibold text-sm text-ink-2" nativeID="heslo-label">
              Heslo
            </Text>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              onSubmitEditing={submit}
              secureTextEntry
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              placeholderTextColor={INK_3}
              accessibilityLabel="Heslo"
              accessibilityLabelledBy="heslo-label"
              aria-labelledby="heslo-label"
              className="min-h-12 rounded-xl border border-field bg-surface px-3.5 py-2 font-sans text-base text-ink"
            />
            {error ? (
              <Text accessibilityRole="alert" aria-live="assertive" className="mt-3 font-sans-semibold text-base text-red-600">
                {error}
              </Text>
            ) : null}
            <Pressable
              onPress={submit}
              disabled={busy || !typed}
              accessibilityRole="button"
              accessibilityLabel="Vstoupit"
              className={`mt-4 min-h-12 items-center justify-center rounded-xl border border-blue-600 bg-blue-500 active:bg-blue-600 ${
                busy || !typed ? 'opacity-60' : ''
              }`}
            >
              {busy ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text className="font-sans-semibold text-base text-white">Vstoupit</Text>
              )}
            </Pressable>
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
