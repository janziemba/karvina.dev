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
};

export default config;
