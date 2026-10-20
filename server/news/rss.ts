import * as cheerio from 'cheerio';

export type RssItem = {
  title: string;
  /** Perex as plain text. */
  summary: string;
  /** Canonical article URL without tracking parameters. */
  guid: string;
  /** Instant in ISO form. */
  publishedAt: string;
  imageUrl?: string;
  categories: string[];
};

const SUMMARY_MAX = 400;

function squash(s: string): string {
  return s.replace(/[\s ]+/g, ' ').trim();
}

/** Plain text of a feed field that may hold HTML (the city feed wraps its perex in CDATA with `&nbsp;`). */
function plainText(s: string): string {
  return squash(cheerio.load(`<div>${s}</div>`).text());
}

function cut(s: string): string {
  if (s.length <= SUMMARY_MAX) return s;
  return `${s.slice(0, SUMMARY_MAX).replace(/\s+\S*$/, '')}…`;
}

function httpUrl(s: string | undefined): URL | undefined {
  if (!s) return undefined;
  try {
    const u = new URL(s.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : undefined;
  } catch {
    return undefined;
  }
}

/** Both feeds put the clean URL in `<guid>`; `<link>` carries `utm_*` or `?source=rss`, which is dropped here. */
function canonicalUrl(u: URL): string {
  const clean = new URL(u.href);
  clean.hash = '';
  clean.search = '';
  return clean.href;
}

/** The first `<img src>` inside a feed field that holds HTML (Deník N puts its picture there). */
function firstImage(html: string): string | undefined {
  return cheerio.load(`<div>${html}</div>`)('img').first().attr('src');
}

/** Items of an RSS 2.0 feed. Entries without a title, a usable URL or a valid date are skipped. */
export function parseRss(xml: string): RssItem[] {
  const $ = cheerio.load(xml, { xml: true });
  const items: RssItem[] = [];

  $('item').each((_, el) => {
    const item = $(el);
    const title = squash(item.children('title').text());
    const guid = item.children('guid');
    // A guid that says it is not a permalink is only an id (Deník N: "?p=123", HN: a hash, iDNES: "A261016_…").
    const guidIsUrl = guid.attr('isPermaLink')?.toLowerCase() !== 'false';
    const url =
      (guidIsUrl ? httpUrl(guid.text()) : undefined) ?? httpUrl(item.children('link').text()) ?? httpUrl(guid.text());
    const published = new Date(item.children('pubDate').text().trim());
    if (!title || !url || Number.isNaN(published.getTime())) return;
    const articleUrl = canonicalUrl(url);
    // A bare address ("https://denikn.cz/") is a site, not an article, and would make every item the same row.
    if (new URL(articleUrl).pathname === '/') return;

    const image = httpUrl(
      item.children('enclosure').attr('url') ||
        item.children('media\\:content').attr('url') ||
        item.children('image\\:image').children('image\\:url').text().trim() ||
        firstImage(item.children('description').text()),
    );

    items.push({
      title,
      summary: cut(plainText(item.children('description').text())),
      guid: articleUrl,
      publishedAt: published.toISOString(),
      imageUrl: image?.href,
      categories: item
        .children('category')
        .map((__, c) => squash($(c).text()))
        .get()
        .filter(Boolean),
    });
  });

  return items;
}
