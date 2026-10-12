import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { deduplicateCrossSources, mightBeDuplicate, normalize } from '../server/lib/dedup';
import { makeEvent, saveEnv } from './helpers';

describe('normalize / mightBeDuplicate', () => {
  it('ignores case, diacritics and punctuation', () => {
    assert.equal(normalize('  Čaj o páté – Vol. 2! '), 'caj o pate vol 2');
  });

  it('flags equal, contained and similar titles, but not unrelated ones', () => {
    assert.ok(mightBeDuplicate(normalize('Anora'), normalize('FK: Anora')));
    assert.ok(mightBeDuplicate(normalize('Koncert skupiny Kabát'), normalize('Kabát koncert')));
    assert.ok(!mightBeDuplicate(normalize('Hamlet'), normalize('Pat a Mat')));
  });
});

describe('deduplicateCrossSources', () => {
  let restoreEnv: () => void;
  beforeEach(() => {
    restoreEnv = saveEnv(['OPENROUTER_API_KEY']);
    delete process.env.OPENROUTER_API_KEY; // exact matches must work without any model
  });
  afterEach(() => restoreEnv());

  it('merges the same event reported by two different sources and keeps the richer data', async () => {
    const medk = makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Koncert Kabát', description: 'Popis' });
    const fb = makeEvent({ id: '2'.repeat(20), source: 'facebook', title: 'koncert kabát', imageUrl: 'https://img/x.jpg' });
    const out = await deduplicateCrossSources([medk, fb]);
    assert.equal(out.length, 1);
    assert.equal(out[0].source, 'medk'); // higher priority source wins
    assert.equal(out[0].imageUrl, 'https://img/x.jpg'); // …but picks up the missing image
  });

  it('never merges entries from the same source (two screenings of one film on one day)', async () => {
    const a = makeEvent({ id: '1'.repeat(20), source: 'kino-centrum', title: 'Anora', time: '16:00' });
    const b = makeEvent({ id: '2'.repeat(20), source: 'kino-centrum', title: 'Anora', time: '19:00' });
    const out = await deduplicateCrossSources([a, b]);
    assert.equal(out.length, 2);
  });

  it('does not merge cross-source entries that start at clearly different times', async () => {
    const afternoon = makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Tlapková patrola', time: '16:00' });
    const evening = makeEvent({ id: '2'.repeat(20), source: 'kino-centrum', title: 'Tlapková patrola', time: '19:30' });
    assert.equal((await deduplicateCrossSources([afternoon, evening])).length, 2);
  });

  it('still merges them when the times only differ slightly or one is unknown', async () => {
    const a = makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Tlapková patrola', time: '19:00' });
    const b = makeEvent({ id: '2'.repeat(20), source: 'kino-centrum', title: 'Tlapková patrola', time: '19:30' });
    const c = makeEvent({ id: '3'.repeat(20), source: 'facebook', title: 'Tlapková patrola' });
    assert.equal((await deduplicateCrossSources([a, b, c])).length, 1);
  });

  it('does not merge events on different days', async () => {
    const a = makeEvent({ id: '1'.repeat(20), source: 'medk', title: 'Koncert Kabát', start: '2099-01-10T12:00:00.000Z' });
    const b = makeEvent({ id: '2'.repeat(20), source: 'facebook', title: 'Koncert Kabát', start: '2099-01-11T12:00:00.000Z' });
    assert.equal((await deduplicateCrossSources([a, b])).length, 2);
  });

  it('treats a multi-day event as present on each of its days', async () => {
    const exhibition = makeEvent({ id: '1'.repeat(20), source: 'rkka', title: 'Výstava fotografií', start: '2099-01-01T12:00:00.000Z', end: '2099-01-20T12:00:00.000Z' });
    const dup = makeEvent({ id: '2'.repeat(20), source: 'facebook', title: 'Výstava fotografií', start: '2099-01-10T12:00:00.000Z' });
    assert.equal((await deduplicateCrossSources([exhibition, dup])).length, 1);
  });

  it('returns the input untouched when nothing looks alike', async () => {
    const events = [makeEvent({ title: 'Hamlet', source: 'medk' }), makeEvent({ id: 'b'.repeat(20), title: 'Pat a Mat', source: 'facebook' })];
    assert.deepEqual(await deduplicateCrossSources([...events]), events);
  });
});
