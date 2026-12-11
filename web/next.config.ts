import path from 'node:path';
import type { NextConfig } from 'next';

// The pilot imports the Expo app's framework-free code from ../lib (events, formatting, ics, …), so the bundler's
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
    resolveAlias: { 'lucide-react-native': 'lucide-react' },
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
};

export default config;
