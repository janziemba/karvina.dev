/**
 * Pure helpers for writing scraped events to the database: row mapping and the plan of what to
 * upsert and what to delete. No I/O here, so the safety rules can be unit-tested.
 */
import type { TablesInsert } from '../../lib/database.types';
import { normalizeTitle } from '../../lib/titleMatch';
import type { AggregatedEvent } from '../types';
import { SLUG_ID_LENGTH, makeSlug } from './id';
import { ymdPragueFromIso } from './pragueYmd';

export type EventInsert = TablesInsert<'events'>;

/** The columns of already stored rows that the sync needs. */
export type ExistingEvent = {
  event_id: string;
  source: string;
  title: string;
  start_date: string;
  end_date: string | null;
};

const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function cleanText(s: string | undefined): string | null {
  const t = s?.trim();
  return t ? t : null;
}

/** Only http(s) links are stored: scraped URLs are rendered as links, so `javascript:` & co. must never get in. */
function httpUrl(s: string | undefined): string | null {
  const t = s?.trim();
  if (!t) return null;
  try {
    const { protocol } = new URL(t);
    return protocol === 'http:' || protocol === 'https:' ? t : null;
  } catch {
    return null;
  }
}

function rating(n: number | undefined): number | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 100 ? Math.round(n) : null;
}

/** Maps a pipeline event to a database row, dropping values the table constraints would reject. */
export function eventToRow(
  ev: AggregatedEvent,
  isLongRunning: boolean,
  nowIso: string = new Date().toISOString(),
): EventInsert {
  const startDate = ymdPragueFromIso(ev.start);
  const endCandidate = ev.end ? ymdPragueFromIso(ev.end) : '';
  const time = ev.time ? ev.time.padStart(5, '0') : '';

  return {
    event_id: ev.id,
    slug: makeSlug(ev.title, ev.id),
    title: ev.title,
    title_key: normalizeTitle(ev.title) || ev.title.toLowerCase(),
    description: cleanText(ev.description),
    image_url: httpUrl(ev.imageUrl),
    venue: cleanText(ev.venue),
    start_date: startDate,
    end_date: endCandidate && endCandidate > startDate ? endCandidate : null,
    start_time: TIME_RE.test(time) ? time : null,
    duration_minutes: ev.durationMinutes && ev.durationMinutes > 0 ? Math.round(ev.durationMinutes) : null,
    url: httpUrl(ev.url) ?? '',
    source: ev.source,
    source_label: ev.sourceLabel,
    category: ev.category,
    target_audience: ev.targetAudience ?? 'dospeli',
    price: cleanText(ev.price),
    csfd_rating: rating(ev.csfdRating),
    csfd_url: httpUrl(ev.csfdUrl),
    idivadlo_rating: rating(ev.iDivadloRating),
    idivadlo_url: httpUrl(ev.iDivadloUrl),
    movie_format: cleanText(ev.movieFormat),
    movie_language: cleanText(ev.movieLanguage),
    movie_accessibility: cleanText(ev.movieAccessibility),
    is_long_running: isLongRunning,
    updated_at: nowIso,
  };
}

/** Makes sure no two rows share a slug (the column is unique); extremely unlikely, but cheap to guarantee. */
export function ensureUniqueSlugs(rows: EventInsert[]): void {
  const seen = new Map<string, string>();
  for (const row of rows) {
    let slug = row.slug;
    for (let len = SLUG_ID_LENGTH + 4; seen.has(slug) && seen.get(slug) !== row.event_id && len <= 20; len += 4) {
      slug = makeSlug(row.title, row.event_id, len);
    }
    row.slug = slug;
    seen.set(slug, row.event_id);
  }
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Turns the pipeline result into database rows: one row per event id (a long-running merge wins
 * over a regular entry with the same id), unique slugs, and no rows the table would reject.
 */
export function buildRows(
  regular: AggregatedEvent[],
  longRunning: AggregatedEvent[],
  nowIso: string = new Date().toISOString(),
): { rows: EventInsert[]; skipped: string[] } {
  const byId = new Map<string, EventInsert>();
  const skipped: string[] = [];
  const add = (ev: AggregatedEvent, isLongRunning: boolean) => {
    const row = eventToRow(ev, isLongRunning, nowIso);
    if (!YMD_RE.test(row.start_date) || !row.title.trim() || !row.url) {
      skipped.push(`${ev.source}: "${ev.title}" (start "${ev.start}", url "${ev.url}")`);
      return;
    }
    byId.set(row.event_id, row);
  };
  for (const ev of regular) add(ev, false);
  for (const ev of longRunning) add(ev, true);

  const rows = [...byId.values()];
  ensureUniqueSlugs(rows);
  return { rows, skipped };
}

// ── Planning ────────────────────────────────────────────────────────────────

/** A source that returns fewer than this share of the upcoming events we already store looks broken. */
const SUSPICIOUS_SHARE = 0.3;
const SUSPICIOUS_MIN_STORED = 10;

export type SyncPlan = {
  upserts: EventInsert[];
  deleteEventIds: string[];
  /** Sources whose stored events were kept because their result could not be trusted, with the reason. */
  protectedSources: { source: string; reason: string }[];
  /** Fresh events dropped because a kept event of another source already covers them. */
  crossDeduped: { title: string; source: string; matchTitle: string; matchSource: string }[];
};

const lastDate = (e: { start_date: string; end_date: string | null }) => e.end_date ?? e.start_date;

/**
 * Deliberately strict: this decides that a fresh event is already covered by a stored one and may
 * be dropped, and losing a real event is worse than briefly listing a duplicate.
 */
function clearlySameTitle(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 8 && long.includes(short);
}

export function planSync(input: {
  fresh: EventInsert[];
  existing: ExistingEvent[];
  /** Sources that threw or timed out in this run. */
  failedSources: ReadonlySet<string>;
  /** Sources that were run at all (a partial run must not touch the others). */
  attemptedSources: readonly string[];
  /** Today in Europe/Prague, `YYYY-MM-DD`. */
  today: string;
}): SyncPlan {
  const { existing, failedSources, attemptedSources, today } = input;
  // Events that are already over are neither worth storing nor worth keeping.
  const fresh = input.fresh.filter((r) => (r.end_date ?? r.start_date) >= today);
  const attempted = new Set(attemptedSources);
  const freshIds = new Set(fresh.map((r) => r.event_id));
  const existingIds = new Set(existing.map((e) => e.event_id));

  const freshCount = new Map<string, number>();
  for (const r of fresh) freshCount.set(r.source, (freshCount.get(r.source) ?? 0) + 1);

  const upcomingStored = existing.filter((e) => lastDate(e) >= today);
  const storedCount = new Map<string, number>();
  for (const e of upcomingStored) storedCount.set(e.source, (storedCount.get(e.source) ?? 0) + 1);

  // Decide per source whether its absence from `fresh` can be taken as "the event is gone".
  const protectedSources = new Map<string, string>();
  for (const source of new Set([...storedCount.keys(), ...attempted])) {
    if (!attempted.has(source)) {
      protectedSources.set(source, 'not part of this run');
      continue;
    }
    if (failedSources.has(source)) {
      protectedSources.set(source, 'source failed');
      continue;
    }
    const fresher = freshCount.get(source) ?? 0;
    const stored = storedCount.get(source) ?? 0;
    if (fresher === 0 && stored > 0) {
      protectedSources.set(source, `returned no events although ${stored} are stored`);
    } else if (stored >= SUSPICIOUS_MIN_STORED && fresher < stored * SUSPICIOUS_SHARE) {
      protectedSources.set(source, `returned only ${fresher} events, ${stored} are stored`);
    }
  }

  const deleteEventIds = new Set<string>();
  for (const e of existing) {
    if (lastDate(e) < today) {
      deleteEventIds.add(e.event_id); // already over, whatever the source
    } else if (!freshIds.has(e.event_id) && !protectedSources.has(e.source)) {
      deleteEventIds.add(e.event_id); // vanished from a source we trust
    }
  }

  // Rows we keep on behalf of untrusted sources must not be duplicated by fresh events of other sources.
  const retained = upcomingStored
    .filter((e) => protectedSources.has(e.source) && !deleteEventIds.has(e.event_id))
    .map((e) => ({ ...e, norm: normalizeTitle(e.title) }));

  const crossDeduped: SyncPlan['crossDeduped'] = [];
  const upserts: EventInsert[] = [];
  for (const row of fresh) {
    const freshNorm = normalizeTitle(row.title);
    const freshEnd = row.end_date ?? row.start_date;
    const match = retained.find((r) => {
      if (r.source === row.source || r.event_id === row.event_id) return false;
      const overlaps = r.start_date <= freshEnd && row.start_date <= lastDate(r);
      return overlaps && clearlySameTitle(freshNorm, r.norm);
    });
    if (match) {
      crossDeduped.push({ title: row.title, source: row.source, matchTitle: match.title, matchSource: match.source });
      if (existingIds.has(row.event_id)) deleteEventIds.add(row.event_id); // drop a stored copy of it
      continue;
    }
    upserts.push(row);
  }

  return {
    upserts,
    deleteEventIds: [...deleteEventIds],
    protectedSources: [...protectedSources].map(([source, reason]) => ({ source, reason })),
    crossDeduped,
  };
}
