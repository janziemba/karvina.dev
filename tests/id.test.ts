import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeEventId, makeSlug } from '../server/lib/id';

describe('makeEventId', () => {
  it('is stable and 20 hex characters', () => {
    const a = makeEventId(['medk', 'https://x', '2026-10-12']);
    assert.equal(a, makeEventId(['medk', 'https://x', '2026-10-12']));
    assert.match(a, /^[0-9a-f]{20}$/);
    assert.notEqual(a, makeEventId(['medk', 'https://x', '2026-10-13']));
  });
});

describe('makeSlug', () => {
  const id = '0123456789abcdef0123';

  it('removes diacritics and appends the id prefix', () => {
    assert.equal(makeSlug('Koncert Žofie Čapkové – Úžasný večer!', id), 'koncert-zofie-capkove-uzasny-vecer-01234567');
  });

  it('handles Polish and other letters without a decomposition', () => {
    assert.equal(makeSlug('Łódź: Šuplík', id), 'lodz-suplik-01234567');
  });

  it('falls back to a generic base for titles without latin letters', () => {
    assert.equal(makeSlug('東京', id), 'udalost-01234567');
  });

  it('caps very long titles', () => {
    const slug = makeSlug('slovo '.repeat(60), id);
    assert.ok(slug.length <= 80 + 1 + 8, `slug too long: ${slug.length}`);
    assert.ok(slug.endsWith('-01234567'));
    assert.ok(!slug.includes('--'));
  });

  it('keeps the id suffix when the title changes (links stay resolvable)', () => {
    const before = makeSlug('FK: Anora', id);
    const after = makeSlug('Anora', id);
    assert.notEqual(before, after);
    assert.equal(before.slice(-8), after.slice(-8));
  });

  it('can use a longer id suffix to resolve collisions', () => {
    assert.ok(makeSlug('Anora', id, 12).endsWith('-0123456789ab'));
  });
});
