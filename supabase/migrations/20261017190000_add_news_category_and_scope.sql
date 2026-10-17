-- Two more columns on public.news, both filled by the scraper.
--
-- category: topic of the article (Jev, keyword fallback). Null = not classified yet.
-- scope:    'karvina' = about the city itself, 'okoli' = about a nearby town (Havířov, Orlová…); the app shows
--           only the first by default.
alter table public.news
  add column category text,
  add column scope text not null default 'karvina',
  add constraint news_category_check check (category is null or category in (
    'politika', 'mesto', 'doprava', 'krimi', 'ekonomika',
    'skolstvi', 'zdravi', 'kultura', 'sport', 'ostatni'
  )),
  add constraint news_scope_check check (scope in ('karvina', 'okoli'));
