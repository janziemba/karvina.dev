'use client';

import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

/**
 * The shared hooks in ../lib (news, weather, briefing) use react-query, so they need a client above them. Both this
 * import and the one inside ../lib must resolve to the same copy of the package, which is why `web/` does not list
 * it as a dependency of its own (it is found in the repo root, next to the Expo app's).
 */
export default function Providers({ children }: { children: ReactNode }) {
  // One client per browser tab, created in state (not at module level) so server rendering never shares one between
  // requests. Same defaults as the Expo app's root layout.
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60_000, retry: 2 } } }));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
