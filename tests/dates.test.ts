import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { dateRangeBounds } from '../lib/dateRange';
import {
  dayHeadingPrague,
  eventCountLabel,
  formatWhenLine,
  isFreshUpdate,
  todayPragueYmd,
  visibleTime,
  ymdPragueFromIso,
} from '../lib/formatting';

describe('Prague calendar days', () => {
  it('reads plain days and noon-UTC timestamps as the same day', () => {
    assert.equal(ymdPragueFromIso('2026-10-11'), '2026-10-11');
    assert.equal(ymdPragueFromIso('2026-10-11T12:00:00.000Z'), '2026-10-11');
  });

  it('moves late-evening UTC instants into the next Prague day', () => {
    assert.equal(ymdPragueFromIso('2026-10-11T23:30:00Z'), '2026-10-12'); // CEST = UTC+2
    assert.equal(ymdPragueFromIso('2026-12-11T23:30:00Z'), '2026-12-12'); // CET = UTC+1
  });

  it('treats garbage as "far in the future" so it never shows as current', () => {
    assert.equal(ymdPragueFromIso('nonsense'), '9999-12-31');
  });

  it('formats a date line with and without time', () => {
    assert.match(formatWhenLine('2026-10-20', '19:30'), /19:30/);
    assert.ok(!formatWhenLine('2026-10-20').includes('·'));
  });

  it('treats 00:00 as "no time known"', () => {
    assert.equal(formatWhenLine('2026-10-20', '00:00'), formatWhenLine('2026-10-20'));
    assert.equal(visibleTime('00:00'), undefined);
    assert.equal(visibleTime('19:30'), '19:30');
  });

  it('counts events with the Czech plural forms', () => {
    assert.equal(eventCountLabel(1), '1 akce');
    assert.equal(eventCountLabel(2), '2 akce');
    assert.equal(eventCountLabel(4), '4 akce');
    assert.equal(eventCountLabel(5), '5 akcí');
    assert.equal(eventCountLabel(12), '12 akcí');
  });

  it('calls a scrape fresh until a daily run has been missed', () => {
    const now = new Date('2026-10-15T10:00:00Z');
    assert.equal(isFreshUpdate('2026-10-14T10:05:00Z', now), true); // yesterday's run, today's not yet
    assert.equal(isFreshUpdate('2026-10-13T10:05:00Z', now), false); // a whole run missing
    assert.equal(isFreshUpdate('nonsense', now), false);
  });
});

describe('with a frozen clock', () => {
  afterEach(() => mock.timers.reset());
  const freeze = (iso: string) => mock.timers.enable({ apis: ['Date'], now: new Date(iso) });

  it('todayPragueYmd uses the Prague day, not the UTC day', () => {
    freeze('2026-10-11T22:30:00Z'); // already Monday in Prague
    assert.equal(todayPragueYmd(), '2026-10-12');
  });

  it('dateRangeBounds on a Wednesday', () => {
    freeze('2026-10-14T10:00:00Z');
    assert.deepEqual(dateRangeBounds('dnes'), ['2026-10-14', '2026-10-14']);
    assert.deepEqual(dateRangeBounds('zitra'), ['2026-10-15', '2026-10-15']);
    assert.deepEqual(dateRangeBounds('tento-vikend'), ['2026-10-17', '2026-10-18']);
    assert.deepEqual(dateRangeBounds('pristi-vikend'), ['2026-10-24', '2026-10-25']);
    assert.deepEqual(dateRangeBounds('tento-tyden'), ['2026-10-12', '2026-10-18']);
    assert.deepEqual(dateRangeBounds('pristi-tyden'), ['2026-10-19', '2026-10-25']);
  });

  it('dateRangeBounds on a Sunday still counts it as part of the current week/weekend', () => {
    freeze('2026-10-11T10:00:00Z');
    assert.deepEqual(dateRangeBounds('tento-vikend'), ['2026-10-10', '2026-10-11']);
    assert.deepEqual(dateRangeBounds('tento-tyden'), ['2026-10-05', '2026-10-11']);
    assert.deepEqual(dateRangeBounds('pristi-tyden'), ['2026-10-12', '2026-10-18']);
  });

  it('dayHeadingPrague names today and tomorrow', () => {
    freeze('2026-10-14T10:00:00Z');
    assert.match(dayHeadingPrague('2026-10-14'), /^Dnes · /);
    assert.match(dayHeadingPrague('2026-10-15'), /^Zítra · /);
    assert.match(dayHeadingPrague('2026-10-16'), /^Pozítří · /);
  });
});
