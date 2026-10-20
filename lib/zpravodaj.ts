/**
 * Karvinský zpravodaj, the city's monthly magazine. Each issue is a row of `news` with this source, whose
 * `url` is the PDF itself; the news page lists them in their own section instead of among the articles.
 */
export const ZPRAVODAJ_SOURCE = 'zpravodaj';
export const ZPRAVODAJ_LABEL = 'Karvinský zpravodaj';

/** How many of the newest issues the scraper keeps up to date and the news page offers. */
export const ZPRAVODAJ_ISSUES = 6;

/** "Karvinský zpravodaj říjen 2026" → "říjen 2026"; the issue's own name for a short label. */
export function zpravodajIssueLabel(title: string): string {
  const rest = title.replace(/^\s*karvinský\s+zpravodaj\s*/i, '').trim();
  return rest || title.trim();
}

/** The same as a title of its own, where the section already says "Karvinský zpravodaj": "Říjen 2026". */
export function zpravodajIssueTitle(title: string): string {
  const label = zpravodajIssueLabel(title);
  return label.charAt(0).toLocaleUpperCase('cs-CZ') + label.slice(1);
}
