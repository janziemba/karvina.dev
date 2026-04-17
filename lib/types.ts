export type EventCategory =
  | 'koncerty'
  | 'divadlo'
  | 'predstaveni-show'
  | 'kino'
  | 'sport'
  | 'vystavy'
  | 'prednasky-besedy'
  | 'kurzy-workshopy'
  | 'ostatni';

export type TargetAudience = 'deti' | 'mladistvi' | 'dospeli' | 'seniori';

export type DateRange = 'dnes' | 'zitra' | 'tento-vikend' | 'pristi-vikend' | 'tento-tyden' | 'pristi-tyden';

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

export type SourceError = {
  source: string;
  message: string;
};

export type EventsResponse = {
  events: AggregatedEvent[];
  longRunningEvents: AggregatedEvent[];
  errors: SourceError[];
};
