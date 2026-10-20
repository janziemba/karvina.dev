import * as cheerio from 'cheerio';
import { fetchText } from '../lib/http';
import { makeEventId } from '../lib/id';
import { stripHtml, toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

/**
 * Upcoming matches of HbK Karviná (Český hokejbal, team id 227). The URL deliberately carries no
 * competition, part or season: the site then shows the club's current main competition, so it keeps
 * working after the season rolls over. A link with pinned ids (`competition=957&part=2479&season=24`)
 * gets the same page today, because 957 was last season's youth tournament and the site ignores it.
 */
const GAMES_URL = 'https://www.hokejbal.cz/tym?id=227&page=games&matchFilter=2';
const SOURCE = 'hokejbal';
const LABEL = 'Hokejbal.cz';
/** The list only says "Místo: Karviná" for home matches; there is no street address to show. */
const VENUE = 'HbK – Hokejbal Karviná';
const MATCH_MINUTES = 90;
export const LOGO_URL = 'https://is.cmshb.cz/data/club/logo/f0a71d8eaccc8b9975057e1217ab7299.png';

const LIST_START = '<!--VYPIS ZAPASU-->';
const LIST_END = '<!--VYPIS ZAPASU KONEC-->';
const DATE_RE = /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/;
const TIME_RE = /\b(\d{1,2}):(\d{2})\b/;
const MATCH_NO_RE = /č\.\s*z\.:?\s*(\d+)/i;
const PLACE_RE = /^Místo:\s*(.*)$/i;
const OWN_TEAM_RE = /^hbk\s+karvin/i;
const IN_KARVINA_RE = /karvin/i;

export type Game = {
  /** Official match number ("č.z."), stable when the match is rescheduled. */
  matchNo: string;
  home: string;
  away: string;
  /** ISO timestamp at noon UTC of the match day. */
  start: string;
  time?: string;
  place?: string;
};

export type GamesPage = {
  /** Competition and phase as the page names them, e.g. "2. Liga - Morava Sever - Základní část". */
  competition?: string;
  games: Game[];
};

/** Text lines of an element whose lines are separated by `<br>` (plain `.text()` would glue them together). */
function lines(html: string | null): string[] {
  return (html ?? '')
    .split(/<br\s*\/?>/i)
    .map((part) => stripHtml(part))
    .filter(Boolean);
}

function parseGame(rowHtml: string): Game | null {
  const $ = cheerio.load(rowHtml);
  const dateLines = lines($('p').first().html());
  const metaLines = lines($('p').filter((_, p) => MATCH_NO_RE.test($(p).text())).first().html());
  const teams = lines($('p.font-weight-bold').first().html());

  const date = DATE_RE.exec(dateLines.join(' '));
  const matchNo = MATCH_NO_RE.exec(metaLines.join(' '))?.[1];
  if (!date || !matchNo || teams.length < 2) return null;

  const clock = TIME_RE.exec(dateLines.join(' ').replace(DATE_RE, ''));
  const hours = clock ? Number(clock[1]) : NaN;
  const minutes = clock ? Number(clock[2]) : NaN;
  const place = metaLines.map((l) => PLACE_RE.exec(l)?.[1].trim()).find(Boolean);

  return {
    matchNo,
    home: teams[0],
    away: teams[1],
    start: toIsoUtcNoon(Number(date[3]), Number(date[2]), Number(date[1])),
    time: hours <= 23 && minutes <= 59 ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}` : undefined,
    place,
  };
}

/** Parses the "zápasy" tab of a club page: the competition name and one entry per listed match. */
export function parseGamesPage(html: string): GamesPage {
  const from = html.indexOf(LIST_START);
  const to = html.indexOf(LIST_END);
  const list = from >= 0 && to > from ? html.slice(from, to) : '';
  const $list = cheerio.load(list);

  const games: Game[] = [];
  $list('div.d-md-flex').each((_, el) => {
    if (!MATCH_NO_RE.test($list(el).text())) return;
    const game = parseGame($list.html(el) ?? '');
    if (game) games.push(game);
    else console.warn('[hokejbal] skipping a row without date, match number or teams');
  });

  const competition = cheerio.load(html)('h1').first().next().find('a').first().text().replace(/\s+/g, ' ').trim();
  return { competition: competition || undefined, games };
}

/**
 * Only matches played in Karviná are events here, like the home matches of the LiveSport teams. The
 * venue decides; the home side only when the list leaves the venue empty.
 */
export function isPlayedInKarvina(game: Game): boolean {
  return game.place ? IN_KARVINA_RE.test(game.place) : OWN_TEAM_RE.test(game.home);
}

export function gameToEvent(game: Game, competition?: string): AggregatedEvent {
  return {
    id: makeEventId([SOURCE, game.matchNo, game.home, game.away]),
    title: `${game.home} – ${game.away}`,
    description: competition ? `Hokejbal · ${competition}` : 'Hokejbal',
    imageUrl: LOGO_URL,
    time: game.time,
    venue: VENUE,
    durationMinutes: MATCH_MINUTES,
    start: game.start,
    url: GAMES_URL,
    source: SOURCE,
    sourceLabel: LABEL,
    category: 'sport',
  };
}

export async function fetchHokejbalEvents(): Promise<AggregatedEvent[]> {
  const html = await fetchText(GAMES_URL);
  // An empty list is normal between seasons, but a page without the list at all means the markup changed.
  if (!html.includes(LIST_START)) throw new Error(`match list not found on ${GAMES_URL}`);
  const { competition, games } = parseGamesPage(html);
  return games.filter(isPlayedInKarvina).map((game) => gameToEvent(game, competition));
}
