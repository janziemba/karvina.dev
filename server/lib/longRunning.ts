import type { AggregatedEvent } from '../types';
import { makeEventId } from './id';
import { calendarDaysInclusiveYmd, ymdPragueFromIso } from './pragueYmd';

const LONG_MERGE_MIN_SPAN_DAYS = 45;
const LONG_MERGE_MIN_DENSITY = 0.72;
const LONG_SINGLE_MIN_SPAN_DAYS = 56;
const EXHIBITION_LONG_HINT =
  /(?:stálá|expozic|výstav|vystav|celoročn|knihožrout|hornictví\s+v\s+umění|hornictvi\s+v\s+umeni)/i;

function normalizeUrlKey(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    u.search = '';
    const path = u.pathname.replace(/\/$/, '') || '/';
    return `${u.origin}${path}`;
  } catch {
    return url;
  }
}

function groupKey(e: AggregatedEvent): string {
  return `${e.source}|${normalizeUrlKey(e.url)}`;
}

function textHaystack(e: AggregatedEvent): string {
  return `${e.title} ${e.description ?? ''}`;
}

function singleEventIsExhibitionLikeLongSpan(e: AggregatedEvent): boolean {
  if (e.category === 'kino') {
    return false;
  }
  if (!e.end || e.end === e.start) {
    return false;
  }
  const a = ymdPragueFromIso(e.start);
  const b = ymdPragueFromIso(e.end);
  if (!a || !b) {
    return false;
  }
  if (calendarDaysInclusiveYmd(a, b) < LONG_SINGLE_MIN_SPAN_DAYS) {
    return false;
  }
  return EXHIBITION_LONG_HINT.test(textHaystack(e));
}

function groupEligibleForDenseMerge(group: AggregatedEvent[]): boolean {
  if (group.length < 2) {
    return false;
  }
  if (group.some((e) => e.category === 'kino')) {
    return false;
  }
  const ymds = [...new Set(group.map((e) => ymdPragueFromIso(e.start)).filter(Boolean))].sort();
  if (ymds.length < 2) {
    return false;
  }
  const span = calendarDaysInclusiveYmd(ymds[0], ymds[ymds.length - 1]);
  if (span < LONG_MERGE_MIN_SPAN_DAYS) {
    return false;
  }
  const density = group.length / span;
  return density >= LONG_MERGE_MIN_DENSITY;
}

function pickRepresentative(group: AggregatedEvent[]): AggregatedEvent {
  const sorted = [...group].sort(
    (a, b) => (b.description?.length ?? 0) - (a.description?.length ?? 0),
  );
  return sorted[0];
}

function mergeGroupToLongEvent(group: AggregatedEvent[]): AggregatedEvent {
  const rep = pickRepresentative(group);
  let minStart = group[0].start;
  for (const x of group) {
    if (x.start < minStart) {
      minStart = x.start;
    }
  }
  let maxEndIso = minStart;
  let sawSpanEnd = false;
  for (const x of group) {
    if (x.end && x.end !== x.start && x.end > maxEndIso) {
      maxEndIso = x.end;
      sawSpanEnd = true;
    }
  }
  if (!sawSpanEnd) {
    for (const x of group) {
      if (x.start > maxEndIso) {
        maxEndIso = x.start;
      }
    }
  }
  const gk = groupKey(rep);
  return {
    ...rep,
    id: makeEventId([rep.source, gk, 'long-running']),
    start: minStart,
    end: maxEndIso > minStart ? maxEndIso : undefined,
    time: undefined,
    durationMinutes: undefined,
  };
}

export function partitionLongRunning(events: AggregatedEvent[]): {
  regular: AggregatedEvent[];
  longRunning: AggregatedEvent[];
} {
  const byKey = new Map<string, AggregatedEvent[]>();
  for (const e of events) {
    const k = groupKey(e);
    const arr = byKey.get(k) ?? [];
    arr.push(e);
    byKey.set(k, arr);
  }
  const regular: AggregatedEvent[] = [];
  const longRunning: AggregatedEvent[] = [];
  const consumed = new Set<AggregatedEvent>();
  for (const group of byKey.values()) {
    if (groupEligibleForDenseMerge(group)) {
      longRunning.push(mergeGroupToLongEvent(group));
      for (const x of group) {
        consumed.add(x);
      }
    }
  }
  for (const e of events) {
    if (consumed.has(e)) {
      continue;
    }
    if (singleEventIsExhibitionLikeLongSpan(e)) {
      const gk = groupKey(e);
      longRunning.push({
        ...e,
        id: makeEventId([e.source, gk, 'long-running']),
      });
      consumed.add(e);
    }
  }
  for (const e of events) {
    if (!consumed.has(e)) {
      regular.push(e);
    }
  }
  return { regular, longRunning };
}
