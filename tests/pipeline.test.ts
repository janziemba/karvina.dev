import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildIcsEvent, icsFilename } from '../lib/ics';
import { partitionLongRunning } from '../server/lib/longRunning';
import { filterUpcomingEvents, isUpcomingOrOngoingEvent } from '../server/lib/upcoming';
import { dropOnlineEvents } from '../server/lib/online';
import { makeEvent } from './helpers';

const HOUR = 3_600_000;
const iso = (offsetHours: number) => new Date(Date.now() + offsetHours * HOUR).toISOString();

describe('upcoming filter', () => {
  const now = Date.now();

  it('keeps events today and later, drops past ones', () => {
    assert.ok(isUpcomingOrOngoingEvent(makeEvent({ source: 'rkka', start: iso(0) }), now));
    assert.ok(isUpcomingOrOngoingEvent(makeEvent({ source: 'rkka', start: iso(72) }), now));
    assert.ok(!isUpcomingOrOngoingEvent(makeEvent({ source: 'rkka', start: iso(-72) }), now));
  });

  it('keeps multi-day events that are still running', () => {
    assert.ok(isUpcomingOrOngoingEvent(makeEvent({ source: 'rkka', start: iso(-72 * 24), end: iso(72) }), now));
    assert.ok(!isUpcomingOrOngoingEvent(makeEvent({ source: 'rkka', start: iso(-72 * 24), end: iso(-72) }), now));
  });

  it('gives only MěDK series a grace period for an old start date', () => {
    const old = iso(-100 * 24);
    assert.ok(isUpcomingOrOngoingEvent(makeEvent({ source: 'medk', start: old }), now));
    assert.ok(!isUpcomingOrOngoingEvent(makeEvent({ source: 'rkka', start: old }), now));
  });

  it('filterUpcomingEvents applies it to a list', () => {
    const list = [
      makeEvent({ id: 'a'.repeat(20), source: 'rkka', start: iso(48) }),
      makeEvent({ id: 'b'.repeat(20), source: 'rkka', start: iso(-48) }),
    ];
    assert.deepEqual(filterUpcomingEvents(list, now).map((e) => e.id), ['a'.repeat(20)]);
  });
});

describe('partitionLongRunning', () => {
  const day = (n: number) => `2099-01-${String(n).padStart(2, '0')}T12:00:00.000Z`;

  it('moves a single event spanning five or more days to long-running', () => {
    const e = makeEvent({ start: day(1), end: day(10) });
    const { regular, longRunning } = partitionLongRunning([e]);
    assert.equal(regular.length, 0);
    assert.equal(longRunning.length, 1);
  });

  it('keeps short spans regular', () => {
    const { regular, longRunning } = partitionLongRunning([makeEvent({ start: day(1), end: day(3) })]);
    assert.equal(regular.length, 1);
    assert.equal(longRunning.length, 0);
  });

  it('merges a dense run of dated entries of one page into one long-running event', () => {
    // 40 entries over 50 days (density 0.8) on the same URL
    const days = Array.from({ length: 40 }, (_, i) =>
      makeEvent({ id: String(i).padStart(20, '0'), start: new Date(Date.UTC(2099, 0, 1 + i + Math.floor(i / 4), 12)).toISOString() }),
    );
    const { regular, longRunning } = partitionLongRunning(days);
    assert.equal(longRunning.length, 1);
    assert.equal(regular.length, 0);
    assert.ok(longRunning[0].end && longRunning[0].end > longRunning[0].start);
  });

  it('never merges cinema screenings', () => {
    const screenings = Array.from({ length: 60 }, (_, i) =>
      makeEvent({ id: String(i).padStart(20, '0'), category: 'kino', start: new Date(Date.UTC(2099, 0, 1 + i, 12)).toISOString() }),
    );
    assert.equal(partitionLongRunning(screenings).longRunning.length, 0);
  });
});

describe('calendar export (.ics)', () => {
  it('writes a timed event in the Prague time zone with escaped text and a raw URL', () => {
    const ics = buildIcsEvent({
      uid: 'abc123',
      title: 'Koncert, Karviná; "živě"',
      description: 'Řádek 1\nŘádek 2',
      location: 'Kino Centrum',
      url: 'https://example.com/a,b;c',
      startIso: '2026-10-20',
      time: '19:30',
      durationMinutes: 90,
    });
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
    assert.match(ics, /DTSTART;TZID=Europe\/Prague:20261020T193000/);
    assert.match(ics, /DTEND;TZID=Europe\/Prague:20261020T210000/);
    assert.match(ics, /SUMMARY:Koncert\\, Karviná\\; "živě"/);
    assert.match(ics, /DESCRIPTION:Řádek 1\\nŘádek 2/);
    assert.match(ics, /\r\nURL:https:\/\/example\.com\/a,b;c\r\n/);
    assert.match(ics, /UID:abc123@kamvkarvine\.cz/);
  });

  it('writes untimed events as all-day with an exclusive end date', () => {
    const one = buildIcsEvent({ uid: 'u', title: 'Výstava', startIso: '2026-10-20' });
    assert.match(one, /DTSTART;VALUE=DATE:20261020/);
    assert.match(one, /DTEND;VALUE=DATE:20261021/);
    const range = buildIcsEvent({ uid: 'u', title: 'Výstava', startIso: '2026-10-20', endIso: '2026-10-22' });
    assert.match(range, /DTEND;VALUE=DATE:20261023/);
  });

  it('folds long lines at 75 characters', () => {
    const ics = buildIcsEvent({ uid: 'u', title: 'x'.repeat(200), startIso: '2026-10-20' });
    for (const line of ics.split('\r\n')) assert.ok(line.length <= 75, `line too long: ${line.length}`);
  });

  it('builds a safe file name', () => {
    assert.equal(icsFilename('Čaj o páté / Vol. 2'), 'Caj-o-pate-Vol-2.ics');
    assert.equal(icsFilename('???'), 'event.ics');
  });
});

describe('online events', () => {
  it('drops events whose venue is online, keeps in-person ones', () => {
    const list = [
      makeEvent({ id: 'a'.repeat(20), venue: 'Online' }),
      makeEvent({ id: 'b'.repeat(20), venue: ' Online · Zoom' }),
      makeEvent({ id: 'c'.repeat(20), venue: 'Facebook Live' }),
      makeEvent({ id: 'd'.repeat(20), venue: 'Masarykovo náměstí, Karviná' }),
      makeEvent({ id: 'e'.repeat(20), venue: 'Onlinová ulice 5, Karviná' }),
      makeEvent({ id: 'f'.repeat(20) }),
    ];
    assert.deepEqual(dropOnlineEvents(list).map((e) => e.id[0]), ['d', 'e', 'f']);
  });
});
