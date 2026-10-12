/** Single source of truth for the value lists; the DB check constraints mirror them. */
export const EVENT_CATEGORIES = [
  'koncerty',
  'divadlo',
  'predstaveni-show',
  'kino',
  'sport',
  'vystavy',
  'prednasky-besedy',
  'kurzy-workshopy',
  'ostatni',
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const TARGET_AUDIENCES = ['deti', 'mladistvi', 'dospeli', 'seniori'] as const;
export type TargetAudience = (typeof TARGET_AUDIENCES)[number];

export const DATE_RANGES = [
  'dnes',
  'zitra',
  'tento-vikend',
  'pristi-vikend',
  'tento-tyden',
  'pristi-tyden',
] as const;
export type DateRange = (typeof DATE_RANGES)[number];

export function isEventCategory(v: unknown): v is EventCategory {
  return typeof v === 'string' && (EVENT_CATEGORIES as readonly string[]).includes(v);
}

export function isTargetAudience(v: unknown): v is TargetAudience {
  return typeof v === 'string' && (TARGET_AUDIENCES as readonly string[]).includes(v);
}

export function isDateRange(v: unknown): v is DateRange {
  return typeof v === 'string' && (DATE_RANGES as readonly string[]).includes(v);
}

/** Event as produced by the scraper pipeline (`start`/`end` are ISO strings at noon UTC of the Prague day). */
export type AggregatedEvent = {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  time?: string;
  venue?: string;
  durationMinutes?: number;
  start: string;
  end?: string;
  url: string;
  source: string;
  sourceLabel: string;
  category: EventCategory;
  targetAudience?: TargetAudience;
  csfdRating?: number;
  csfdUrl?: string;
  iDivadloRating?: number;
  iDivadloUrl?: string;
  price?: string;
  movieFormat?: string;
  movieLanguage?: string;
  movieAccessibility?: string;
};

/**
 * Event as the app consumes it (mapped from the `events` table in `lib/events.ts`).
 * `start`/`end` are plain `YYYY-MM-DD` calendar days in Europe/Prague.
 */
export type EventRow = {
  id: string;
  eventId: string;
  slug: string;
  title: string;
  titleKey: string;
  description?: string;
  imageUrl?: string;
  venue?: string;
  start: string;
  end?: string;
  time?: string;
  durationMinutes?: number;
  url: string;
  source: string;
  sourceLabel: string;
  category: EventCategory;
  targetAudience: TargetAudience;
  price?: string;
  csfdRating?: number;
  csfdUrl?: string;
  iDivadloRating?: number;
  iDivadloUrl?: string;
  movieFormat?: string;
  movieLanguage?: string;
  movieAccessibility?: string;
  isLongRunning: boolean;
  updatedAt: string;
};

export type SourceError = {
  source: string;
  message: string;
};

export type EventsResponse = {
  events: AggregatedEvent[];
  longRunningEvents: AggregatedEvent[];
  errors: SourceError[];
  /** Ids of every source that was attempted (including failed ones). */
  attemptedSources: string[];
};
