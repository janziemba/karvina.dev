-- Events aggregated from Karviná sources by the scraper (scripts/scrape-to-db.ts).
-- The app reads this table with the publishable key; only the scraper writes (secret key).

create table public.events (
  id                  uuid primary key default gen_random_uuid(),
  -- Stable hash derived by the scraper from the source data; used as the upsert key.
  event_id            text not null unique,
  slug                text not null unique,
  title               text not null,
  -- Normalised title (no diacritics/punctuation). Used to find other dates of the same event.
  title_key           text not null,
  description         text,
  image_url           text,
  venue               text,
  -- Calendar day in Europe/Prague. Time of day (if known) is kept separately in start_time.
  start_date          date not null,
  end_date            date,
  -- Last day the event is still relevant; lets the app hide past events with one simple filter.
  last_date           date generated always as (coalesce(end_date, start_date)) stored,
  -- Local start time, "HH:MM".
  start_time          text,
  duration_minutes    integer,
  url                 text not null,
  source              text not null,
  source_label        text not null,
  category            text not null,
  target_audience     text not null default 'dospeli',
  price               text,
  csfd_rating         smallint,
  csfd_url            text,
  idivadlo_rating     smallint,
  idivadlo_url        text,
  movie_format        text,
  movie_language      text,
  movie_accessibility text,
  is_long_running     boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint events_category_check check (category in (
    'koncerty', 'divadlo', 'predstaveni-show', 'kino', 'sport',
    'vystavy', 'prednasky-besedy', 'kurzy-workshopy', 'ostatni'
  )),
  constraint events_target_audience_check check (
    target_audience in ('deti', 'mladistvi', 'dospeli', 'seniori')
  ),
  constraint events_start_time_check check (
    start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  ),
  constraint events_duration_check check (duration_minutes is null or duration_minutes > 0),
  constraint events_csfd_rating_check check (csfd_rating is null or csfd_rating between 0 and 100),
  constraint events_idivadlo_rating_check check (idivadlo_rating is null or idivadlo_rating between 0 and 100),
  constraint events_end_after_start_check check (end_date is null or end_date >= start_date)
);

comment on table public.events is 'Upcoming events in Karviná aggregated from multiple sources. Written only by the scraper.';

create index events_last_date_idx on public.events (last_date);
create index events_title_key_idx on public.events (title_key);

-- Public read-only access: anyone with the publishable key may read, nobody but the
-- scraper (secret key / service_role, which bypasses RLS) may write.
alter table public.events enable row level security;

create policy "Events are publicly readable"
  on public.events
  for select
  to anon, authenticated
  using (true);

-- Be explicit about privileges instead of relying on platform defaults.
revoke all on table public.events from anon, authenticated;
grant select on table public.events to anon, authenticated;
grant all on table public.events to service_role;
