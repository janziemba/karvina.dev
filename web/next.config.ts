import path from 'node:path';
import type { NextConfig } from 'next';

// The app imports the Expo app's framework-free code from ../lib (events, formatting, ics, …), so the bundler's
// root has to be the repo root: Turbopack does not resolve files outside of it.
const repoRoot = path.resolve(process.cwd(), '..');

const config: NextConfig = {
  // `next dev` would otherwise write an AGENTS.md of tool-generated instructions for AI agents into this folder on every
  // start (one block per option).
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: {
    root: repoRoot,
    // ../lib/eventCategory.ts and targetAudience.ts import their icons from lucide-react-native. The web build gets
    // the same icons from lucide-react (same names, same size/color props), so those files are reused unchanged.
    resolveAlias: {
      'lucide-react-native': 'lucide-react',
      // The shared code in ../lib imports these two packages. Pinned to this app's own copies, so that ../lib and web/
      // use the same one (a second copy of react-query means "No QueryClient set") and so that nothing is looked up in
      // the repo root: on Vercel only web/ is installed there.
      '@tanstack/react-query': './node_modules/@tanstack/react-query',
      '@supabase/supabase-js': './node_modules/@supabase/supabase-js',
    },
  },
  outputFileTracingRoot: repoRoot,
  // The shared hooks in ../lib read these two straight from `process.env` (Expo inlines `EXPO_PUBLIC_*` itself), and
  // some of them run in the browser (news, weather warnings, briefing). Next inlines only `NEXT_PUBLIC_*`, so the two
  // public values are named here, one by one. Never spread `process.env` or the root `.env` into this object: it
  // ends up in the client bundle, and the root `.env` holds the secret keys.
  env: {
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  },
  // Karviná 3D (the map/game): a static page in public/3d, copied there by scripts/karvina-3d.mjs, served at /3d. Behind
  // the password gate like the rest (proxy.ts). Its page, scripts and data are checked on every visit (a 304 when
  // unchanged), so that an update never mixes new scripts with old data; the figures (240 MB, they do not change) are
  // kept for a week.
  //
  // Phones get the façade pictures at most 1024 px wide (public/3d-lite, made by scripts/karvina-3d-lite.mjs). The page
  // loads all 50 of them as uncompressed textures, about 0.9 GB of GPU memory, and a Safari tab on an iPhone is killed
  // by iOS well before that (no error, "A problem repeatedly occurred"). A rewrite before the files are looked up, by
  // User-Agent, leaves the page's own code and URLs as they are. (An iPad that asks for the desktop site gets the full-size ones.)
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/3d/tex/facade/:file',
          has: [{ type: 'header' as const, key: 'user-agent', value: '.*(iPhone|iPod|Android|Mobile).*' }],
          destination: '/3d-lite/tex/facade/:file',
        },
      ],
      afterFiles: [{ source: '/3d', destination: '/3d/index.html' }],
      fallback: [],
    };
  },
  async headers() {
    const cache = (source: string, value: string) => ({ source, headers: [{ key: 'Cache-Control', value }] });
    return [
      // the same URL answers differently for phones, so a shared cache must not mix the two
      { source: '/3d/tex/facade/:file', headers: [{ key: 'Vary', value: 'User-Agent' }] },
      cache('/3d', 'no-cache'),
      cache('/3d/:path((?!humans/).*)', 'no-cache'),
      cache('/3d/humans/:path*', 'public, max-age=604800'),
    ];
  },
};

export default config;
