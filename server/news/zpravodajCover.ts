import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** Width of the stored cover; the card shows it at most about 160 px wide, so this is sharp on a 3x screen. */
const COVER_WIDTH_PX = 600;
const JPEG_QUALITY = 82;

/**
 * Runs `use` on the first page of a PDF.
 *
 * pdf.js and the canvas are loaded here and not at the top of the module, so a binary that cannot load on some
 * machine fails only this call (the issue keeps what it has) and never the whole news scrape.
 */
async function withFirstPage<T>(pdf: Buffer, use: (page: PDFPageProxy) => Promise<T>): Promise<T> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
  try {
    return await use(await (await task.promise).getPage(1));
  } finally {
    await task.destroy();
  }
}

/**
 * First page of a PDF as a JPEG: an issue's cover, which is sharper and more telling than the city's small
 * mock-up photo. Pure JavaScript apart from the prebuilt canvas binary.
 */
export async function renderCover(pdf: Buffer): Promise<Buffer> {
  const { createCanvas } = await import('@napi-rs/canvas');
  return withFirstPage(pdf, async (page) => {
    const viewport = page.getViewport({ scale: COVER_WIDTH_PX / page.getViewport({ scale: 1 }).width });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({
      canvasContext: canvas.getContext('2d') as unknown as CanvasRenderingContext2D,
      canvas: canvas as unknown as HTMLCanvasElement,
      viewport,
      // A JPEG has no transparency; unpainted parts of the page would come out black.
      background: '#ffffff',
    }).promise;
    return canvas.toBuffer('image/jpeg', JPEG_QUALITY);
  });
}

/** A piece of text on the page: where it starts and how wide it is (PDF points, y counted from the bottom), and its font size. */
export type TextRun = { str: string; x: number; y: number; width: number; size: number };

/** The headlines sit below the photo, in the bottom part of the page. */
const HEADLINE_AREA = 0.4;
/** Headlines are 16–18 pt, the kickers below them ("ROZHOVOR S …") 9 pt, the page numbers above them 24 pt. */
const HEADLINE_SIZES = { min: 12, max: 22 };
/** A run belongs to a column when it starts at most this far (pt) left of the column's page number. */
const COLUMN_TOLERANCE = 5;
/** Runs whose baselines differ by less than this (pt) are on the same line. */
const LINE_TOLERANCE = 2;
/** More than a headline: something else on the page was caught, so the column is not used. */
const MAX_HEADLINE_CHARS = 160;

/** Reading order: top line first, and left to right within a line. */
function readingOrder(a: TextRun, b: TextRun): number {
  return Math.abs(a.y - b.y) > LINE_TOLERANCE ? b.y - a.y : a.x - b.x;
}

/**
 * Joins runs into text. A line can arrive as several runs ("Je z" and "čeho vybírat."), so a space goes between
 * two runs of a line only where there is a gap, and a new line always starts a new word.
 */
function joinRuns(runs: TextRun[]): string {
  let text = '';
  runs.forEach((run, i) => {
    const prev = runs[i - 1];
    const sameLine = prev && Math.abs(prev.y - run.y) <= LINE_TOLERANCE;
    const glued = sameLine && run.x - (prev.x + prev.width) < run.size * 0.1;
    text += (i === 0 || glued ? '' : ' ') + run.str.trim();
  });
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The headlines printed under the photo on the cover of Karvinský zpravodaj, one per column, left to right. The
 * cover has three columns, each with a page number, a headline and a small kicker ("ROZHOVOR S …"). The large
 * page numbers locate the columns; only the headline text below each is returned, told apart from the kickers by
 * font size. The masthead and the month are left out by their place at the top of the page. Returns nothing
 * unless at least two columns have a headline, so a changed cover gives no text rather than wrong text.
 */
export function teasersFromRuns(runs: TextRun[], pageHeight: number): string[] {
  const bottom = runs.filter((r) => r.str.trim() && r.y < pageHeight * HEADLINE_AREA);
  const anchors = bottom
    .filter((r) => r.size > HEADLINE_SIZES.max && /^\d{1,3}$/.test(r.str.trim()))
    .sort((a, b) => a.x - b.x);
  const headlineRuns = bottom.filter((r) => r.size >= HEADLINE_SIZES.min && r.size <= HEADLINE_SIZES.max);

  const headlines = anchors
    .map((anchor, i) => {
      const right = anchors[i + 1]?.x ?? Infinity;
      return joinRuns(
        headlineRuns
          .filter((r) => r.y < anchor.y && r.x >= anchor.x - COLUMN_TOLERANCE && r.x < right - COLUMN_TOLERANCE)
          .sort(readingOrder),
      );
    })
    .filter((text) => text && text.length <= MAX_HEADLINE_CHARS);
  return headlines.length >= 2 ? headlines : [];
}

/** The headlines on the first page of an issue; empty when the cover is not laid out as expected. */
export async function readTeasers(pdf: Buffer): Promise<string[]> {
  return withFirstPage(pdf, async (page) => {
    const { items } = await page.getTextContent();
    const runs = items.flatMap((item) =>
      'str' in item
        ? [
            {
              str: item.str,
              x: item.transform[4],
              y: item.transform[5],
              width: item.width,
              size: Math.hypot(item.transform[2], item.transform[3]),
            },
          ]
        : [],
    );
    const [, bottom, , top] = page.view;
    return teasersFromRuns(runs, top - bottom);
  });
}
