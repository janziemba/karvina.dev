import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyCsfdResult, filmTitleVariants, pickFilm } from '../server/lib/csfd';
import { makeEvent } from './helpers';

describe('filmTitleVariants', () => {
  it('strips the cycle prefix, then offers the title without a trailing festival or edition', () => {
    assert.deepEqual(filmTitleVariants('FK: Anora'), ['Anora']);
    assert.deepEqual(filmTitleVariants('Fjord – Tady Vary'), ['Fjord – Tady Vary', 'Fjord']);
    assert.deepEqual(filmTitleVariants('Auta – obnovená premiéra'), ['Auta – obnovená premiéra', 'Auta']);
    assert.deepEqual(filmTitleVariants('Divoký kůň Devítka - Tady Vary'), ['Divoký kůň Devítka - Tady Vary', 'Divoký kůň Devítka']);
  });

  it('keeps colon subtitles, which are part of real film titles', () => {
    assert.deepEqual(filmTitleVariants('Pat a Mat: Zpátky na venkově'), ['Pat a Mat: Zpátky na venkově']);
  });

  it('only drops the last dash segment and never leaves a stub', () => {
    assert.deepEqual(filmTitleVariants('A – B – C'), ['A – B – C', 'A – B']);
    assert.deepEqual(filmTitleVariants('X – Tady Vary'), ['X – Tady Vary']); // "X" is too short to search for
  });

  it('returns nothing for an empty title', () => {
    assert.deepEqual(filmTitleVariants('  '), []);
    assert.deepEqual(filmTitleVariants('FK: '), []);
  });
});

describe('pickFilm', () => {
  const dune2 = { title: 'Duna: Část druhá', year: 2024 };
  const dune = { title: 'Duna', year: 2021 };

  it('prefers an exact title over a similar one that ČSFD happens to list first', () => {
    assert.equal(pickFilm([dune2, dune], 'Duna', undefined), dune);
  });

  it('uses the year to choose between films with the same title', () => {
    const old = { title: 'Auta', year: 2006 };
    const remake = { title: 'Auta', year: 2031 };
    assert.equal(pickFilm([remake, old], 'Auta', 2006), old);
    assert.equal(pickFilm([remake, old], 'Auta', undefined), remake); // no year: ČSFD's order
  });

  it('falls back to a similar title, but never to an unrelated one', () => {
    assert.equal(pickFilm([dune2], 'Duna', undefined), dune2);
    assert.equal(pickFilm([{ title: 'Pulp Fiction', year: 1994 }], 'Duna', undefined), undefined);
  });

  it('accepts only an exact title for a shortened fallback title', () => {
    assert.equal(pickFilm([dune2], 'Duna', undefined, true), undefined);
    assert.equal(pickFilm([dune2, dune], 'Duna', undefined, true), dune);
  });

  it('ignores case, diacritics and punctuation when comparing titles', () => {
    const m = { title: 'Ovečka Shaun ve filmu', year: 2015 };
    assert.equal(pickFilm([m], 'OVECKA SHAUN, VE FILMU!', undefined, true), m);
  });
});

describe('applyCsfdResult', () => {
  const film = () => makeEvent({ category: 'kino', description: 'Popis z kina' });

  it('adds rating, link and synopsis for a rated film', () => {
    const out = applyCsfdResult(film(), { rating: 74, url: 'https://www.csfd.cz/film/1/', description: 'Děj filmu' });
    assert.equal(out.csfdRating, 74);
    assert.equal(out.csfdUrl, 'https://www.csfd.cz/film/1/');
    assert.equal(out.description, 'Děj filmu');
  });

  it('still takes the synopsis of a new release that has no rating yet, without inventing a rating', () => {
    const out = applyCsfdResult(film(), { url: 'https://www.csfd.cz/film/2/', description: 'Děj nového filmu' });
    assert.equal(out.description, 'Děj nového filmu');
    assert.equal(out.csfdRating, undefined);
    assert.equal(out.csfdUrl, undefined);
  });

  it('keeps the cinema description when ČSFD has no synopsis', () => {
    const out = applyCsfdResult(film(), { rating: 61, url: 'https://www.csfd.cz/film/3/' });
    assert.equal(out.description, 'Popis z kina');
    assert.equal(out.csfdRating, 61);
  });
});
