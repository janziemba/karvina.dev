import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { collectZpravodaj, parseIssueList, parseIssuePdf } from '../server/news/zpravodaj';
import { zpravodajIssueLabel, zpravodajIssueTitle } from '../lib/zpravodaj';
import { mockFetch } from './helpers';

const fixture = (name: string) => readFileSync(join(process.cwd(), 'tests', 'fixtures', name), 'utf8');

// Trimmed copies of the real pages on karvina.cz (October 2026): the three newest issues on the list, and the
// attached PDF of the October issue.
const list = fixture('zpravodaj-list.html');
const detail = fixture('zpravodaj-detail.html');

const OCTOBER = 'https://karvina.cz/deje-se/karvinsky-zpravodaj-rijen-2026';
const SEPTEMBER = 'https://karvina.cz/deje-se/karvinsky-zpravodaj-zari-2026';
const SUMMER = 'https://karvina.cz/deje-se/karvinsky-zpravodaj-leto-2026';
const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });

describe('karvina.cz zpravodaj list parser', () => {
  const issues = parseIssueList(list);

  it('reads every issue on the page', () => {
    assert.deepEqual(issues.map((i) => i.title), [
      'Karvinský zpravodaj říjen 2026',
      'Karvinský zpravodaj září 2026',
      'Karvinský zpravodaj léto 2026',
    ]);
    assert.deepEqual(issues.map((i) => i.pageUrl), [OCTOBER, SEPTEMBER, SUMMER]);
  });

  it('makes the cover an absolute URL', () => {
    assert.equal(issues[0].imageUrl, 'https://karvina.cz/uploads/gallery/detail/19419.jpg');
  });

  it('reads the issue date although its spaces are non-breaking', () => {
    assert.deepEqual(issues.map((i) => i.publishedAt), [
      '2026-10-01T12:00:00.000Z',
      '2026-09-01T12:00:00.000Z',
      '2026-07-03T12:00:00.000Z',
    ]);
  });

  it('finds nothing on a page without issues', () => {
    assert.deepEqual(parseIssueList('<html><body><p>Údržba</p></body></html>'), []);
  });
});

describe('karvina.cz zpravodaj issue page parser', () => {
  it('returns the absolute URL of the attached PDF', () => {
    assert.equal(parseIssuePdf(detail, OCTOBER), 'https://karvina.cz/file/11044/download/');
  });

  it('returns nothing when the page has no PDF', () => {
    assert.equal(parseIssuePdf('<html><body><a href="/deje-se/jine">Jiné</a></body></html>', OCTOBER), undefined);
  });
});

describe('collectZpravodaj', () => {
  let restore: () => void = () => {};
  afterEach(() => restore());

  const pages = (overrides: Record<string, () => Response> = {}) => {
    const routes: Record<string, () => Response> = {
      'https://karvina.cz/deje-se/karvinsky-zpravodaj': () => html(list),
      [OCTOBER]: () => html(detail),
      [SEPTEMBER]: () => html(detail.replace('/file/11044/', '/file/10982/')),
      [SUMMER]: () => html(detail.replace('/file/11044/', '/file/10885/')),
      ...overrides,
    };
    const mock = mockFetch((url) => routes[url]?.() ?? html('', 404));
    restore = mock.restore;
    return mock;
  };

  it('stores each issue as a news row that opens the PDF, newest first in the data', async () => {
    pages();
    const { rows, errors, attempted } = await collectZpravodaj();

    assert.deepEqual(errors, []);
    assert.deepEqual(attempted, ['zpravodaj']);
    assert.deepEqual(rows.map((r) => r.url), [
      'https://karvina.cz/file/11044/download/',
      'https://karvina.cz/file/10982/download/',
      'https://karvina.cz/file/10885/download/',
    ]);
    assert.deepEqual(rows[0], {
      guid: OCTOBER,
      title: 'Karvinský zpravodaj říjen 2026',
      summary: null,
      image_url: 'https://karvina.cz/uploads/gallery/detail/19419.jpg',
      url: 'https://karvina.cz/file/11044/download/',
      published_at: '2026-10-01T12:00:00.000Z',
      source: 'zpravodaj',
      source_label: 'Karvinský zpravodaj',
      scope: 'karvina',
      category: 'mesto',
    });
  });

  it('keeps only the newest issues when asked for fewer', async () => {
    const { calls } = pages();
    const { rows } = await collectZpravodaj(2);
    assert.deepEqual(rows.map((r) => r.guid), [OCTOBER, SEPTEMBER]);
    assert.ok(!calls.some((c) => c.url === SUMMER), 'does not read pages of issues it will not use');
  });

  it('leaves out an issue whose page has no PDF or cannot be read, and keeps the rest', async () => {
    pages({
      [SEPTEMBER]: () => html('<html><body>Číslo se připravuje</body></html>'),
      [SUMMER]: () => html('', 500),
    });
    const { rows, errors } = await collectZpravodaj();
    assert.deepEqual(rows.map((r) => r.guid), [OCTOBER]);
    assert.deepEqual(errors, []);
  });

  it('reports an error instead of throwing when the list cannot be read', async () => {
    pages({ 'https://karvina.cz/deje-se/karvinsky-zpravodaj': () => html('', 503) });
    const { rows, errors } = await collectZpravodaj();
    assert.deepEqual(rows, []);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].source, 'zpravodaj');
    assert.match(errors[0].message, /HTTP 503/);
  });

  it('reports an error when no issue links a PDF, so a changed page does not pass unnoticed', async () => {
    pages({
      [OCTOBER]: () => html('<html></html>'),
      [SEPTEMBER]: () => html('<html></html>'),
      [SUMMER]: () => html('<html></html>'),
    });
    const { rows, errors } = await collectZpravodaj();
    assert.deepEqual(rows, []);
    assert.match(errors[0].message, /links a PDF/);
  });
});

describe('zpravodajIssueLabel', () => {
  it('drops the magazine name and keeps the issue', () => {
    assert.equal(zpravodajIssueLabel('Karvinský zpravodaj říjen 2026'), 'říjen 2026');
    assert.equal(zpravodajIssueLabel('Karvinský zpravodaj Vánoce 2025'), 'Vánoce 2025');
  });

  it('keeps a title that does not start with the magazine name', () => {
    assert.equal(zpravodajIssueLabel('Speciální vydání 2026'), 'Speciální vydání 2026');
    assert.equal(zpravodajIssueLabel('Karvinský zpravodaj'), 'Karvinský zpravodaj');
  });
});

describe('zpravodajIssueTitle', () => {
  it('is the issue alone, capitalised, because the section already says "Karvinský zpravodaj"', () => {
    assert.equal(zpravodajIssueTitle('Karvinský zpravodaj říjen 2026'), 'Říjen 2026');
    assert.equal(zpravodajIssueTitle('Karvinský zpravodaj léto 2026'), 'Léto 2026');
    assert.equal(zpravodajIssueTitle('Karvinský zpravodaj Vánoce 2025'), 'Vánoce 2025');
  });

  it('keeps a title that is only the magazine name, or does not start with it', () => {
    assert.equal(zpravodajIssueTitle('Karvinský zpravodaj'), 'Karvinský zpravodaj');
    assert.equal(zpravodajIssueTitle('Speciální vydání 2026'), 'Speciální vydání 2026');
  });
});
