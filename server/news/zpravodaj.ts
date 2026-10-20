import * as cheerio from 'cheerio';
import { ZPRAVODAJ_ISSUES, ZPRAVODAJ_LABEL, ZPRAVODAJ_SOURCE } from '../../lib/zpravodaj';
import { mapWithConcurrency } from '../lib/concurrency';
import { fetchText } from '../lib/http';
import { toIsoUtcNoon } from '../lib/normalize';
import type { NewsCollection, NewsRow } from './sources';

/**
 * The city's page for Karvinský zpravodaj. It is not an RSS feed: the list gives each issue's name, date and
 * cover, and the PDF itself is linked only from the issue's own page.
 */
const LIST_URL = 'https://karvina.cz/deje-se/karvinsky-zpravodaj';
const DATE_RE = /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/;
/** The PDF link of an issue page, e.g. `/file/11044/download/`. */
const PDF_LINK = 'a[href*="/file/"][href$="/download/"]';
const DETAIL_CONCURRENCY = 3;

export type Issue = {
  title: string;
  /** The issue's page, which carries the PDF link. */
  pageUrl: string;
  imageUrl?: string;
  /** ISO timestamp at noon UTC of the day the issue is dated. */
  publishedAt: string;
};

/** Issues on the list page, in page order. */
export function parseIssueList(html: string): Issue[] {
  const $ = cheerio.load(html);
  const issues: Issue[] = [];
  $('.item-notification').each((_, el) => {
    const link = $(el).find('.notification-head a').first();
    const href = link.attr('href');
    const title = link.text().replace(/\s+/g, ' ').trim();
    // `\s` also matches the non-breaking spaces in "1.&nbsp;10.&nbsp;2026".
    const date = DATE_RE.exec($(el).find('.notification-custom').text());
    if (!href || !title || !date) return;
    const image = $(el).find('img').first().attr('src');
    issues.push({
      title,
      pageUrl: new URL(href, LIST_URL).href,
      imageUrl: image ? new URL(image, LIST_URL).href : undefined,
      publishedAt: toIsoUtcNoon(Number(date[3]), Number(date[2]), Number(date[1])),
    });
  });
  return issues;
}

/** Absolute URL of the PDF an issue page links to, if it links one. */
export function parseIssuePdf(html: string, pageUrl: string): string | undefined {
  const href = cheerio.load(html)(PDF_LINK).first().attr('href');
  return href ? new URL(href, pageUrl).href : undefined;
}

/**
 * The newest issues as `news` rows whose `url` is the PDF. An issue whose page has no PDF yet (or cannot be
 * read) is left out and picked up by a later run. Never throws: a failure comes back as an error entry so
 * the feeds are still stored.
 */
export async function collectZpravodaj(limit = ZPRAVODAJ_ISSUES): Promise<NewsCollection> {
  const attempted = [ZPRAVODAJ_SOURCE];
  try {
    const issues = parseIssueList(await fetchText(LIST_URL))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, limit);
    if (issues.length === 0) throw new Error('the issue list is empty');

    const rows = (
      await mapWithConcurrency(issues, DETAIL_CONCURRENCY, async (issue): Promise<NewsRow | null> => {
        const pdf = await fetchText(issue.pageUrl).then((html) => parseIssuePdf(html, issue.pageUrl), () => undefined);
        if (!pdf) return null;
        return {
          guid: issue.pageUrl,
          title: issue.title,
          summary: null,
          image_url: issue.imageUrl ?? null,
          url: pdf,
          published_at: issue.publishedAt,
          source: ZPRAVODAJ_SOURCE,
          source_label: ZPRAVODAJ_LABEL,
          scope: 'karvina',
          // The magazine is always the city's own: no need to ask the classifier.
          category: 'mesto',
        };
      })
    ).filter((row): row is NewsRow => row !== null);
    if (rows.length === 0) throw new Error(`none of the ${issues.length} newest issues links a PDF`);

    return { rows, errors: [], attempted };
  } catch (e) {
    return { rows: [], errors: [{ source: ZPRAVODAJ_SOURCE, message: e instanceof Error ? e.message : String(e) }], attempted };
  }
}
