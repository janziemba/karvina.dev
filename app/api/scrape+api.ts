import { id } from '@instantdb/admin';
import adminDb from '../../lib/db.server';
import { collectAllEvents } from '../../server/aggregate';
import { makeSlug } from '../../server/lib/id';
import type { AggregatedEvent } from '../../lib/types';

const CRON_SECRET = process.env.CRON_SECRET ?? '';
const BATCH_SIZE = 50;

function authOk(request: Request): boolean {
  if (!CRON_SECRET) return true;
  const h = request.headers.get('authorization') ?? '';
  return h === `Bearer ${CRON_SECRET}`;
}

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
    isLongRunning,
  };
}

async function runBatched(steps: unknown[]) {
  for (let i = 0; i < steps.length; i += BATCH_SIZE) {
    const batch = steps.slice(i, i + BATCH_SIZE);
    await adminDb.transact(batch as Parameters<typeof adminDb.transact>[0]);
  }
}

async function doScrape() {
  const data = await collectAllEvents();

  const failedSources = new Set(data.errors.map((e) => e.source));

  const dedupedFresh = new Map<string, ReturnType<typeof eventToRow>>();
  for (const ev of data.events) {
    dedupedFresh.set(ev.id, eventToRow(ev, false));
  }
  for (const ev of data.longRunningEvents) {
    dedupedFresh.set(ev.id, eventToRow(ev, true));
  }

  const existing = await adminDb.query({ events: {} });
  const existingEvents = existing.events ?? [];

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
    `[scrape] done: upserted=${dedupedFresh.size} deleted=${staleIds.length} dupsRemoved=${duplicateDbIds.length} errors=${data.errors.length} failedSources=[${[...failedSources].join(',')}]`,
  );
}

export async function POST(request: Request) {
  if (!authOk(request)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode('.\n'));
      }, 10_000);
      try {
        await doScrape();
        clearInterval(heartbeat);
        controller.enqueue(encoder.encode(JSON.stringify({ ok: true, status: 'scrape done' }) + '\n'));
      } catch (e) {
        clearInterval(heartbeat);
        console.error('[scrape] failed:', e);
        controller.enqueue(encoder.encode(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }) + '\n'));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export async function GET() {
  return Response.json({
    status: 'ok',
    info: 'POST to this endpoint to trigger a scrape',
    env: {
      INSTANT_APP_ID: !!process.env.INSTANT_APP_ID,
      INSTANT_APP_ADMIN_TOKEN: !!process.env.INSTANT_APP_ADMIN_TOKEN,
      CRON_SECRET: !!process.env.CRON_SECRET,
      GOOGLE_GENERATIVE_AI_API_KEY: !!process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    },
  });
}
