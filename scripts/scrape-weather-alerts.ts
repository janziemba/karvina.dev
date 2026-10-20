#!/usr/bin/env npx tsx
/**
 * Reads ČHMÚ's newest warning snapshot (CAP XML, `server/weather/alerts.ts`) and publishes the warnings and
 * outlooks that apply to Karviná as one public JSON object in our own storage, which the weather page reads.
 * A failed run leaves the stored file as it was; the page then shows how old it is instead of "no warnings".
 *
 * Usage:
 *   npm run scrape:weather              writes to Supabase storage
 *   npm run scrape:weather -- --dry-run prints what would be stored
 *
 * Environment: SUPABASE_URL, SUPABASE_SECRET_KEY (see .env.example); a dry run needs neither.
 */
import { createAdminClient } from '../server/lib/supabase';
import { collectAlerts, storeAlerts } from '../server/weather/alerts';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[weather] Reading ČHMÚ warnings${dryRun ? ' (dry run)' : ''}…`);

  const { file, data } = await collectAlerts();
  console.log(`[weather] ${file}, issued ${data.sent}: ${data.alerts.length} warning(s) or outlook(s) for Karviná`);
  for (const a of data.alerts) {
    console.log(`  ${a.kind === 'outlook' ? 'outlook' : `level ${a.level}`}  ${a.event}  ${a.onset} → ${a.expires}`);
  }
  if (dryRun) return;

  await storeAlerts(createAdminClient().storage, data);
  console.log('[weather] Done: weather/alerts.json updated');
}

main().catch((e) => {
  console.error('[weather] Fatal:', e);
  process.exit(1);
});
