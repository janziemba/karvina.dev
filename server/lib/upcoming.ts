import type { AggregatedEvent } from '../types';
import { ymdPragueFromIso } from './pragueYmd';

const MS_PER_DAY = 86400000;
const SERIES_START_GRACE_DAYS = 550;
const SOURCES_WITH_SERIES_START = new Set(['medk']);

function todayYmdPrague(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function isUpcomingOrOngoingEvent(e: AggregatedEvent, nowMs: number): boolean {
  const today = todayYmdPrague();
  const endYmd = ymdPragueFromIso(e.end ?? e.start);
  const startYmd = ymdPragueFromIso(e.start);
  if (!endYmd || !startYmd) {
    return false;
  }
  if (endYmd >= today) {
    return true;
  }
  if (startYmd >= today) {
    return true;
  }
  if (SOURCES_WITH_SERIES_START.has(e.source)) {
    const startMs = new Date(e.start).getTime();
    if (Number.isNaN(startMs)) {
      return false;
    }
    if (
      startMs <= nowMs &&
      nowMs - startMs <= SERIES_START_GRACE_DAYS * MS_PER_DAY
    ) {
      return true;
    }
  }
  return false;
}

export function filterUpcomingEvents(
  events: AggregatedEvent[],
  nowMs: number = Date.now(),
): AggregatedEvent[] {
  return events.filter((e) => isUpcomingOrOngoingEvent(e, nowMs));
}
