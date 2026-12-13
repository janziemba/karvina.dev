'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

declare global {
  interface Window {
    __appPathCount?: number;
    __appLastPath?: string;
  }
}

/**
 * Counts the pages visited inside the app since the document was loaded. expo-router's `router.canGoBack()` answers
 * "is there an earlier screen of this app?"; the browser only knows `history.length`, which also counts the sites
 * the visitor came from. "Back to the list" must not send someone who opened a shared link off to where they came
 * from, so the back link asks this instead.
 */
export default function NavTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (window.__appLastPath === pathname) return; // Strict Mode runs effects twice in development.
    window.__appLastPath = pathname;
    window.__appPathCount = (window.__appPathCount ?? 0) + 1;
  }, [pathname]);
  return null;
}

export function canGoBackInApp(): boolean {
  return (window.__appPathCount ?? 0) > 1;
}
