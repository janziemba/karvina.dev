-- Event links are rendered as <a href>/Linking.openURL in the app, so only http(s) may be stored
-- (defence in depth next to the scraper's own validation).
alter table public.events
  add constraint events_url_scheme_check check (url ~* '^https?://'),
  add constraint events_image_url_scheme_check check (image_url is null or image_url ~* '^https?://'),
  add constraint events_csfd_url_scheme_check check (csfd_url is null or csfd_url ~* '^https?://'),
  add constraint events_idivadlo_url_scheme_check check (idivadlo_url is null or idivadlo_url ~* '^https?://');
