import type { BriefingFile } from '../../lib/briefing';
import { todayPragueYmd } from '../../lib/formatting';

/** The briefing goes out in the morning; nothing is made before this hour, Prague time. */
export const BRIEFING_HOUR = 6;

const pragueHourFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hourCycle: 'h23', hour: '2-digit' });

export function pragueHour(now: Date): number {
  return Number(pragueHourFormat.format(now));
}

/** The calendar day `days` before `ymd`; noon UTC keeps the arithmetic clear of any time zone. */
export function daysBefore(ymd: string, days: number): string {
  return new Date(Date.parse(`${ymd}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

export type Decision = { due: true } | { due: false; reason: string };

/**
 * Whether a run should make today's briefing. GitHub's cron is in UTC, so 6:00 in Prague is 04:00 in summer and
 * 05:00 in winter; the workflow starts at both and this decides. It also makes every later run of the day a cheap
 * no-op, which doubles as the retry when the first one failed. `force` (a manual run) skips both checks.
 */
export function dueDecision(now: Date, current: BriefingFile | null, force: boolean): Decision {
  if (force) return { due: true };
  if (pragueHour(now) < BRIEFING_HOUR) return { due: false, reason: `it is before ${BRIEFING_HOUR}:00 in Prague` };
  if (current?.date === todayPragueYmd(now)) return { due: false, reason: `today's briefing (${current.audio}) already exists` };
  return { due: true };
}
