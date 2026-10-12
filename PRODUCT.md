# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Karviná locals planning their free time: someone deciding what to do this evening, this weekend, or with the family, who wants a fast scan of what is on and then a way to act on it (details, date, venue, add to calendar). Mostly on a phone, but the product is a website first. Families with children and seniors are served through the audience filter, not as separate personas.

## Product Purpose

Kam v Karviné is an aggregator of cultural and sports events in Karviná. It collects events from many local sources into one deduplicated, day-by-day list so a resident does not have to check each venue, club, and Facebook page separately. Success: a local finds something worth going to in under a minute and trusts that the list is complete and current.

## Positioning

Two claims together that a single venue site, GoOut, or Facebook cannot truthfully make:

1. Completeness across Karviná: one list merging MěDK, Kina Karviná, the library (RKKA), LiveSport (MFK Karviná, HCB Karviná, JKH GKS Jastrzębie), GoOut, Hard Cafe, and a set of local Facebook pages.
2. Noise-free and cleaned up: de-duplicated events, tidied titles and descriptions, AI-assigned category and target audience (children, youth, adults, seniors), and ratings (ČSFD, i-divadlo) where they exist. Local-only, no ads, no feed algorithm.

## Operating Context

- Data is refreshed by a scheduled scrape (GitHub Actions, daily around noon), so the list is current to the last run, not live. The UI shows when it was last updated.
- Sources go stale or break independently; the scraper deliberately keeps stored events when a source fails or returns suspiciously little.
- Facebook image links are signed and expire after a few days, so some events legitimately have no image.
- Dates and times are Europe/Prague.

## Capabilities and Constraints

- Platforms: Expo Router app for web, iOS and Android from one codebase; web is deployed with EAS, styled with Tailwind via Uniwind. Web is the primary design target; mobile web is still web.
- Czech-language UI and content. Terminology: akce (event), kategorie, cílová skupina (target audience), dlouhodobé akce (long-running events such as exhibitions).
- Categories: koncerty, divadlo, představení a show, kino, sport, výstavy, přednášky a besedy, kurzy a workshopy, ostatní.
- Audiences: pro děti, pro mládež, pro dospělé, pro seniory.
- Filters: text search, category, audience, date range; state lives in the URL (`hledat`, `kategorie`, `cilovka`, `datum`) so views are linkable.
- Events are grouped by day; long-running events have their own section; each event has a detail page (`/udalost/[slug]`) and can be exported to a calendar (.ics).
- Data: Supabase Postgres, table `events`, public read-only via RLS; only the scraper writes.
- Open: product name spelling differs between the README ("Kam v Karvině") and the app config ("Kam v Karviné"); the app config form is currently the one users see.

## Brand Commitments

Name "Kam v Karviné" (as in the app config). Czech-only voice. No other binding brand assets, colors, or logo have been confirmed; `assets/` is empty.

## Evidence on Hand

Real event data in the live Supabase table, with source labels, images (where available), and ČSFD/i-divadlo ratings. No testimonials, usage analytics, press, or user research exist; future work must not fabricate any.

## Product Principles

1. Trust through completeness and freshness: never hide that data can be stale; show when it was last updated.
2. Scan first, details second: the list must be readable at a glance, one day at a time.
3. Local and noise-free: Karviná only, no ads, no algorithmic feed; cleanup beats volume.
4. Everything is linkable: filters and events live in URLs so a view can be shared.
5. Respect the source: always lead the user to the original venue or ticket link for the real transaction.

## Accessibility & Inclusion

Audience includes seniors and families, so legibility, large touch targets, and plain Czech copy matter. No formal standard has been specified; WCAG 2.1 AA is the working assumption unless the user states otherwise.
