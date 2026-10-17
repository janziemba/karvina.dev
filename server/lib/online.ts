import type { AggregatedEvent } from '../types';

/**
 * Facebook lists events with no physical place (live streams, webinars) with "Online" as the venue,
 * e.g. "Lundy Layne Live Wednesday Night – 7PM". They do not happen in Karviná, so the site skips them.
 */
const ONLINE_VENUE =
  /^(?:on-?line|virtuální|virtual|zoom|facebook live|youtube(?: live)?|google meet|microsoft teams)(?![\p{L}\p{N}])/iu;

export function isOnlineEvent(e: AggregatedEvent): boolean {
  return !!e.venue && ONLINE_VENUE.test(e.venue.trim());
}

export function dropOnlineEvents(events: AggregatedEvent[]): AggregatedEvent[] {
  return events.filter((e) => !isOnlineEvent(e));
}
