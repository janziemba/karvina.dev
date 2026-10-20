import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readTeasers, renderCover, teasersFromRuns, type TextRun } from '../server/news/zpravodajCover';

/** A one-page PDF written by hand, with no cross-reference table (pdf.js rebuilds it). */
function pdfWith(content: string, mediaBox: string, resources = '<< >>'): Buffer {
  return Buffer.from(
    [
      '%PDF-1.4',
      '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
      '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
      `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [${mediaBox}] /Contents 4 0 R /Resources ${resources} >> endobj`,
      `4 0 obj << /Length ${content.length} >> stream`,
      content,
      'endstream endobj',
      'trailer << /Root 1 0 R >>',
      '%%EOF',
    ].join('\n'),
  );
}

describe('renderCover', () => {
  // Unlike most tests, these load the real pdf.js and the native canvas.
  it('renders the first page as a JPEG with the page’s proportions', async () => {
    const jpeg = await renderCover(pdfWith('0.8 0.1 0.1 rg 20 20 160 260 re f', '0 0 200 300'));
    assert.deepEqual([...jpeg.subarray(0, 2)], [0xff, 0xd8], 'starts like a JPEG');

    const { loadImage } = await import('@napi-rs/canvas');
    const image = await loadImage(jpeg);
    assert.equal(image.width, 600);
    assert.equal(image.height, 900, 'a 200 × 300 page stays 2:3');
  });

  it('fails on something that is not a PDF, so the issue keeps its old picture', async () => {
    await assert.rejects(renderCover(Buffer.from('<html>not a pdf</html>')));
  });
});

const PAGE = 842;
const run = (str: string, x: number, y: number, size: number, width = str.length * size * 0.5): TextRun => ({
  str,
  x,
  y,
  size,
  width,
});

/** The cover of October 2026 as pdf.js reports it (positions and sizes copied from the real file), shuffled. */
const OCTOBER_COVER: TextRun[] = [
  run('Karvinský zpravodaj', 61.9, 773.8, 48, 471),
  run('ŘÍJEN 2026', 249.7, 734.2, 24, 96),
  run('15', 391.2, 133.5, 24, 15),
  run('6', 62.4, 133.5, 24, 11),
  run('10', 226.8, 133.5, 24, 17),
  run('HISTORICKÁ KARVINÁ', 391.2, 36.2, 9, 65),
  run('ROZHOVOR S MICHAELEM SIKOROU', 62.4, 36.2, 9, 104),
  run('KARVINSKÉ NOVINKY', 226.8, 36.2, 9, 63),
  run('Darkov se začala', 391.2, 80.4, 18, 143),
  run('Důl Gabriela jako', 62.4, 102.9, 18, 146),
  run('Okolí Slezské', 226.8, 102.9, 18, 110),
  run('srdce kulturního', 62.4, 80.4, 18, 138),
  run('Historie Lázní', 391.2, 102.9, 18, 114),
  run('univerzity se', 226.8, 80.4, 18, 107),
  run('života Karvinska', 62.4, 57.9, 18, 141),
  run('psát před 160 lety', 391.2, 57.9, 18, 146),
  run('promění', 226.8, 57.9, 18, 71),
];

describe('teasersFromRuns', () => {
  it('returns the headline of each column, left to right, without page numbers, kickers, masthead or month', () => {
    assert.deepEqual(teasersFromRuns(OCTOBER_COVER, PAGE), [
      'Důl Gabriela jako srdce kulturního života Karvinska',
      'Okolí Slezské univerzity se promění',
      'Historie Lázní Darkov se začala psát před 160 lety',
    ]);
  });

  it('works on a cover without the masthead as text (the summer issue)', () => {
    const runs = OCTOBER_COVER.filter((r) => r.size !== 48);
    assert.equal(teasersFromRuns(runs, PAGE).length, 3);
  });

  it('puts the runs of one line together, with a space only where there is a gap', () => {
    // September: "Je z" and "čeho vybírat." are separate runs of one line (3.4 pt apart); so are "Kar" and "viná" (touching).
    const runs: TextRun[] = [
      run('6', 62.4, 133.5, 24, 11),
      run('Je z', 62.4, 102.9, 18, 31),
      run('čeho vybírat.', 96.8, 102.9, 18, 109),
      run('Kar', 62.4, 80.4, 18, 30),
      run('viná', 92.4, 80.4, 18, 40),
      run('10', 226.8, 133.5, 24, 17),
      run('Druhý sloupec', 226.8, 102.9, 18, 120),
    ];
    assert.deepEqual(teasersFromRuns(runs, PAGE), ['Je z čeho vybírat. Karviná', 'Druhý sloupec']);
  });

  it('does not take a number inside a headline for a page number', () => {
    const runs = OCTOBER_COVER.filter((r) => r.str !== 'psát před 160 lety').concat(
      run('psát před', 391.2, 57.9, 18, 70),
      run('160', 465, 57.9, 18, 28),
      run('lety', 497, 57.9, 18, 33),
    );
    assert.equal(teasersFromRuns(runs, PAGE)[2], 'Historie Lázní Darkov se začala psát před 160 lety');
  });

  it('gives nothing when fewer than two columns are found, so a changed cover shows no text instead of wrong text', () => {
    const oneColumn = OCTOBER_COVER.filter((r) => r.x < 100 || r.y > 200);
    assert.deepEqual(teasersFromRuns(oneColumn, PAGE), []);
    assert.deepEqual(teasersFromRuns(OCTOBER_COVER.filter((r) => r.size !== 24), PAGE), [], 'no page numbers');
    assert.deepEqual(teasersFromRuns([], PAGE), []);
  });

  it('drops a column that holds far more than a headline', () => {
    const wall = Array.from({ length: 12 }, (_, i) => run('Dlouhý odstavec textu, který není titulek', 62.4, 120 - i * 2.5, 12, 200));
    const runs = [...OCTOBER_COVER.filter((r) => r.x > 100 || r.size === 24), ...wall];
    assert.deepEqual(teasersFromRuns(runs, PAGE), [
      'Okolí Slezské univerzity se promění',
      'Historie Lázní Darkov se začala psát před 160 lety',
    ]);
  });
});

describe('readTeasers', () => {
  it('reads the headlines from a real PDF page with pdf.js', async () => {
    const text = (size: number, x: number, y: number, s: string) => `BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`;
    const content = [
      text(24, 62, 780, 'Masthead'),
      text(24, 62, 130, '6'),
      text(18, 62, 100, 'First column'),
      text(18, 62, 78, 'headline'),
      text(9, 62, 36, 'KICKER ONE'),
      text(24, 226, 130, '10'),
      text(18, 226, 100, 'Second column'),
      text(18, 226, 78, 'headline'),
      text(9, 226, 36, 'KICKER TWO'),
    ].join('\n');
    const pdf = pdfWith(content, '0 0 595 842', '<< /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >>');

    assert.deepEqual(await readTeasers(pdf), ['First column headline', 'Second column headline']);
  });

  it('fails on something that is not a PDF', async () => {
    await assert.rejects(readTeasers(Buffer.from('<html>not a pdf</html>')));
  });
});
