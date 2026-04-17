#!/usr/bin/env npx tsx
/**
 * Standalone scrape script for GitHub Actions.
 * Collects all events (including Facebook via Playwright),
 * deduplicates, enriches, and upserts into InstantDB.
 *
 * Required env vars: INSTANT_APP_ID, INSTANT_APP_ADMIN_TOKEN, GOOGLE_GENERATIVE_AI_API_KEY
 */
import { id } from '@instantdb/admin';
import adminDb from '../lib/db.server';
import { collectAllEvents } from '../server/aggregate';
import { normalize, mightBeDuplicate } from '../server/lib/dedup';
import { makeSlug } from '../server/lib/id';
import type { AggregatedEvent } from '../lib/types';

const BATCH_SIZE = 50;

function eventToRow(ev: AggregatedEvent, isLongRunning: boolean) {
  return {
    eventId: ev.id,
    slug: makeSlug(ev.title, ev.id),
    title: ev.title,
    description: ev.description ?? '',
    imageUrl: ev.imageUrl ?? '',
    time: ev.time ?? '',
    venue: ev.venue ?? '',
    durationMinutes: ev.durationMinutes ?? 0,
    start: ev.start,
    end: ev.end ?? '',
    url: ev.url,
    source: ev.source,
    sourceLabel: ev.sourceLabel,
    category: ev.category,
    targetAudience: ev.targetAudience ?? 'dospeli',
    csfdRating: ev.csfdRating ?? 0,
    csfdUrl: ev.csfdUrl ?? '',
    iDivadloRating: ev.iDivadloRating ?? 0,
    iDivadloUrl: ev.iDivadloUrl ?? '',
    price: ev.price ?? '',
    movieFormat: ev.movieFormat ?? '',
    movieLanguage: ev.movieLanguage ?? '',
    movieAccessibility: ev.movieAccessibility ?? '',
    isLongRunning,
  };
}

async function runBatched(steps: unknown[]) {
  for (let i = 0; i < steps.length; i += BATCH_SIZE) {
    const batch = steps.slice(i, i + BATCH_SIZE);
    await adminDb.transact(batch as Parameters<typeof adminDb.transact>[0]);
  }
}

async function main() {
  console.log('[scrape] Starting full scrape pipeline…');
  const t0 = Date.now();

  const data = await collectAllEvents();

  console.log(
    `[scrape] Pipeline done in ${((Date.now() - t0) / 1000).toFixed(1)}s: ` +
    `regular=${data.events.length} longRunning=${data.longRunningEvents.length} errors=${data.errors.length}`,
  );
  for (const err of data.errors) {
    console.warn(`  [error] ${err.source}: ${err.message}`);
  }

  console.log('\n[scrape] Final events to upsert:');
  for (const ev of data.events) {
    console.log(`  [regular] ${ev.title} | ${ev.start.slice(0, 10)} | ${ev.source}${ev.csfdRating ? ` | ČSFD ${ev.csfdRating}%` : ''}${ev.iDivadloRating ? ` | i-divadlo ${ev.iDivadloRating}%` : ''}${ev.price ? ` | ${ev.price}` : ''}`);
  }
  for (const ev of data.longRunningEvents) {
    console.log(`  [long-running] ${ev.title} | ${ev.start.slice(0, 10)} | ${ev.source}`);
  }

  const failedSources = new Set(data.errors.map((e) => e.source));

  const dedupedFresh = new Map<string, ReturnType<typeof eventToRow>>();
  for (const ev of data.events) {
    dedupedFresh.set(ev.id, eventToRow(ev, false));
  }
  for (const ev of data.longRunningEvents) {
    dedupedFresh.set(ev.id, eventToRow(ev, true));
  }

  console.log(`\n[scrape] Querying existing DB events…`);
  const existing = await adminDb.query({ events: {} });
  const existingEvents = existing.events ?? [];
  console.log(`[scrape] Found ${existingEvents.length} existing events in DB`);

  const keepId = new Map<string, string>();
  const existingSource = new Map<string, string>();
  const duplicateDbIds: string[] = [];
  for (const e of existingEvents) {
    const row = e as Record<string, unknown>;
    const eid = row.eventId as string;
    if (keepId.has(eid)) {
      duplicateDbIds.push(e.id);
    } else {
      keepId.set(eid, e.id);
      existingSource.set(eid, (row.source as string) ?? '');
    }
  }

  const staleIds = [
    ...duplicateDbIds,
    ...[...keepId.entries()]
      .filter(([eid]) => {
        if (dedupedFresh.has(eid)) return false;
        const src = existingSource.get(eid) ?? '';
        return !failedSources.has(src);
      })
      .map(([, dbId]) => dbId),
  ];

  const staleIdSet = new Set(staleIds);
  type RetainedEvent = { norm: string; start: string; end: string; src: string; title: string };
  const retainedDb: RetainedEvent[] = [];
  for (const e of existingEvents) {
    const row = e as Record<string, unknown>;
    const src = (row.source as string) ?? '';
    if (!failedSources.has(src)) continue;
    if (staleIdSet.has(e.id)) continue;
    retainedDb.push({
      norm: normalize(row.title as string),
      start: ((row.start as string) ?? '').slice(0, 10),
      end: ((row.end as string) ?? '').slice(0, 10),
      src,
      title: row.title as string,
    });
  }

  let crossDedupCount = 0;
  for (const [eventId, row] of dedupedFresh) {
    const freshNorm = normalize(row.title);
    const freshDate = row.start.slice(0, 10);
    const match = retainedDb.find((db) => {
      const dateOverlap = db.start === freshDate
        || (db.end && db.start <= freshDate && freshDate <= db.end);
      return dateOverlap && mightBeDuplicate(freshNorm, db.norm);
    });
    if (match) {
      const dbId = keepId.get(eventId);
      console.log(`[scrape] Cross-dedup: removing "${row.title}" [${row.source}] — matches DB "${match.title}" [${match.src}]`);
      dedupedFresh.delete(eventId);
      if (dbId) staleIds.push(dbId);
      crossDedupCount++;
    }
  }
  if (crossDedupCount > 0) {
    console.log(`[scrape] Cross-dedup removed ${crossDedupCount} fresh events that match retained DB events`);
  }

  const deleteTxSteps = staleIds.map(
    (sid) => adminDb.tx.events[sid].delete(),
  );

  const upsertTxSteps = [...dedupedFresh.entries()].map(([eventId, row]) => {
    const existingId = keepId.get(eventId);
    const rowId = existingId ?? id();
    return adminDb.tx.events[rowId].update(row);
  });

  await runBatched([...deleteTxSteps, ...upsertTxSteps]);

  console.log(
    `[scrape] Done: upserted=${dedupedFresh.size} deleted=${staleIds.length} ` +
    `dupsRemoved=${duplicateDbIds.length} errors=${data.errors.length} ` +
    `failedSources=[${[...failedSources].join(',')}]`,
  );
}

main().catch((e) => {
  console.error('[scrape] Fatal:', e);
  process.exit(1);
});
