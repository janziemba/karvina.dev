/**
 * Remembers how many days the event list had loaded and how far the page was scrolled, so coming back from an event
 * detail restores the same place instead of starting at the top with five days again. Module state, like the Expo
 * app's `lib/listPosition.ts` (which cannot be shared: it imports react-native). Client only.
 */
type Position = { key: string; days: number; y: number };

let saved: Position | null = null;

export function savedDays(key: string, fallback: number): number {
  return saved?.key === key ? Math.max(saved.days, fallback) : fallback;
}

export function rememberDays(key: string, days: number): void {
  saved = { key, days, y: saved?.key === key ? saved.y : 0 };
}

/** Called right before leaving the list: the page scroll is only readable while the list is on screen. */
export function rememberScroll(): void {
  if (!saved) return;
  saved.y = window.scrollY;
}

export function savedScroll(key: string): number {
  return saved?.key === key ? saved.y : 0;
}
