import type { AggregatedEvent, EventsResponse, SourceError } from './types';
import { classifyEvents, refineAudience } from './lib/classify';
import { enrichCsfdRatings } from './lib/csfd';
import { deduplicateCrossSources } from './lib/dedup';
import { enrichIDivadloRatings } from './lib/idivadlo';
import { partitionLongRunning } from './lib/longRunning';
import { dropOnlineEvents } from './lib/online';
import { logUsageSummary } from './lib/openrouter';
import { polishTitles, polishDescriptions } from './lib/polish';
import { filterUpcomingEvents } from './lib/upcoming';
import { fetchMedkEvents } from './sources/medk';
import { fetchKinoKarvinaEvents } from './sources/kinokarvina';
import { fetchRkkaEvents } from './sources/rkka';
import { fetchLivesportKarvinaEvents } from './sources/livesport-karvina';
import { fetchGooutKarvinaEvents } from './sources/goout-karvina';
import { fetchHardCafeEvents } from './sources/hardcafe';
import { fetchHokejbalEvents } from './sources/hokejbal';
import { fetchFacebookEvents } from './sources/facebook';

type SourceJob = {
  id: string;
  run: () => Promise<AggregatedEvent[]>;
  timeoutMs?: number;
};

export const SOURCES: SourceJob[] = [
  { id: 'medk', run: fetchMedkEvents },
  { id: 'kino-centrum', run: fetchKinoKarvinaEvents, timeoutMs: 180_000 },
  { id: 'rkka', run: fetchRkkaEvents, timeoutMs: 180_000 },
  { id: 'livesport', run: fetchLivesportKarvinaEvents },
  { id: 'goout-karvina', run: fetchGooutKarvinaEvents },
  { id: 'hardcafe', run: fetchHardCafeEvents },
  { id: 'hokejbal', run: fetchHokejbalEvents },
  { id: 'facebook', run: fetchFacebookEvents, timeoutMs: 180_000 },
];

/**
 * Budget for a whole source (every page and detail request together). It is only a guard against a
 * hung source; 12 s was too tight on GitHub's runners, where Hard Cafe timed out in each of the
 * last three scheduled runs (Oct 12–14) and LiveSport in two of them, so their stored events went stale.
 */
const PER_SOURCE_MS = 60_000;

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

export type CollectOptions = {
  /** Restrict the run to these source ids (handy for debugging one scraper). */
  only?: string[];
};

export async function collectAllEvents(options: CollectOptions = {}): Promise<EventsResponse> {
  const jobs = options.only?.length ? SOURCES.filter((s) => options.only?.includes(s.id)) : SOURCES;
  console.log(`[aggregate] Fetching from ${jobs.length} sources…`);
  const t0 = Date.now();
  const results = await Promise.all(jobs.map((s) => runSource(s, PER_SOURCE_MS)));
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

  const inPerson = dropOnlineEvents(events);
  if (inPerson.length < events.length) {
    console.log(`[aggregate] Dropped ${events.length - inPerson.length} online events`);
  }

  const upcoming = filterUpcomingEvents(inPerson);
  console.log(`[aggregate] After upcoming filter: ${upcoming.length} events`);

  const classified = await classifyEvents(upcoming);
  console.log(`[aggregate] Classification done`);

  const cleanTitles = await polishTitles(classified);
  console.log(`[aggregate] Titles polished`);

  const deduped = await deduplicateCrossSources(cleanTitles);
  console.log(`[aggregate] After dedup: ${deduped.length} events`);

  const withCsfd = await enrichCsfdRatings(deduped);
  const withRatings = await enrichIDivadloRatings(withCsfd);

  // ČSFD and i-divadlo swap in a synopsis; for those events the audience is worth asking about again.
  const textBefore = new Map(deduped.map((e) => [e.id, e.description]));
  const grown = new Set(withRatings.filter((e) => e.description !== textBefore.get(e.id)).map((e) => e.id));
  const withAudience = await refineAudience(withRatings, grown);

  const cleanDescs = await polishDescriptions(withAudience);
  console.log(`[aggregate] Descriptions polished`);

  const { regular, longRunning } = partitionLongRunning(cleanDescs);
  regular.sort((a, b) => a.start.localeCompare(b.start));
  longRunning.sort((a, b) => a.start.localeCompare(b.start));
  console.log(`[aggregate] Final: ${regular.length} regular + ${longRunning.length} long-running`);
  logUsageSummary();
  return {
    events: regular,
    longRunningEvents: longRunning,
    errors,
    attemptedSources: jobs.map((j) => j.id),
  };
}
