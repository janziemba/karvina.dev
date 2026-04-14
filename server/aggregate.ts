import type { AggregatedEvent, EventsResponse, SourceError } from './types';
import { enrichCsfdRatings } from './lib/csfd';
import { enrichIDivadloRatings } from './lib/idivadlo';
import { partitionLongRunning } from './lib/longRunning';
import { classifyEvents } from './lib/targetAudience';
import { filterUpcomingEvents } from './lib/upcoming';
import { fetchMedkEvents } from './sources/medk';
import { fetchKinoKarvinaEvents } from './sources/kinokarvina';
import { fetchDokoranEvents } from './sources/dokoran-karvina';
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
  { id: 'lodicky-dokoran', run: fetchDokoranEvents },
  { id: 'lodickydokoran-web', run: fetchLodickyDokoranWebEvents },
  { id: 'rkka', run: fetchRkkaEvents, timeoutMs: 18000 },
  { id: 'livesport', run: fetchLivesportKarvinaEvents },
  { id: 'goout-karvina', run: fetchGooutKarvinaEvents },
  { id: 'hardcafe', run: fetchHardCafeEvents },
  { id: 'facebook', run: fetchFacebookEvents, timeoutMs: 120000 },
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
        resolve({ id: job.id, err: e instanceof Error ? e.message : String(e) });
      });
  });
}

export async function collectAllEvents(): Promise<EventsResponse> {
  const results = await Promise.all(SOURCES.map((s) => runSource(s, PER_SOURCE_MS)));
  const events: AggregatedEvent[] = [];
  const errors: SourceError[] = [];
  for (const r of results) {
    if (r.err) {
      errors.push({ source: r.id, message: r.err });
    } else if (r.events) {
      events.push(...r.events);
    }
  }
  const upcoming = filterUpcomingEvents(events);
  const deduped = deduplicateCrossSources(upcoming);
  const classified = await classifyEvents(deduped);
  const withCsfd = await enrichCsfdRatings(classified);
  const withRatings = await enrichIDivadloRatings(withCsfd);
  const { regular, longRunning } = partitionLongRunning(withRatings);
  regular.sort((a, b) => a.start.localeCompare(b.start));
  longRunning.sort((a, b) => a.start.localeCompare(b.start));
  return { events: regular, longRunningEvents: longRunning, errors };
}
