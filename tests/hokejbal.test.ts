import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  LOGO_URL,
  fetchHokejbalEvents,
  gameToEvent,
  isPlayedInKarvina,
  parseGamesPage,
  type Game,
} from '../server/sources/hokejbal';
import { mockFetch } from './helpers';

// Trimmed copy of the real "zápasy" tab on hokejbal.cz (October 2026): two home matches around one away match.
const fixture = readFileSync(join(process.cwd(), 'tests', 'fixtures', 'hokejbal-games.html'), 'utf8');

const game = (overrides: Partial<Game> = {}): Game => ({
  matchNo: '81099',
  home: 'HbK Karviná',
  away: 'HC Test',
  start: '2026-12-06T12:00:00.000Z',
  time: '13:00',
  place: 'Karviná',
  ...overrides,
});

describe('hokejbal.cz games page parser', () => {
  const page = parseGamesPage(fixture);

  it('reads the competition from the page heading', () => {
    assert.equal(page.competition, '2. Liga - Morava Sever - Základní část');
  });

  it('reads every listed match, not only the club’s home matches', () => {
    assert.deepEqual(page.games.map((g) => g.matchNo), ['81015', '81016', '81020']);
  });

  it('splits home and away team although they are separated only by a line break', () => {
    assert.equal(page.games[0].home, 'HbK Karviná');
    assert.equal(page.games[0].away, 'HC Warriors Havířov');
    assert.equal(page.games[1].home, 'HBC Malenovice');
    assert.equal(page.games[1].away, 'HbK Karviná');
  });

  it('extracts the Prague day, kick-off time and venue', () => {
    assert.deepEqual(page.games[0], {
      matchNo: '81015',
      home: 'HbK Karviná',
      away: 'HC Warriors Havířov',
      start: '2026-10-18T12:00:00.000Z',
      time: '13:00',
      place: 'Karviná',
    });
    assert.equal(page.games[1].start, '2026-11-01T12:00:00.000Z');
    assert.equal(page.games[1].time, '10:00');
    assert.equal(page.games[1].place, 'Malenovice');
  });

  it('returns no matches for an empty list or a page without one', () => {
    const empty = '<h1>HbK Karviná</h1><!--VYPIS ZAPASU--><div></div><!--VYPIS ZAPASU KONEC-->';
    assert.deepEqual(parseGamesPage(empty).games, []);
    assert.deepEqual(parseGamesPage('<html><body><p>Nic</p></body></html>'), { competition: undefined, games: [] });
  });
});

describe('hokejbal.cz event mapping', () => {
  it('keeps matches played in Karviná and drops away matches', () => {
    const games = parseGamesPage(fixture).games;
    assert.deepEqual(games.filter(isPlayedInKarvina).map((g) => g.matchNo), ['81015', '81020']);
  });

  it('falls back to the home side when the list gives no venue', () => {
    assert.equal(isPlayedInKarvina(game({ place: undefined })), true);
    assert.equal(isPlayedInKarvina(game({ place: undefined, home: 'HC Test', away: 'HbK Karviná' })), false);
  });

  it('trusts the venue over the home/away order', () => {
    assert.equal(isPlayedInKarvina(game({ place: 'Třinec' })), false);
    assert.equal(isPlayedInKarvina(game({ home: 'HC Test', away: 'HbK Karviná', place: 'Karviná' })), true);
  });

  it('builds a sport event with the club logo', () => {
    const ev = gameToEvent(parseGamesPage(fixture).games[0], '2. Liga - Morava Sever - Základní část');
    assert.equal(ev.title, 'HbK Karviná – HC Warriors Havířov');
    assert.equal(ev.start, '2026-10-18T12:00:00.000Z');
    assert.equal(ev.time, '13:00');
    assert.equal(ev.category, 'sport');
    assert.equal(ev.source, 'hokejbal');
    assert.equal(ev.imageUrl, LOGO_URL);
    assert.equal(ev.imageUrl, 'https://is.cmshb.cz/data/club/logo/f0a71d8eaccc8b9975057e1217ab7299.png');
    assert.equal(ev.description, 'Hokejbal · 2. Liga - Morava Sever - Základní část');
    assert.match(ev.url, /^https:\/\/www\.hokejbal\.cz\/tym\?id=227&/);
  });

  it('keeps the event id when a match is moved to another day', () => {
    const before = gameToEvent(game());
    const after = gameToEvent(game({ start: '2026-12-13T12:00:00.000Z', time: '10:00' }));
    assert.equal(after.id, before.id);
    assert.notEqual(gameToEvent(game({ matchNo: '81100' })).id, before.id);
  });
});

describe('fetchHokejbalEvents', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('returns only the matches in Karviná from the downloaded page', async () => {
    const mock = mockFetch(() => new Response(fixture, { status: 200 }));
    restore = mock.restore;
    const events = await fetchHokejbalEvents();
    assert.deepEqual(events.map((e) => e.title), [
      'HbK Karviná – HC Warriors Havířov',
      'HbK Karviná – TJ Sokol Poruba',
    ]);
    assert.equal(mock.calls.length, 1);
    assert.match(mock.calls[0].url, /^https:\/\/www\.hokejbal\.cz\/tym\?/);
  });

  it('fails when the page has no match list, so a changed layout is reported and the stored events are kept', async () => {
    restore = mockFetch(() => new Response('<html><body>Jiná stránka</body></html>', { status: 200 })).restore;
    await assert.rejects(fetchHokejbalEvents(), /match list not found/);
  });

  it('fails on an HTTP error', async () => {
    restore = mockFetch(() => new Response('nope', { status: 503 })).restore;
    await assert.rejects(fetchHokejbalEvents());
  });
});
