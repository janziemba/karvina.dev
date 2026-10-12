import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Tables } from '../lib/database.types';
import { pickRelated, rowToEvent, toError } from '../lib/events';
import type { EventRow } from '../lib/types';

const dbRow = (over: Partial<Tables<'events'>> = {}): Tables<'events'> => ({
  id: '00000000-0000-0000-0000-000000000001',
  event_id: 'abc',
  slug: 'anora-abc',
  title: 'Anora',
  title_key: 'anora',
  description: null,
  image_url: null,
  venue: null,
  start_date: '2026-10-20',
  end_date: null,
  last_date: '2026-10-20',
  start_time: null,
  duration_minutes: null,
  url: 'https://example.com',
  source: 'kino-centrum',
  source_label: 'Kina Karviná',
  category: 'kino',
  target_audience: 'dospeli',
  price: null,
  csfd_rating: null,
  csfd_url: null,
  idivadlo_rating: null,
  idivadlo_url: null,
  movie_format: null,
  movie_language: null,
  movie_accessibility: null,
  is_long_running: false,
  created_at: '2026-10-11T10:00:00Z',
  updated_at: '2026-10-11T10:00:00Z',
  ...over,
});

describe('rowToEvent', () => {
  it('maps column names and turns null into undefined', () => {
    const e = rowToEvent(dbRow({ start_time: '19:30', csfd_rating: 78, csfd_url: 'https://csfd.cz/x', description: 'Popis' }));
    assert.equal(e.eventId, 'abc');
    assert.equal(e.start, '2026-10-20');
    assert.equal(e.time, '19:30');
    assert.equal(e.csfdRating, 78);
    assert.equal(e.description, 'Popis');
    assert.equal(e.end, undefined);
    assert.equal(e.venue, undefined);
    assert.equal(e.isLongRunning, false);
  });

  it('narrows unknown category and audience values to safe defaults', () => {
    const e = rowToEvent(dbRow({ category: 'unknown', target_audience: 'aliens' }));
    assert.equal(e.category, 'ostatni');
    assert.equal(e.targetAudience, 'dospeli');
  });
});

describe('pickRelated', () => {
  const ev = (id: string, start: string, over: Partial<EventRow> = {}): EventRow => ({ ...rowToEvent(dbRow({ id, start_date: start })), ...over });
  const all = [
    ev('1', '2026-10-20'),
    ev('2', '2026-10-22'),
    ev('3', '2026-10-21', { titleKey: 'something else' }),
    ev('4', '2026-10-05'), // already over
    ev('5', '2026-10-21'),
  ];

  it('returns other upcoming dates of the same title, soonest first, without the event itself', () => {
    const related = pickRelated(all, all[0], '2026-10-12');
    assert.deepEqual(related.map((e) => e.id), ['5', '2']);
  });

  it('is capped', () => {
    const many = Array.from({ length: 30 }, (_, i) => ev(`x${i}`, `2026-11-${String((i % 28) + 1).padStart(2, '0')}`));
    assert.equal(pickRelated(many, all[0], '2026-10-12').length, 12);
  });
});

describe('toError', () => {
  it('turns low-level network failures into a readable message', () => {
    assert.match(toError({ message: 'TypeError: Failed to fetch' }).message, /připojení k internetu/);
    assert.match(toError({ message: 'Network request failed' }).message, /připojení k internetu/);
  });

  it('keeps other messages as they are', () => {
    assert.equal(toError({ message: 'permission denied for table events' }).message, 'permission denied for table events');
  });
});
