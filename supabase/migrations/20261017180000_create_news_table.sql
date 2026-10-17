-- Local news for Karviná taken from public RSS feeds by the scraper (scripts/scrape-news-to-db.ts).
-- Only the headline, a short perex and a link are stored; the article itself stays on the publisher's site.
-- The app reads this table with the publishable key; only the scraper writes (secret key).

create table public.news (
  id            uuid primary key default gen_random_uuid(),
  -- The feed item's <guid> (a canonical article URL); the upsert key.
  guid          text not null unique,
  title         text not null,
  -- Perex from the feed, plain text.
  summary       text,
  image_url     text,
  url           text not null,
  published_at  timestamptz not null,
  source        text not null,
  source_label  text not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint news_url_scheme_check check (url ~* '^https?://'),
  constraint news_image_url_scheme_check check (image_url is null or image_url ~* '^https?://')
);

comment on table public.news is 'Karviná news headlines aggregated from RSS feeds. Written only by the scraper.';

create index news_published_at_idx on public.news (published_at desc);

alter table public.news enable row level security;

create policy "News are publicly readable"
  on public.news
  for select
  to anon, authenticated
  using (true);

revoke all on table public.news from anon, authenticated;
grant select on table public.news to anon, authenticated;
grant all on table public.news to service_role;
