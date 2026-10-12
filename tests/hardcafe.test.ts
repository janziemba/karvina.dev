import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { parseEventDetail, parseProgramPage } from '../server/sources/hardcafe';

// Trimmed copies of real pages from hardcafe.cz (October 2026); run tests from the repository root.
const fixture = (name: string) => readFileSync(join(process.cwd(), 'tests', 'fixtures', name), 'utf8');

describe('Hard Cafe program parser', () => {
  const items = parseProgramPage(fixture('hardcafe-program.html'));

  it('reads one event per card although every card is rendered twice (desktop + mobile)', () => {
    assert.equal(items.length, 2);
    assert.deepEqual(items.map((i) => i.url), [
      'https://hardcafe.cz/akce/vrata-hosek-v-hard-cafe/',
      'https://hardcafe.cz/akce/slowmesh-eilema/',
    ]);
  });

  it('extracts title, day, start time, price and genre line', () => {
    assert.equal(items[0].title, 'VRÁŤA HOŠEK v HARD CAFE');
    assert.equal(items[0].start, '2026-10-16T12:00:00.000Z');
    assert.equal(items[0].time, '19:00');
    assert.equal(items[0].price, '200,- Kč');
    assert.equal(items[0].subtitle, 'Folk, politická satira, černý humor a historické parodie');
    assert.match(items[0].imageUrl ?? '', /^https:\/\/hardcafe\.cz\/wp-content\/uploads\/.+\.jpg$/);
  });

  it('copes with a missing price and does not mistake "Klub otevřen" for the description', () => {
    assert.equal(items[1].title, 'SLOWMESH, EiLEMA');
    assert.equal(items[1].time, '20:00');
    assert.equal(items[1].price, undefined);
    assert.equal(items[1].subtitle, "Southern-stoner rock, Grunge, 90's alternative, Rhythm'n'grunge");
  });

  it('returns nothing for a page without events', () => {
    assert.deepEqual(parseProgramPage('<html><body><p>Žádné akce</p></body></html>'), []);
  });
});

describe('Hard Cafe event page parser', () => {
  it('extracts the description text from the post-content widget', () => {
    const text = parseEventDetail(fixture('hardcafe-event.html'));
    assert.match(text ?? '', /^NOC, NA KTEROU NEZAPOMENEŠ!/);
    assert.match(text ?? '', /Akce je pouze pro osoby 18\+/);
  });

  it('returns undefined when the page has no description', () => {
    assert.equal(parseEventDetail('<html><body></body></html>'), undefined);
  });
});
