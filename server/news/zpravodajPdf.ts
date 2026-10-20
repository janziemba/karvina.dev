import type { AdminClient } from '../lib/supabase';
import { fetchWithTimeout } from '../lib/http';
import { readTeasers, renderCover } from './zpravodajCover';
import type { NewsRow } from './sources';

/**
 * karvina.cz serves its PDFs as attachments, which a browser can only download. So the scraper keeps a copy of
 * each issue in this public bucket (created on first use), whose files the browser shows inline. Next to the PDF
 * it keeps what is read from the issue's first page: a picture of it (the card's image) and the headlines printed
 * on it (the card's text), so a normal run never has to open a PDF again.
 */
export const ZPRAVODAJ_BUCKET = 'zpravodaj';
const PDF_TYPE = 'application/pdf';
const COVER_TYPE = 'image/jpeg';
/** Exactly this string, without a charset: Supabase compares it with the bucket's list of allowed types. */
const TEXT_TYPE = 'application/json';
/** The bucket was first created for PDFs only; the covers and the headlines need the other two as well. */
const BUCKET_TYPES = [PDF_TYPE, COVER_TYPE, TEXT_TYPE];

const DOWNLOAD_TIMEOUT_MS = 60_000;
/** Issues are 4–7 MB; anything far beyond that is not an issue. */
const MAX_PDF_BYTES = 40 * 1024 * 1024;
const PDF_SIGNATURE = Buffer.from('%PDF-');
/** The PDF link of an issue as the collector reads it, e.g. `https://karvina.cz/file/11044/download/`. */
const CITY_PDF = /\/file\/(\d+)\/download\/?$/;

type Storage = AdminClient['storage'];
type Bucket = ReturnType<Storage['from']>;
type Failure = { key: string; message: string };

/** What is read from an issue's first page; replaceable so tests need not load pdf.js. */
export type FirstPageReader = {
  renderCover: (pdf: Buffer) => Promise<Buffer>;
  readTeasers: (pdf: Buffer) => Promise<string[]>;
};

export type StoreResult = {
  /** PDFs copied to the bucket now. */
  stored: number;
  /** PDFs already in the bucket from an earlier run. */
  present: number;
  /** Covers rendered and stored now. */
  covers: number;
  /** Headline lists read and stored now. */
  texts: number;
  /** PDFs not copied; the row keeps the city's link, which still works (as a download), and the next run tries again. */
  failures: Failure[];
  /** Covers not made; the row keeps the city's small picture and the next run tries again. */
  coverFailures: Failure[];
  /** Headlines not read; the row has no text and the next run tries again. */
  textFailures: Failure[];
};

/**
 * Object name of an issue without the extension: the page's slug plus the city's file id, e.g.
 * `karvinsky-zpravodaj-rijen-2026-11044`. Readable in a PDF viewer's tab, and a corrected PDF (a new file id)
 * becomes a new object, with a cover and headlines of its own.
 */
function objectBase(row: Pick<NewsRow, 'guid' | 'url'>): string | null {
  const id = CITY_PDF.exec(row.url)?.[1];
  const slug = new URL(row.guid).pathname.split('/').filter(Boolean).pop()?.toLowerCase().replace(/[^a-z0-9-]/g, '');
  return id && slug ? `${slug}-${id}` : null;
}

export function pdfObjectKey(row: Pick<NewsRow, 'guid' | 'url'>): string | null {
  const base = objectBase(row);
  return base && `${base}.pdf`;
}

export function coverObjectKey(row: Pick<NewsRow, 'guid' | 'url'>): string | null {
  const base = objectBase(row);
  return base && `${base}.jpg`;
}

/** The headlines, as a JSON list. A file rather than a database column, so a run can tell "not read yet" from "read". */
export function textObjectKey(row: Pick<NewsRow, 'guid' | 'url'>): string | null {
  const base = objectBase(row);
  return base && `${base}.json`;
}

async function ensureBucket(storage: Storage): Promise<void> {
  const options = { public: true, allowedMimeTypes: BUCKET_TYPES };
  const { data, error } = await storage.getBucket(ZPRAVODAJ_BUCKET);
  if (error) {
    if (!/not found/i.test(error.message)) throw new Error(`Cannot read the ${ZPRAVODAJ_BUCKET} bucket: ${error.message}`);
    const created = await storage.createBucket(ZPRAVODAJ_BUCKET, options);
    if (created.error) throw new Error(`Cannot create the ${ZPRAVODAJ_BUCKET} bucket: ${created.error.message}`);
    return;
  }
  // A bucket made before the covers existed only accepts PDFs; one without a list accepts anything.
  const allowed = data.allowed_mime_types;
  if (allowed && !BUCKET_TYPES.every((type) => allowed.includes(type))) {
    const updated = await storage.updateBucket(ZPRAVODAJ_BUCKET, options);
    if (updated.error) throw new Error(`Cannot update the ${ZPRAVODAJ_BUCKET} bucket: ${updated.error.message}`);
  }
}

async function downloadPdf(url: string): Promise<Buffer> {
  const res = await fetchWithTimeout(url, DOWNLOAD_TIMEOUT_MS);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // An unknown file id is answered with a redirect to an HTML page, which fetch follows to a 200.
  const type = res.headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith(PDF_TYPE)) throw new Error(`not a PDF (${type || 'no content type'})`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_PDF_BYTES) throw new Error(`too large (${body.length} bytes)`);
  if (!body.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) throw new Error('not a PDF (wrong file signature)');
  return body;
}

async function upload(bucket: Bucket, key: string, body: Buffer, contentType: string): Promise<void> {
  // The content type must be given: storage-js would otherwise send text/plain and the browser would not show it.
  const { error } = await bucket.upload(key, body, { contentType, upsert: true });
  if (error) throw new Error(error.message);
}

async function download(bucket: Bucket, key: string): Promise<Buffer> {
  const { data, error } = await bucket.download(key);
  if (error) throw new Error(`cannot read ${key}: ${error.message}`);
  return Buffer.from(await data.arrayBuffer());
}

/** The headlines stored for an issue, or null when the file is not a list of strings (it is then made again). */
async function readStoredTeasers(bucket: Bucket, key: string): Promise<string[] | null> {
  try {
    const parsed: unknown = JSON.parse((await download(bucket, key)).toString('utf8'));
    return Array.isArray(parsed) && parsed.every((line) => typeof line === 'string') ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Makes sure every issue's PDF, cover and headlines are in the bucket and points the row at them: `url` at the PDF
 * copy, `image_url` at the cover and `summary` at the headlines (one per line). Only what is missing is fetched or
 * made, so a normal hourly run costs one listing and a few small files. An issue whose PDF cannot be copied keeps
 * the city's URL; one whose cover cannot be made keeps the city's small picture and one whose headlines cannot be
 * read has no text, while its `url` still moves to the PDF copy. Throws only when the bucket itself cannot be
 * used; the rows are then left untouched.
 */
export async function storeIssuePdfs(
  storage: Storage,
  rows: NewsRow[],
  reader: FirstPageReader = { renderCover, readTeasers },
): Promise<StoreResult> {
  const result: StoreResult = { stored: 0, present: 0, covers: 0, texts: 0, failures: [], coverFailures: [], textFailures: [] };
  const issues = rows.flatMap((row) => {
    const pdfKey = pdfObjectKey(row);
    const coverKey = coverObjectKey(row);
    const textKey = textObjectKey(row);
    return pdfKey && coverKey && textKey ? [{ row, pdfKey, coverKey, textKey }] : [];
  });
  if (issues.length === 0) return result;

  await ensureBucket(storage);
  const bucket = storage.from(ZPRAVODAJ_BUCKET);
  const listed = await bucket.list('', { limit: 1000 });
  if (listed.error) throw new Error(`Cannot list the ${ZPRAVODAJ_BUCKET} bucket: ${listed.error.message}`);
  const inBucket = new Set(listed.data.map((file) => file.name));

  for (const { row, pdfKey, coverKey, textKey } of issues) {
    // Bytes of the PDF, once we have them: a new issue is downloaded a single time for all three uses.
    let pdf: Buffer | undefined;
    const pdfBytes = async () => (pdf ??= await download(bucket, pdfKey));
    const cityUrl = row.url;

    try {
      if (inBucket.has(pdfKey)) {
        result.present++;
      } else {
        pdf = await downloadPdf(cityUrl);
        await upload(bucket, pdfKey, pdf, PDF_TYPE);
        result.stored++;
      }
      row.url = bucket.getPublicUrl(pdfKey).data.publicUrl;
    } catch (e) {
      result.failures.push({ key: pdfKey, message: e instanceof Error ? e.message : String(e) });
      continue; // nothing to read a cover or headlines from, and the PDF failure is already reported
    }

    try {
      if (!inBucket.has(coverKey)) {
        await upload(bucket, coverKey, await reader.renderCover(await pdfBytes()), COVER_TYPE);
        result.covers++;
      }
      row.image_url = bucket.getPublicUrl(coverKey).data.publicUrl;
    } catch (e) {
      result.coverFailures.push({ key: coverKey, message: e instanceof Error ? e.message : String(e) });
    }

    try {
      let teasers = inBucket.has(textKey) ? await readStoredTeasers(bucket, textKey) : null;
      if (!teasers) {
        teasers = await reader.readTeasers(await pdfBytes());
        // Stored even when empty: that is how the next run knows the cover was read and has no headlines.
        await upload(bucket, textKey, Buffer.from(JSON.stringify(teasers)), TEXT_TYPE);
        result.texts++;
      }
      row.summary = teasers.join('\n') || null;
    } catch (e) {
      result.textFailures.push({ key: textKey, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return result;
}
