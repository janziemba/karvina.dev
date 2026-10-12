import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildRows, eventToRow, planSync, type EventInsert, type ExistingEvent } from '../server/lib/sync';
import { makeEvent } from './helpers';

const TODAY = '2026-10-12';

function row(over: Partial<EventInsert> & { event_id: string; source: string }): EventInsert {
  return {
    slug: `slug-${over.event_id}`,
    title: over.event_id, // distinct per event so nothing is cross-deduped by accident
    title_key: over.event_id,
    start_date: '2026-10-20',
    url: 'https://example.com',
    source_label: over.source,
    category: 'ostatni',
    ...over,
  };
}

function stored(over: Partial<ExistingEvent> & { event_id: string; source: string }): ExistingEvent {
  return { title: over.event_id, start_date: '2026-10-20', end_date: null, ...over };
}

describe('eventToRow', () => {
  it('maps fields, normalises the time and uses null for missing values', () => {
    const r = eventToRow(
      makeEvent({ title: 'Čaj o páté', time: '9:30', start: '2026-10-20T12:00:00.000Z', description: '  ', csfdRating: 0, durationMinutes: 0 }),
      false,
      '2026-10-12T10:00:00.000Z',
    );
    assert.equal(r.start_date, '2026-10-20');
    assert.equal(r.start_time, '09:30');
    assert.equal(r.title_key, 'caj o pate');
    assert.equal(r.description, null);
    assert.equal(r.csfd_rating, null);
    assert.equal(r.duration_minutes, null);
    assert.equal(r.target_audience, 'dospeli');
    assert.equal(r.updated_at, '2026-10-12T10:00:00.000Z');
  });

  it('drops values the table constraints would reject instead of failing the whole batch', () => {
    const r = eventToRow(
      makeEvent({ time: '25:99', start: '2026-10-20T12:00:00.000Z', end: '2026-10-10T12:00:00.000Z', csfdRating: 250 }),
      false,
    );
    assert.equal(r.start_time, null); // invalid clock time
    assert.equal(r.end_date, null); // ends before it starts
    assert.equal(r.csfd_rating, null); // outside 0–100
  });

  it('uses the Prague calendar day of the start instant', () => {
    // 23:30 UTC on the 20th is already the 21st in Prague.
    assert.equal(eventToRow(makeEvent({ start: '2026-10-20T23:30:00.000Z' }), false).start_date, '2026-10-21');
  });

  it('keeps a real multi-day range', () => {
    const r = eventToRow(makeEvent({ start: '2026-10-20T12:00:00.000Z', end: '2026-11-30T12:00:00.000Z' }), true);
    assert.equal(r.end_date, '2026-11-30');
    assert.equal(r.is_long_running, true);
  });
});

describe('link safety', () => {
  it('keeps http(s) links and drops every other scheme', () => {
    const r = eventToRow(
      makeEvent({
        url: 'https://example.com/a',
        imageUrl: 'javascript:alert(1)',
        csfdUrl: 'data:text/html,<script>alert(1)</script>',
        iDivadloUrl: 'http://www.i-divadlo.cz/x',
      }),
      false,
    );
    assert.equal(r.url, 'https://example.com/a');
    assert.equal(r.image_url, null);
    assert.equal(r.csfd_url, null);
    assert.equal(r.idivadlo_url, 'http://www.i-divadlo.cz/x');
  });

  it('skips an event whose own link is unusable instead of storing a dangerous one', () => {
    const { rows, skipped } = buildRows([makeEvent({ url: 'javascript:alert(1)' })], []);
    assert.equal(rows.length, 0);
    assert.equal(skipped.length, 1);
  });
});

describe('buildRows', () => {
  it('keeps one row per event id (long-running wins) and skips invalid dates', () => {
    const regular = [makeEvent({ id: '1'.repeat(20) }), makeEvent({ id: '2'.repeat(20), start: 'not a date' })];
    const long = [makeEvent({ id: '1'.repeat(20), title: 'Long' })];
    const { rows, skipped } = buildRows(regular, long);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].is_long_running, true);
    assert.equal(skipped.length, 1);
  });

  it('guarantees unique slugs', () => {
    const a = makeEvent({ id: '12345678aaaaaaaaaaaa', title: 'Same' });
    const b = makeEvent({ id: '12345678bbbbbbbbbbbb', title: 'Same' }); // same title and same 8-char id prefix
    const { rows } = buildRows([a, b], []);
    assert.equal(new Set(rows.map((r) => r.slug)).size, 2);
  });
});

describe('planSync', () => {
  it('upserts fresh rows and deletes stored rows that vanished from a healthy source', () => {
    const fresh = [row({ event_id: 'keep', source: 'medk' }), row({ event_id: 'new', source: 'medk' })];
    const existing = [stored({ event_id: 'keep', source: 'medk' }), stored({ event_id: 'gone', source: 'medk' })];
    const plan = planSync({ fresh, existing, failedSources: new Set(), attemptedSources: ['medk'], today: TODAY });
    assert.deepEqual(plan.upserts.map((r) => r.event_id).sort(), ['keep', 'new']);
    assert.deepEqual(plan.deleteEventIds, ['gone']);
    assert.deepEqual(plan.protectedSources, []);
  });

  it('keeps everything stored for a source that failed', () => {
    const fresh = [row({ event_id: 'a', source: 'medk' })];
    const existing = [stored({ event_id: 'a', source: 'medk' }), stored({ event_id: 'fb1', source: 'facebook' })];
    const plan = planSync({ fresh, existing, failedSources: new Set(['facebook']), attemptedSources: ['medk', 'facebook'], today: TODAY });
    assert.deepEqual(plan.deleteEventIds, []);
    assert.equal(plan.protectedSources[0]?.source, 'facebook');
  });

  it('treats a source that suddenly returns nothing as broken, not as empty', () => {
    const existing = [stored({ event_id: 'fb1', source: 'facebook' }), stored({ event_id: 'fb2', source: 'facebook' })];
    const plan = planSync({ fresh: [row({ event_id: 'a', source: 'medk' })], existing, failedSources: new Set(), attemptedSources: ['medk', 'facebook'], today: TODAY });
    assert.deepEqual(plan.deleteEventIds, []);
    assert.match(plan.protectedSources.find((p) => p.source === 'facebook')?.reason ?? '', /no events/);
  });

  it('treats a collapse to a small fraction of the stored events as suspicious', () => {
    const existing = Array.from({ length: 20 }, (_, i) => stored({ event_id: `old${i}`, source: 'rkka' }));
    const fresh = [row({ event_id: 'old0', source: 'rkka' }), row({ event_id: 'old1', source: 'rkka' })];
    const plan = planSync({ fresh, existing, failedSources: new Set(), attemptedSources: ['rkka'], today: TODAY });
    assert.deepEqual(plan.deleteEventIds, []);
    assert.equal(plan.upserts.length, 2);
  });

  it('does not touch sources that were not part of a partial run', () => {
    const existing = [stored({ event_id: 'k1', source: 'kino-centrum' })];
    const plan = planSync({ fresh: [row({ event_id: 'a', source: 'medk' })], existing, failedSources: new Set(), attemptedSources: ['medk'], today: TODAY });
    assert.deepEqual(plan.deleteEventIds, []);
  });

  it('removes events that are already over, whatever the source', () => {
    const existing = [
      stored({ event_id: 'old', source: 'facebook', start_date: '2026-10-01' }),
      stored({ event_id: 'running', source: 'facebook', start_date: '2026-09-01', end_date: '2026-12-01' }),
    ];
    const plan = planSync({ fresh: [], existing, failedSources: new Set(['facebook']), attemptedSources: ['facebook'], today: TODAY });
    assert.deepEqual(plan.deleteEventIds, ['old']);
  });

  it('does not store events that are already over', () => {
    const fresh = [row({ event_id: 'past', source: 'medk', start_date: '2026-10-01' }), row({ event_id: 'ok', source: 'medk' })];
    const plan = planSync({ fresh, existing: [], failedSources: new Set(), attemptedSources: ['medk'], today: TODAY });
    assert.deepEqual(plan.upserts.map((r) => r.event_id), ['ok']);
  });

  it('keeps a fresh event whose title is merely similar to a kept event of another source', () => {
    const existing = [stored({ event_id: 'old-fb', source: 'facebook', title: 'Koncert skupiny Kabát', start_date: '2026-10-20' })];
    const fresh = [row({ event_id: 'new-medk', source: 'medk', title: 'Koncert skupiny Elán', start_date: '2026-10-20' })];
    const plan = planSync({ fresh, existing, failedSources: new Set(['facebook']), attemptedSources: ['medk', 'facebook'], today: TODAY });
    assert.equal(plan.upserts.length, 1);
    assert.equal(plan.crossDeduped.length, 0);
  });

  it('drops a fresh event that a kept event of another (failed) source already covers', () => {
    const existing = [stored({ event_id: 'old-fb', source: 'facebook', title: 'Koncert Kabát', start_date: '2026-10-20' })];
    const fresh = [row({ event_id: 'new-medk', source: 'medk', title: 'Koncert Kabát', start_date: '2026-10-20' })];
    const plan = planSync({ fresh, existing, failedSources: new Set(['facebook']), attemptedSources: ['medk', 'facebook'], today: TODAY });
    assert.equal(plan.upserts.length, 0);
    assert.equal(plan.crossDeduped.length, 1);
    assert.deepEqual(plan.deleteEventIds, []);
  });
});
