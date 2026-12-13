import path from 'node:path';
import type { NextConfig } from 'next';
import { projectHref } from './lib/project';
import { PROJECTS } from './projects';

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
  // Everything below comes from the list of projects (projects.ts) and each project's own project.ts. A static project is
  // a finished website in public/<slug>/ and is served at /<slug> (by itself Next would serve only /<slug>/index.html).
  async redirects() {
    return PROJECTS.flatMap((p) => p.redirects ?? []);
  },
  async rewrites() {
    return {
      beforeFiles: PROJECTS.flatMap((p) => p.rewritesBeforeFiles ?? []),
      afterFiles: PROJECTS.filter((p) => p.kind === 'static').map((p) => ({
        source: projectHref(p),
        destination: `${projectHref(p)}/index.html`,
      })),
      fallback: [],
    };
  },
  async headers() {
    return PROJECTS.flatMap((p) => p.headers ?? []);
  },
};

export default config;
