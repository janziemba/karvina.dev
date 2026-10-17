import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addDays,
  addMonths,
  dayLabel,
  eventsByDay,
  isMonthKey,
  isYmd,
  lastDayOfMonth,
  lastEventMonth,
  monthTitle,
  monthWeeks,
  overlapsDays,
} from '../lib/calendar';
import type { EventRow } from '../lib/types';

function row(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 'id',
    eventId: 'eid',
    slug: 'slug',
    title: 'Akce',
    titleKey: 'akce',
    start: '2026-10-17',
    url: 'https://example.com',
    source: 'medk',
    sourceLabel: 'MěDK',
    category: 'ostatni',
    targetAudience: 'dospeli',
    isLongRunning: false,
    updatedAt: '2026-10-17T05:00:00Z',
    ...overrides,
  };
}

describe('calendar days and months', () => {
  it('validates days and months strictly', () => {
    assert.equal(isYmd('2026-10-17'), true);
    assert.equal(isYmd('2026-02-30'), false);
    assert.equal(isYmd('2026-10'), false);
    assert.equal(isYmd(undefined), false);
    assert.equal(isMonthKey('2026-10'), true);
    assert.equal(isMonthKey('2026-13'), false);
    assert.equal(isMonthKey('2026-10-17'), false);
  });

  it('adds days across month and year ends', () => {
    assert.equal(addDays('2026-10-31', 1), '2026-11-01');
    assert.equal(addDays('2026-01-01', -1), '2025-12-31');
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  });

  it('adds months across year ends', () => {
    assert.equal(addMonths('2026-12', 1), '2027-01');
    assert.equal(addMonths('2026-01', -1), '2025-12');
    assert.equal(addMonths('2026-10', 0), '2026-10');
    assert.equal(lastDayOfMonth('2026-02'), '2026-02-28');
    assert.equal(lastDayOfMonth('2028-02'), '2028-02-29');
  });

  it('lays a month out in Monday-to-Sunday weeks', () => {
    // October 2026 starts on a Thursday and ends on a Saturday.
    const weeks = monthWeeks('2026-10');
    assert.equal(weeks.length, 5);
    assert.ok(weeks.every((w) => w.length === 7));
    assert.equal(weeks[0][0], '2026-09-28');
    assert.equal(weeks[0][3], '2026-10-01');
    assert.equal(weeks[4][6], '2026-11-01');
  });

  it('uses as many weeks as the month needs', () => {
    // 1 Feb 2027 is a Monday and the month has 28 days; 1 Aug 2026 is a Saturday in a 31-day month.
    assert.equal(monthWeeks('2027-02').length, 4);
    assert.equal(monthWeeks('2027-02')[0][0], '2027-02-01');
    assert.equal(monthWeeks('2026-08').length, 6);
    assert.equal(monthWeeks('2026-02').length, 5);
  });

  it('writes Czech labels', () => {
    assert.equal(monthTitle('2026-10'), 'Říjen 2026');
    assert.equal(dayLabel('2026-10-16'), 'pátek 16. října');
  });
});

describe('eventsByDay', () => {
  it('puts a multi-day event on every day it covers, only inside the range', () => {
    const e = row({ start: '2026-10-16', end: '2026-10-19' });
    const days = eventsByDay([e], '2026-10-17', '2026-10-18');
    assert.deepEqual([...days.keys()], ['2026-10-17', '2026-10-18']);
  });

  it('orders a day by time, with untimed events last', () => {
    const late = row({ id: 'a', title: 'B', time: '20:00' });
    const early = row({ id: 'b', title: 'C', time: '09:30' });
    const untimed = row({ id: 'c', title: 'A' });
    const midnight = row({ id: 'd', title: 'D', time: '00:00' });
    const list = eventsByDay([late, untimed, midnight, early], '2026-10-01', '2026-10-31').get('2026-10-17');
    assert.deepEqual(list?.map((e) => e.id), ['b', 'a', 'c', 'd']);
  });

  it('ignores events outside the range', () => {
    const days = eventsByDay([row({ start: '2026-12-01' })], '2026-10-01', '2026-10-31');
    assert.equal(days.size, 0);
  });
});

describe('range helpers', () => {
  it('finds the last month any event happens in', () => {
    const events = [row({ start: '2026-11-03' }), row({ start: '2026-10-30', end: '2026-12-02' })];
    assert.equal(lastEventMonth(events, '2026-10'), '2026-12');
    assert.equal(lastEventMonth([], '2026-10'), '2026-10');
  });

  it('tells whether an event overlaps a range', () => {
    const e = row({ start: '2026-09-20', end: '2026-10-05' });
    assert.equal(overlapsDays(e, '2026-10-01', '2026-10-31'), true);
    assert.equal(overlapsDays(e, '2026-10-06', '2026-10-31'), false);
  });
});
