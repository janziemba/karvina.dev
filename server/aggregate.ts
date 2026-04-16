import type { AggregatedEvent, EventsResponse, SourceError } from './types';
import { enrichCsfdRatings } from './lib/csfd';
import { enrichIDivadloRatings } from './lib/idivadlo';
import { partitionLongRunning } from './lib/longRunning';
import { polishTitles, polishDescriptions } from './lib/polish';
import { classifyEvents } from './lib/targetAudience';
import { filterUpcomingEvents } from './lib/upcoming';
import { fetchMedkEvents } from './sources/medk';
import { fetchKinoKarvinaEvents } from './sources/kinokarvina';
import { fetchLodickyDokoranWebEvents } from './sources/lodicky-dokoran-web';
import { fetchRkkaEvents } from './sources/rkka';
import { fetchLivesportKarvinaEvents } from './sources/livesport-karvina';
import { fetchGooutKarvinaEvents } from './sources/goout-karvina';
import { deduplicateCrossSources } from './lib/dedup';
import { fetchHardCafeEvents } from './sources/hardcafe';
import { fetchFacebookEvents } from './sources/facebook';

type SourceJob = {
  id: string;
  run: () => Promise<AggregatedEvent[]>;
  timeoutMs?: number;
};

const SOURCES: SourceJob[] = [
  { id: 'medk', run: fetchMedkEvents, timeoutMs: 18000 },
  { id: 'kino-centrum', run: fetchKinoKarvinaEvents, timeoutMs: 18000 },
  { id: 'lodickydokoran-web', run: fetchLodickyDokoranWebEvents },
  { id: 'rkka', run: fetchRkkaEvents, timeoutMs: 180_000 },
  { id: 'livesport', run: fetchLivesportKarvinaEvents },
  { id: 'goout-karvina', run: fetchGooutKarvinaEvents },
  { id: 'hardcafe', run: fetchHardCafeEvents },
  { id: 'facebook', run: fetchFacebookEvents, timeoutMs: 120_000 },
];

const PER_SOURCE_MS = 12000;

function runSource(
  job: SourceJob,
  ms: number,
): Promise<{ id: string; events?: AggregatedEvent[]; err?: string }> {
  const limit = job.timeoutMs ?? ms;
  return new Promise((resolve) => {
    const timer = setTimeout(
      () => resolve({ id: job.id, err: `timeout po ${limit} ms` }),
      limit,
    );
    job
      .run()
      .then((events) => {
        clearTimeout(timer);
        resolve({ id: job.id, events });
      })
      .catch((e: unknown) => {
        clearTimeout(timer);
        let msg = e instanceof Error ? e.message : String(e);
        if (e instanceof Error && e.cause) {
          const cause = e.cause instanceof Error ? e.cause.message : String(e.cause);
          msg += ` — cause: ${cause}`;
        }
        resolve({ id: job.id, err: msg });
      });
  });
}

export async function collectAllEvents(): Promise<EventsResponse> {
  console.log(`[aggregate] Fetching from ${SOURCES.length} sources…`);
  const t0 = Date.now();
  const results = await Promise.all(SOURCES.map((s) => runSource(s, PER_SOURCE_MS)));
  console.log(`[aggregate] All sources done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const events: AggregatedEvent[] = [];
  const errors: SourceError[] = [];
  for (const r of results) {
    if (r.err) {
      console.warn(`[aggregate]   ✗ ${r.id}: ${r.err}`);
      errors.push({ source: r.id, message: r.err });
    } else if (r.events) {
      console.log(`[aggregate]   ✓ ${r.id}: ${r.events.length} events`);
      for (const ev of r.events) {
        console.log(`[aggregate]       • ${ev.title} (${ev.start.slice(0, 10)}${ev.venue ? `, ${ev.venue}` : ''})`);
      }
      events.push(...r.events);
    }
  }
  console.log(`[aggregate] Total raw: ${events.length} events, ${errors.length} errors`);

  const upcoming = filterUpcomingEvents(events);
  console.log(`[aggregate] After upcoming filter: ${upcoming.length} events`);

  const classified = await classifyEvents(upcoming);
  console.log(`[aggregate] Classification done`);

  const cleanTitles = await polishTitles(classified);
  console.log(`[aggregate] Titles polished`);

  const deduped = await deduplicateCrossSources(cleanTitles);
  console.log(`[aggregate] After dedup: ${deduped.length} events`);

  const withCsfd = await enrichCsfdRatings(deduped);
  const withRatings = await enrichIDivadloRatings(withCsfd);

  const cleanDescs = await polishDescriptions(withRatings);
  console.log(`[aggregate] Descriptions polished`);

  const { regular, longRunning } = partitionLongRunning(cleanDescs);
  regular.sort((a, b) => a.start.localeCompare(b.start));
  longRunning.sort((a, b) => a.start.localeCompare(b.start));
  console.log(`[aggregate] Final: ${regular.length} regular + ${longRunning.length} long-running`);
  return { events: regular, longRunningEvents: longRunning, errors };
}
