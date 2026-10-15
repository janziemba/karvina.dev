import { Platform } from 'react-native';

/**
 * Remembers how far the event list was scrolled and how many days it had loaded, so coming back
 * from an event detail restores the same place instead of starting at the top again.
 */
type Position = { key: string; days: number; y: number };

let saved: Position | null = null;

export function savedDays(key: string, fallback: number): number {
  return saved?.key === key ? Math.max(saved.days, fallback) : fallback;
}

export function rememberDays(key: string, days: number): void {
  saved = { key, days, y: saved?.key === key ? saved.y : 0 };
}

/** Called right before leaving the list; the page scroll is only readable while it is visible. */
export function rememberScroll(): void {
  if (Platform.OS !== 'web' || !saved) return;
  saved.y = window.scrollY;
}

export function savedScroll(key: string): number {
  return saved?.key === key ? saved.y : 0;
}
