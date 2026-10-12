import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Tables } from './database.types';
import { todayPragueYmd } from './formatting';
import { getSupabase } from './supabase';
import { isEventCategory, isTargetAudience, type EventRow } from './types';

type DbEvent = Tables<'events'>;

/** PostgREST returns at most this many rows per request; the upcoming list is far smaller. */
const MAX_ROWS = 1000;
const MAX_RELATED = 12;

function orUndefined<T>(v: T | null | undefined): T | undefined {
  return v === null || v === undefined || v === '' ? undefined : v;
}

/** A visitor should read "check your connection", not "TypeError: Failed to fetch". */
export function toError(e: { message: string }): Error {
  if (/failed to fetch|network|load failed|fetch failed/i.test(e.message)) {
    return new Error('Nepodařilo se spojit se serverem. Zkontrolujte připojení k internetu a zkuste to znovu.');
  }
  return new Error(e.message);
}

export function rowToEvent(r: DbEvent): EventRow {
  return {
    id: r.id,
    eventId: r.event_id,
    slug: r.slug,
    title: r.title,
    titleKey: r.title_key,
    description: orUndefined(r.description),
    imageUrl: orUndefined(r.image_url),
    venue: orUndefined(r.venue),
    start: r.start_date,
    end: orUndefined(r.end_date),
    time: orUndefined(r.start_time),
    durationMinutes: orUndefined(r.duration_minutes),
    url: r.url,
    source: r.source,
    sourceLabel: r.source_label,
    category: isEventCategory(r.category) ? r.category : 'ostatni',
    targetAudience: isTargetAudience(r.target_audience) ? r.target_audience : 'dospeli',
    price: orUndefined(r.price),
    csfdRating: orUndefined(r.csfd_rating),
    csfdUrl: orUndefined(r.csfd_url),
    iDivadloRating: orUndefined(r.idivadlo_rating),
    iDivadloUrl: orUndefined(r.idivadlo_url),
    movieFormat: orUndefined(r.movie_format),
    movieLanguage: orUndefined(r.movie_language),
    movieAccessibility: orUndefined(r.movie_accessibility),
    isLongRunning: r.is_long_running,
    updatedAt: r.updated_at,
  };
}

/** Events that have not finished yet (a multi-day event stays until its last day). */
export async function fetchUpcomingEvents(): Promise<EventRow[]> {
  const { data, error } = await getSupabase()
    .from('events')
    .select('*')
    .gte('last_date', todayPragueYmd())
    .order('start_date', { ascending: true })
    .range(0, MAX_ROWS - 1);
  if (error) throw toError(error);
  return data.map(rowToEvent);
}

/**
 * Resolves an event from the URL slug (`<title>-<first characters of the event id>`).
 * The scraper may re-word a title between runs, which changes the title part of the slug;
 * the id suffix stays stable, so an outdated link still finds its event.
 */
export async function fetchEventBySlug(slug: string): Promise<EventRow | null> {
  const db = getSupabase();

  const exact = await db.from('events').select('*').eq('slug', slug).maybeSingle();
  if (exact.error) throw toError(exact.error);
  if (exact.data) return rowToEvent(exact.data);

  const suffix = /-([0-9a-f]{6,})$/.exec(slug)?.[1];
  if (!suffix) return null;
  const byId = await db.from('events').select('*').like('event_id', `${suffix}%`).limit(1).maybeSingle();
  if (byId.error) throw toError(byId.error);
  return byId.data ? rowToEvent(byId.data) : null;
}

/** Other upcoming dates of the same event (same normalised title). */
export function pickRelated(all: EventRow[], event: EventRow, today = todayPragueYmd()): EventRow[] {
  return all
    .filter((e) => e.id !== event.id && e.titleKey === event.titleKey && e.start >= today)
    .sort((a, b) => a.start.localeCompare(b.start) || (a.time ?? '').localeCompare(b.time ?? ''))
    .slice(0, MAX_RELATED);
}

export async function fetchRelatedEvents(event: EventRow): Promise<EventRow[]> {
  const { data, error } = await getSupabase()
    .from('events')
    .select('*')
    .eq('title_key', event.titleKey)
    .neq('id', event.id)
    .gte('start_date', todayPragueYmd())
    .order('start_date', { ascending: true })
    .limit(MAX_RELATED);
  if (error) throw toError(error);
  return data.map(rowToEvent);
}

const UPCOMING_KEY = ['events', 'upcoming'] as const;

export function useUpcomingEvents() {
  return useQuery({ queryKey: UPCOMING_KEY, queryFn: fetchUpcomingEvents });
}

/** Opens instantly when the event is already in the cached list, otherwise fetches just that row. */
export function useEvent(slug: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['events', 'slug', slug],
    queryFn: () => fetchEventBySlug(slug as string),
    enabled: Boolean(slug),
    initialData: () => qc.getQueryData<EventRow[]>(UPCOMING_KEY)?.find((e) => e.slug === slug),
  });
}

export function useRelatedEvents(event: EventRow | null | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['events', 'related', event?.id],
    queryFn: () => fetchRelatedEvents(event as EventRow),
    enabled: Boolean(event),
    initialData: () => {
      const all = qc.getQueryData<EventRow[]>(UPCOMING_KEY);
      return all && event ? pickRelated(all, event) : undefined;
    },
  });
}
