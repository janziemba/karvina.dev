import { cache } from 'react';
import { fetchEventBySlug, fetchRelatedEvents } from '@lib/events';
import { formatWhenLine, stripVenueNoise } from '@lib/formatting';
import type { EventRow } from '@lib/types';

/** One lookup per request, shared by `generateMetadata` and the page itself. */
export const getEvent = cache((slug: string) => fetchEventBySlug(slug));

/** The other dates of the same event. The page works without them, as in the Expo app, so a failure is swallowed. */
export async function getRelatedEvents(event: EventRow): Promise<EventRow[]> {
  try {
    return await fetchRelatedEvents(event);
  } catch {
    return [];
  }
}

/** `params` values arrive percent-encoded when the URL has non-ASCII characters. */
export function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

function truncate(s: string, n: number): string {
  const clean = s.replace(/\s+/g, ' ').trim();
  return clean.length <= n ? clean : clean.slice(0, n - 1).trimEnd() + '…';
}

export function externalDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** The venue, the "when" line and the page title/description, worked out once for the metadata and the page. */
export function summarize(event: EventRow) {
  const venue = event.venue ? stripVenueNoise(event.venue) : '';
  const when = formatWhenLine(event.start, event.time, event.end, event.isLongRunning, true);
  const metaDescription = truncate(
    event.description
      ? event.description
      : `${event.title}${venue ? ` – ${venue}` : ''}${when ? `, ${when}` : ''}. Zdroj: ${event.sourceLabel}.`,
    160,
  );
  return { venue, when, metaDescription, pageTitle: `${event.title} – Kam v Karviné` };
}
