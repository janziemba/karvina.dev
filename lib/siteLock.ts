import Constants from 'expo-constants';

/** localStorage key holding the hash of the password that unlocked this browser. */
export const UNLOCK_KEY = 'kvk_unlock';

/** The hash the app was built with, or undefined when no password was set (then nothing unlocks it). */
export function expectedLockHash(): string | undefined {
  const v = Constants.expoConfig?.extra?.siteLockHash;
  return typeof v === 'string' && v ? v : undefined;
}

export function readUnlock(): string | null {
  try {
    return globalThis.localStorage?.getItem(UNLOCK_KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeUnlock(hash: string): void {
  try {
    globalThis.localStorage?.setItem(UNLOCK_KEY, hash);
  } catch {
    // Private mode or blocked storage: the visitor just has to type the password again next time.
  }
}
