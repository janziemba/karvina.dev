import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { parseRss } from '../server/news/rss';
import { NEWS_SOURCES, scopeOf, toRows } from '../server/news/sources';
import { classifyNews, heuristicCategory } from '../server/news/classify';
import {
  applyNewsFilters,
  newsFiltersFromParams,
  newsFiltersToParams,
  NO_NEWS_FILTERS,
  type NewsItem,
} from '../lib/news';
import type { NewsCategory } from '../lib/newsCategory';
import { jsonResponse, mockFetch, saveEnv } from './helpers';

const fixture = (name: string) => readFileSync(join(process.cwd(), 'tests', 'fixtures', name), 'utf8');
const source = (id: string) => NEWS_SOURCES.find((s) => s.id === id)!;

describe('parseRss', () => {
  it('reads the title, perex, date and image of a Deník item and drops the tracking parameters', () => {
    const first = parseRss(fixture('news-denik.xml'))[0];
    assert.match(first.title, /^ROZHOVOR: Nový senátor Petr Kazík/);
    assert.match(first.summary, /^Vítězný víkend tráví Petr Kazík/);
    assert.equal(
      first.guid,
      'https://karvinsky.denik.cz/zpravy-region/rozhovor-novy-senator-petr-kazik-s-permonikovskou-kartou-jsem-hral-silne/',
    );
    assert.equal(first.publishedAt, '2026-10-17T14:43:32.000Z');
    assert.match(first.imageUrl ?? '', /^https:\/\/karvinsky\.denik\.cz\/images\//);
    assert.deepEqual(first.categories, ['Karvinsko']);
  });

  it('turns the city feed\'s CDATA perex with &nbsp; into plain text and strips ?source=rss', () => {
    const items = parseRss(fixture('news-karvina-cz.xml'));
    const lights = items.find((i) => i.title.startsWith('Vánoční světla'))!;
    assert.equal(lights.summary, 'Přípravy už začaly, aby se vše stihlo do adventu.');
    assert.equal(lights.guid, 'https://www.karvina.cz/deje-se/vanocni-svetla-letos-rozzari-dalsi-cast-karvine');
    assert.equal(lights.publishedAt, '2026-10-15T11:30:00.000Z');
  });

  it('skips items without a usable URL or date, and strips markup and long perexes', () => {
    const xml = `<rss><channel>
      <item><title>No date</title><guid>https://example.com/a</guid></item>
      <item><title>Bad scheme</title><guid>javascript:alert(1)</guid><pubDate>Sat, 17 Oct 2026 10:00:00 +0200</pubDate></item>
      <item><title>Fine</title><link>https://example.com/b?utm_source=x#top</link>
        <description><![CDATA[<p>One <b>two</b></p> ${'word '.repeat(200)}]]></description>
        <pubDate>Sat, 17 Oct 2026 10:00:00 +0200</pubDate>
        <enclosure url="ftp://example.com/x.jpg"/></item>
    </channel></rss>`;
    const items = parseRss(xml);
    assert.equal(items.length, 1);
    assert.equal(items[0].guid, 'https://example.com/b');
    assert.ok(items[0].summary.startsWith('One two word'));
    assert.ok(items[0].summary.length <= 401 && items[0].summary.endsWith('…'));
    assert.equal(items[0].imageUrl, undefined);
  });
});

describe('news sources', () => {
  it('keeps Deník items about the Karviná region and drops the national and Frýdek-Místek ones', () => {
    const titles = toRows(source('denik'), parseRss(fixture('news-denik.xml'))).map((r) => r.title);
    assert.ok(titles.some((t) => t.startsWith('Lidé v Karviné vybírají')), 'election item with a different category');
    assert.ok(titles.some((t) => t.startsWith('Orlová má cenu elektřiny')));
    assert.ok(!titles.some((t) => t.includes('znásilnil')), 'national crime story');
    assert.ok(!titles.some((t) => t.startsWith('Místo peněz výmluvy')), 'Frýdek-Místek story');
    assert.ok(!titles.some((t) => t.includes('Pohlreich')), 'national culture story');
  });

  it('keeps only articles of the city site, not its permanent pages or notices', () => {
    const titles = toRows(source('mesto-karvina'), parseRss(fixture('news-karvina-cz.xml'))).map((r) => r.title);
    assert.ok(titles.includes('Osm karvinských stromů ukazuje, jak pomáhají městu'));
    assert.ok(titles.includes('Den pro pečující znovu nabídl praktickou pomoc i odborné rady'));
    assert.ok(!titles.includes('Farmářské trhy'));
    assert.ok(!titles.includes('Vlajka - státní svátky a volby'));
    assert.ok(!titles.some((t) => t.startsWith('Podmínky dotačního programu')));
  });

  it('reads the Polar feed (byte-order mark, perex after an <img>) and keeps all of it', () => {
    const rows = toRows(source('polar'), parseRss(fixture('news-polar.xml')));
    assert.ok(rows.length > 0);
    const first = rows[0];
    assert.equal(first.title, 'Karvinské ztráty a nálezy evidují kola, mobily i živá zvířata');
    assert.match(first.summary ?? '', /^Klíče, peněženky nebo jízdní kola\./);
    assert.match(first.image_url ?? '', /^https:\/\/polar\.cz\/data\/gallery\//);
    assert.equal(first.published_at, '2026-10-14T13:17:00.000Z');
  });

  it('fills the row the table expects', () => {
    const row = toRows(source('mesto-karvina'), parseRss(fixture('news-karvina-cz.xml')))[0];
    assert.equal(row.source, 'mesto-karvina');
    assert.equal(row.source_label, 'Město Karviná');
    assert.equal(row.url, row.guid);
    assert.match(row.published_at, /^\d{4}-\d\d-\d\dT/);
  });
});

describe('formatNewsAge', () => {
  const now = new Date('2026-10-17T15:00:00Z'); // Saturday 17:00 in Prague
  const age = async (iso: string) => (await import('../lib/news')).formatNewsAge(iso, now);

  it('counts minutes and hours for today', async () => {
    assert.equal(await age('2026-10-17T14:59:40Z'), 'právě teď');
    assert.equal(await age('2026-10-17T14:35:00Z'), 'před 25 min');
    assert.equal(await age('2026-10-17T10:00:00Z'), 'před 5 h');
    assert.equal(await age('2026-10-16T22:30:00Z'), 'před 16 h'); // 00:30 Prague time, still today
  });

  it('says "včera" and then the weekday for the rest of the week', async () => {
    assert.equal(await age('2026-10-16T21:30:00Z'), 'včera'); // 23:30 Prague time on Friday, 15 h ago
    assert.equal(await age('2026-10-16T08:00:00Z'), 'včera');
    assert.equal(await age('2026-10-15T08:00:00Z'), 'čtvrtek');
    assert.equal(await age('2026-10-14T10:00:00Z'), 'středa');
    assert.equal(await age('2026-10-11T10:00:00Z'), 'neděle'); // six days ago
  });

  it('shows the date from a week back, with the year only when it is not this one', async () => {
    assert.equal(await age('2026-10-10T10:00:00Z'), '10. 10.');
    assert.equal(await age('2025-12-01T10:00:00Z'), '1. 12. 2025');
    assert.equal(await age('garbage'), '');
  });
});

describe('region-wide sources (ČT24, iROZHLAS, iDNES)', () => {
  for (const [id, file, host] of [
    ['ct24', 'news-ct24.xml', 'ct24.ceskatelevize.cz'],
    ['irozhlas', 'news-irozhlas.xml', 'www.irozhlas.cz'],
    ['idnes', 'news-idnes.xml', 'www.idnes.cz'],
  ] as const) {
    it(`${id}: keeps only items about Karviná and its surroundings from the regional feed`, () => {
      const all = parseRss(fixture(file));
      const rows = toRows(source(id), all);
      assert.ok(rows.length > 0 && rows.length < all.length, `${rows.length} of ${all.length}`);
      assert.ok(rows.every((r) => /karvin|havířov|orlov|bohumín|petřvald|těrlick|stonav|český těšín/i.test(r.title + (r.summary ?? ''))));
      for (const r of rows) {
        assert.equal(new URL(r.guid).host, host);
        assert.equal(r.url, r.guid);
      }
      assert.ok(rows.some((r) => r.image_url), 'at least one image');
      assert.ok(!rows.some((r) => !/karvin|havířov|orlov|bohumín|petřvald|těrlick|stonav|český těšín/i.test(r.title + (r.summary ?? ''))));
    });
  }
});

describe('České noviny (national feed)', () => {
  const all = parseRss(fixture('news-ceskenoviny.xml'));
  const rows = toRows(source('ceskenoviny'), all);

  it('keeps only the items about Karviná out of the national feed', () => {
    assert.ok(all.length >= 40);
    assert.ok(rows.length >= 1 && rows.length <= 5, `${rows.length} kept`);
    assert.ok(rows.every((r) => r.scope === 'karvina' && /karviná|karvinsk/i.test(r.title + (r.summary ?? ''))));
    assert.ok(rows.some((r) => r.title.startsWith('Senátorem v obvodu Karviná')));
  });

  it('uses the stable article URL without tracking parameters', () => {
    for (const r of rows) assert.match(r.guid, /^https:\/\/www\.ceskenoviny\.cz\/zpravy\/\d+$/);
  });
});

describe('Hospodářské noviny and Deník N (national feeds)', () => {
  it('HN: keeps only the items about Karviná and uses the link, because its guid is a hash', () => {
    const rows = toRows(source('hn'), parseRss(fixture('news-hn.xml')));
    assert.ok(rows.length >= 1 && rows.length <= 5, `${rows.length} kept`);
    assert.ok(rows.every((r) => r.scope === 'karvina' && /^https:\/\/domaci\.hn\.cz\/c1-/.test(r.guid)));
    assert.ok(rows.every((r) => r.image_url?.startsWith('https://img.ihned.cz/')));
  });

  it('Deník N: every item keeps its own article URL (the guid "?p=123" is not one) and gets the picture from the perex', () => {
    const items = parseRss(fixture('news-denikn.xml'));
    assert.ok(items.length >= 30);
    assert.equal(new Set(items.map((i) => i.guid)).size, items.length, 'one distinct URL per item');
    for (const i of items) assert.match(i.guid, /^https:\/\/denikn\.cz\/(?:[a-z]+\/)?\d+\/[a-z0-9-]+\/$/);
    assert.ok(items.every((i) => i.imageUrl?.startsWith('https://img.novydenik.com/')));
    assert.ok(toRows(source('denikn'), items).every((r) => r.scope === 'karvina'));
  });

  it('skips an item whose only address is the site itself', () => {
    const xml = `<rss><channel>
      <item><title>Bare</title><guid isPermaLink="false">https://example.com/?p=5</guid><link>https://example.com/</link>
        <pubDate>Sat, 17 Oct 2026 10:00:00 +0200</pubDate></item>
      <item><title>Article</title><guid isPermaLink="false">https://example.com/?p=6</guid><link>https://example.com/a/b/</link>
        <pubDate>Sat, 17 Oct 2026 10:00:00 +0200</pubDate></item>
    </channel></rss>`;
    assert.deepEqual(parseRss(xml).map((i) => i.guid), ['https://example.com/a/b/']);
  });
});

describe('Lidovky.cz (national feed)', () => {
  const items = parseRss(fixture('news-lidovky.xml'));

  it('uses the article URL for the key like iDNES (same publisher: the guid is only an id) and keeps just Karviná', () => {
    assert.ok(items.length >= 20);
    for (const i of items) assert.match(i.guid, /^https:\/\/www\.lidovky\.cz\/.+\.A\d{6}_/);
    assert.ok(!items.some((i) => i.guid.includes('#') || i.guid.includes('utm_')));
    const rows = toRows(source('lidovky'), items);
    assert.ok(rows.length < items.length / 2);
    assert.ok(rows.every((r) => r.scope === 'karvina'));
  });

  it('keeps a Karviná story and drops the rest of a national feed', () => {
    const karvina = { ...items[0], title: 'Senátorem v obvodu Karviná bude Kazík', summary: 'Karviná - Senátorem se stal ředitel divadla.', guid: 'https://www.lidovky.cz/domov/a.A1' };
    const rows = toRows(source('lidovky'), [items[0], karvina]);
    assert.deepEqual(rows.map((r) => r.title), ['Senátorem v obvodu Karviná bude Kazík']);
  });
});

describe('iDNES guid', () => {
  it('uses the article URL as the key (the feed\'s <guid> is only an id) and drops the tracking fragment', () => {
    for (const r of toRows(source('idnes'), parseRss(fixture('news-idnes.xml')))) {
      assert.match(r.guid, /^https:\/\/www\.idnes\.cz\//);
      assert.ok(!r.guid.includes('#') && !r.guid.includes('utm_'));
    }
  });
});

describe('scope', () => {
  const item = (title: string, summary = '') => ({ title, summary, guid: 'https://x.cz/a', publishedAt: '', categories: [] });

  it('tells the city from its surroundings', () => {
    assert.equal(scopeOf(item('V Karviné zvítězilo hnutí Žijeme pro Karvinou')), 'karvina');
    assert.equal(scopeOf(item('Karvinská spondylochirurgie pomáhá')), 'karvina');
    assert.equal(scopeOf(item('Karvinští fotbalisté ovládli souboj')), 'karvina');
    assert.equal(scopeOf(item('Rozložená škola v Doubravě potopila vládnoucí uskupení')), 'karvina');
    assert.equal(scopeOf(item('Orlová má cenu elektřiny zajištěnou')), 'okoli');
    assert.equal(scopeOf(item('Vítěz voleb v Těrlicku míří do opozice')), 'okoli');
  });

  it('does not take the region Karvinsko for the city', () => {
    assert.equal(scopeOf(item('Rozloučili jsme se na Karvinsku a v Moravskoslezském kraji')), 'okoli');
    assert.equal(scopeOf(item('Opět nízká účast na Karvinsku', 'Podle sčítání volilo 8 procent.')), 'okoli');
  });

  it('is fixed for the sources that only cover the city', () => {
    const polar = toRows(source('polar'), parseRss(fixture('news-polar.xml')));
    const city = toRows(source('mesto-karvina'), parseRss(fixture('news-karvina-cz.xml')));
    assert.ok([...polar, ...city].every((r) => r.scope === 'karvina'));
  });
});

const article = (over: Partial<NewsItem>): NewsItem => ({
  id: over.title ?? 'x',
  title: 'Titulek',
  url: 'https://example.com/a',
  publishedAt: '2026-10-17T10:00:00Z',
  source: 'denik',
  sourceLabel: 'Karvinský a havířovský deník',
  category: 'ostatni',
  scope: 'karvina',
  updatedAt: '2026-10-17T10:00:00Z',
  ...over,
});

describe('news filters', () => {
  const today = '2026-10-17';
  const list = [
    article({ title: 'Senát: Kazík vyhrál', category: 'politika' }),
    article({ title: 'Uzavírka Fryštátské', category: 'doprava', source: 'polar', sourceLabel: 'Polar', publishedAt: '2026-10-16T08:00:00Z' }),
    article({ title: 'Orlová nakoupila elektřinu', category: 'ekonomika', scope: 'okoli', publishedAt: '2026-10-10T08:00:00Z' }),
  ];
  const titles = (f: Partial<typeof NO_NEWS_FILTERS>) =>
    applyNewsFilters(list, { ...NO_NEWS_FILTERS, ...f }, today).map((n) => n.title);

  it('hides the surroundings until asked for', () => {
    assert.deepEqual(titles({}), ['Senát: Kazík vyhrál', 'Uzavírka Fryštátské']);
    assert.equal(titles({ nearby: true }).length, 3);
  });

  it('filters by topic, source, date and diacritic-insensitive search', () => {
    assert.deepEqual(titles({ category: ['doprava'] }), ['Uzavírka Fryštátské']);
    assert.deepEqual(titles({ source: ['polar'] }), ['Uzavírka Fryštátské']);
    assert.deepEqual(titles({ category: ['doprava', 'politika'] }), ['Senát: Kazík vyhrál', 'Uzavírka Fryštátské']);
    assert.deepEqual(titles({ dateRange: 'dnes' }), ['Senát: Kazík vyhrál']);
    assert.deepEqual(titles({ dateRange: 'vcera' }), ['Uzavírka Fryštátské']);
    assert.deepEqual(titles({ dateRange: 'tyden', nearby: true }), ['Senát: Kazík vyhrál', 'Uzavírka Fryštátské']);
    assert.deepEqual(titles({ search: 'fRystatske' }), ['Uzavírka Fryštátské']);
    assert.deepEqual(titles({ search: 'politika' }), ['Senát: Kazík vyhrál']);
  });

  it('round-trips through the URL and ignores unknown values', () => {
    const f = { search: 'senát', category: ['politika', 'doprava'] as NewsCategory[], source: ['polar', 'denik'], dateRange: 'vcera' as const, nearby: true };
    assert.deepEqual(newsFiltersFromParams(newsFiltersToParams(f)), f);
    assert.deepEqual(newsFiltersToParams(NO_NEWS_FILTERS), {});
    assert.deepEqual(newsFiltersFromParams({ kategorie: 'nesmysl', datum: 'minuly-rok', okoli: '0' }), NO_NEWS_FILTERS);
  });
});

describe('news topics', () => {
  const a = (title: string, summary: string | null = null) => ({ title, summary, source_label: 'Test' });

  it('has a keyword fallback', () => {
    assert.equal(heuristicCategory(a('SPD soudu podala návrh na přepočítání volebních hlasů')), 'politika');
    assert.equal(heuristicCategory(a('Hasiči zasahovali u požáru haly')), 'krimi');
    assert.equal(heuristicCategory(a('Uzavírka silnice a objížďka')), 'doprava');
    assert.equal(heuristicCategory(a('Něco úplně jiného')), 'ostatni');
  });

  describe('with Jev', () => {
    const restoreEnv = saveEnv(['OPENROUTER_API_KEY']);
    let restore: (() => void) | undefined;
    before(() => {
      process.env.OPENROUTER_API_KEY = 'test-key';
    });
    afterEach(() => restore?.());
    after(restoreEnv);

    const answer = (choice: string, confidence: number) =>
      jsonResponse({ answers: { category: { type: 'choice', choice, confidence } }, usage: { input_tokens: 300, output_tokens: 5 } });

    it('takes the topic Jev is sure about', async () => {
      restore = mockFetch(() => answer('sport', 0.9)).restore;
      assert.deepEqual(await classifyNews([a('Něco úplně jiného')]), ['sport']);
    });

    it('prefers the keywords over a torn Jev answer, but not when the keywords found nothing', async () => {
      restore = mockFetch(() => answer('kultura', 0.3)).restore;
      assert.deepEqual(
        await classifyNews([a('Uzavírka silnice a objížďka'), a('Něco úplně jiného')]),
        ['doprava', 'kultura'],
      );
    });

    it('falls back to the keywords when the API fails', async () => {
      restore = mockFetch(() => jsonResponse({ error: 'nope' }, 500)).restore;
      assert.deepEqual(await classifyNews([a('Hasiči zasahovali u požáru')]), ['krimi']);
    });
  });
});
