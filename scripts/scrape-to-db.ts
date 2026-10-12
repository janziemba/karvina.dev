#!/usr/bin/env npx tsx
/**
 * Standalone scrape script (local machine / GitHub Actions).
 * Collects all events (including Facebook via Playwright), classifies and cleans them,
 * deduplicates, and syncs the result into the Supabase `events` table.
 *
 * Usage:
 *   npm run scrape                       full run, writes to Supabase
 *   npm run scrape -- --dry-run          no database access; prints a summary
 *   npm run scrape -- --dry-run --out=rows.json   ... and saves the rows that would be written
 *   npm run scrape -- --only=medk,rkka   run just these sources
 *
 * Environment: SUPABASE_URL, SUPABASE_SECRET_KEY, OPENROUTER_API_KEY (see .env.example)
 */
import { writeFileSync } from 'node:fs';
import { todayPragueYmd } from '../lib/formatting';
import { collectAllEvents } from '../server/aggregate';
import { chunk } from '../server/lib/concurrency';
import { warn } from '../server/lib/openrouter';
import { createAdminClient, type AdminClient } from '../server/lib/supabase';
import { buildRows, planSync, type EventInsert, type ExistingEvent, type SyncPlan } from '../server/lib/sync';

const UPSERT_BATCH = 100;
const DELETE_BATCH = 100;
const PAGE_SIZE = 1000;

function flag(name: string): string | true | undefined {
  const hit = process.argv.slice(2).find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return undefined;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : true;
}

async function fetchExisting(db: AdminClient): Promise<ExistingEvent[]> {
  const rows: ExistingEvent[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await db
      .from('events')
      .select('event_id, source, title, start_date, end_date')
      .order('event_id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Cannot read existing events: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

/** Upserts in batches; if a batch is rejected, retries its rows one by one to isolate the bad one. */
async function upsertRows(db: AdminClient, rows: EventInsert[]): Promise<{ ok: number; failed: string[] }> {
  let ok = 0;
  const failed: string[] = [];
  for (const batch of chunk(rows, UPSERT_BATCH)) {
    const { error } = await db.from('events').upsert(batch, { onConflict: 'event_id' });
    if (!error) {
      ok += batch.length;
      continue;
    }
    console.warn(`[scrape] Batch upsert failed (${error.message}); retrying ${batch.length} rows one by one`);
    for (const row of batch) {
      const single = await db.from('events').upsert(row, { onConflict: 'event_id' });
      if (single.error) {
        failed.push(`${row.source}: "${row.title}" — ${single.error.message}`);
      } else {
        ok += 1;
      }
    }
  }
  return { ok, failed };
}

async function deleteRows(db: AdminClient, eventIds: string[]): Promise<number> {
  let deleted = 0;
  for (const batch of chunk(eventIds, DELETE_BATCH)) {
    const { error } = await db.from('events').delete().in('event_id', batch);
    if (error) throw new Error(`Cannot delete stale events: ${error.message}`);
    deleted += batch.length;
  }
  return deleted;
}

function logPlan(plan: SyncPlan) {
  for (const p of plan.protectedSources) {
    // Not-attempted sources are normal in a partial run; everything else deserves attention.
    if (p.reason === 'not part of this run') continue;
    warn(`[scrape] Keeping stored events of "${p.source}": ${p.reason}`);
  }
  for (const d of plan.crossDeduped) {
    console.log(`[scrape] Cross-dedup: skipping "${d.title}" [${d.source}] — already covered by "${d.matchTitle}" [${d.matchSource}]`);
  }
}

async function main() {
  const dryRun = flag('dry-run') === true;
  const outFile = typeof flag('out') === 'string' ? (flag('out') as string) : undefined;
  const onlyFlag = flag('only');
  const only = typeof onlyFlag === 'string' ? onlyFlag.split(',').map((s) => s.trim()).filter(Boolean) : undefined;

  console.log(`[scrape] Starting scrape pipeline${dryRun ? ' (dry run)' : ''}${only ? ` for: ${only.join(', ')}` : ''}…`);
  const t0 = Date.now();

  const data = await collectAllEvents({ only });
  console.log(
    `[scrape] Pipeline done in ${((Date.now() - t0) / 1000).toFixed(1)}s: ` +
      `regular=${data.events.length} longRunning=${data.longRunningEvents.length} errors=${data.errors.length}`,
  );
  for (const err of data.errors) warn(`[scrape] source "${err.source}" failed: ${err.message}`);

  const failedSources = new Set(data.errors.map((e) => e.source));
  if (data.attemptedSources.length > 0 && failedSources.size === data.attemptedSources.length) {
    throw new Error('Every source failed; leaving the database untouched.');
  }

  const { rows, skipped } = buildRows(data.events, data.longRunningEvents);
  for (const s of skipped) warn(`[scrape] Skipping event with invalid date — ${s}`);
  if (rows.length === 0) {
    throw new Error('The pipeline produced no events; leaving the database untouched.');
  }

  console.log('\n[scrape] Final events:');
  for (const r of rows) {
    const extras = [
      r.csfd_rating ? `ČSFD ${r.csfd_rating}%` : '',
      r.idivadlo_rating ? `i-divadlo ${r.idivadlo_rating}%` : '',
      r.price ?? '',
    ].filter(Boolean);
    console.log(
      `  [${r.is_long_running ? 'long-running' : 'regular'}] ${r.title} | ${r.start_date} | ${r.source} | ${r.category}/${r.target_audience}` +
        (extras.length ? ` | ${extras.join(' | ')}` : ''),
    );
  }

  if (outFile) {
    writeFileSync(outFile, JSON.stringify(rows, null, 2));
    console.log(`[scrape] Wrote ${rows.length} rows to ${outFile}`);
  }

  if (dryRun) {
    console.log(`\n[scrape] Dry run: would sync ${rows.length} events (no database access).`);
    return;
  }

  const db = createAdminClient();
  console.log('\n[scrape] Querying existing events…');
  const existing = await fetchExisting(db);
  console.log(`[scrape] Found ${existing.length} existing events`);

  const plan = planSync({
    fresh: rows,
    existing,
    failedSources,
    attemptedSources: data.attemptedSources,
    today: todayPragueYmd(),
  });
  logPlan(plan);

  // Write new data first so readers never see a gap, then remove what is gone.
  const { ok, failed } = await upsertRows(db, plan.upserts);
  const deleted = await deleteRows(db, plan.deleteEventIds);

  console.log(
    `[scrape] Done: upserted=${ok}/${plan.upserts.length} deleted=${deleted} ` +
      `crossDeduped=${plan.crossDeduped.length} errors=${data.errors.length} ` +
      `failedSources=[${[...failedSources].join(',')}]`,
  );
  if (failed.length > 0) {
    for (const f of failed) console.error(`[scrape] Row rejected: ${f}`);
    throw new Error(`${failed.length} rows could not be written`);
  }
}

main().catch((e) => {
  console.error('[scrape] Fatal:', e);
  process.exit(1);
});
