import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { AdminClient } from '../server/lib/supabase';
import type { NewsRow } from '../server/news/sources';
import {
  ZPRAVODAJ_BUCKET,
  coverObjectKey,
  pdfObjectKey,
  storeIssuePdfs,
  textObjectKey,
  type FirstPageReader,
} from '../server/news/zpravodajPdf';
import { mockFetch } from './helpers';

const PUBLIC = 'https://example.supabase.co/storage/v1/object/public/zpravodaj';
const PDF_BYTES = Buffer.from('%PDF-1.7\nnot really a magazine');
const COVER_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const CITY_PICTURE = 'https://karvina.cz/uploads/gallery/detail/19419.jpg';
const ALL_TYPES = ['application/pdf', 'image/jpeg', 'application/json'];
const HEADLINES = ['Důl Gabriela jako srdce kulturního života Karvinska', 'Okolí Slezské univerzity se promění'];

const issue = (slug: string, fileId: number): NewsRow => ({
  guid: `https://karvina.cz/deje-se/${slug}`,
  title: `Karvinský zpravodaj ${slug}`,
  summary: null,
  image_url: CITY_PICTURE,
  url: `https://karvina.cz/file/${fileId}/download/`,
  published_at: '2026-10-01T12:00:00.000Z',
  source: 'zpravodaj',
  source_label: 'Karvinský zpravodaj',
  scope: 'karvina',
  category: 'mesto',
});

const OCTOBER = () => issue('karvinsky-zpravodaj-rijen-2026', 11044);
const SEPTEMBER = () => issue('karvinsky-zpravodaj-zari-2026', 10982);
const OCTOBER_PDF = 'karvinsky-zpravodaj-rijen-2026-11044.pdf';
const OCTOBER_COVER = 'karvinsky-zpravodaj-rijen-2026-11044.jpg';
const OCTOBER_TEXT = 'karvinsky-zpravodaj-rijen-2026-11044.json';
const SEPTEMBER_PDF = 'karvinsky-zpravodaj-zari-2026-10982.pdf';
const SEPTEMBER_COVER = 'karvinsky-zpravodaj-zari-2026-10982.jpg';
const SEPTEMBER_TEXT = 'karvinsky-zpravodaj-zari-2026-10982.json';

type Upload = { key: string; body: Buffer; options: { contentType?: string; upsert?: boolean } };

/**
 * Just enough of Supabase Storage for `storeIssuePdfs`. `allowedTypes: undefined` is a bucket without a type list;
 * `files` maps names of stored headline lists to their content.
 */
function fakeStorage({
  bucket = true,
  allowedTypes = ALL_TYPES as string[] | undefined,
  existing = [] as string[],
  files = {} as Record<string, string>,
  uploadFails = [] as string[],
  listError,
}: {
  bucket?: boolean;
  allowedTypes?: string[] | undefined;
  existing?: string[];
  files?: Record<string, string>;
  uploadFails?: string[];
  listError?: string;
} = {}) {
  const created: { id: string; options: unknown }[] = [];
  const updated: { id: string; options: unknown }[] = [];
  const downloaded: string[] = [];
  const uploads: Upload[] = [];
  const storage = {
    getBucket: async () =>
      bucket
        ? { data: { id: ZPRAVODAJ_BUCKET, allowed_mime_types: allowedTypes }, error: null }
        : { data: null, error: { message: 'Bucket not found' } },
    createBucket: async (id: string, options: unknown) => {
      created.push({ id, options });
      return { data: { name: id }, error: null };
    },
    updateBucket: async (id: string, options: unknown) => {
      updated.push({ id, options });
      return { data: { message: 'Successfully updated' }, error: null };
    },
    from: (name: string) => ({
      list: async () =>
        listError ? { data: null, error: { message: listError } } : { data: existing.map((n) => ({ name: n })), error: null },
      download: async (key: string) => {
        downloaded.push(key);
        return { data: new Blob([key in files ? files[key] : PDF_BYTES]), error: null };
      },
      upload: async (key: string, body: Buffer, options: Upload['options']) => {
        if (uploadFails.includes(key)) return { data: null, error: { message: 'quota exceeded' } };
        uploads.push({ key, body, options });
        return { data: { path: key }, error: null };
      },
      getPublicUrl: (key: string) => ({ data: { publicUrl: `${PUBLIC.replace('/zpravodaj', '')}/${name}/${key}` } }),
    }),
  };
  return { storage: storage as unknown as AdminClient['storage'], created, updated, downloaded, uploads };
}

/** A reader that records what it was given instead of loading pdf.js; either part can be made to fail. */
function fakeReader({
  coverFails,
  textFails,
  headlines = HEADLINES,
}: { coverFails?: string; textFails?: string; headlines?: string[] } = {}) {
  const rendered: Buffer[] = [];
  const read: Buffer[] = [];
  const reader: FirstPageReader = {
    renderCover: async (pdf) => {
      rendered.push(pdf);
      if (coverFails) throw new Error(coverFails);
      return COVER_BYTES;
    },
    readTeasers: async (pdf) => {
      read.push(pdf);
      if (textFails) throw new Error(textFails);
      return headlines;
    },
  };
  return { reader, rendered, read };
}

const pdf = (body: BodyInit = PDF_BYTES, type = 'application/pdf') =>
  new Response(body, { status: 200, headers: { 'content-type': type } });

const nothing = { stored: 0, present: 0, covers: 0, texts: 0, failures: [], coverFailures: [], textFailures: [] };

describe('object keys', () => {
  it('join the issue page slug and the city file id, one key per file', () => {
    assert.equal(pdfObjectKey(OCTOBER()), OCTOBER_PDF);
    assert.equal(coverObjectKey(OCTOBER()), OCTOBER_COVER);
    assert.equal(textObjectKey(OCTOBER()), OCTOBER_TEXT);
  });

  it('are missing for a URL that is not a city file download', () => {
    assert.equal(pdfObjectKey({ ...OCTOBER(), url: `${PUBLIC}/${OCTOBER_PDF}` }), null);
    assert.equal(coverObjectKey({ ...OCTOBER(), url: 'https://karvina.cz/file/11044/' }), null);
    assert.equal(textObjectKey({ ...OCTOBER(), url: 'https://karvina.cz/file/11044/' }), null);
  });
});

describe('storeIssuePdfs', () => {
  let restore: () => void = () => {};
  afterEach(() => restore());

  const serve = (handler: (url: string) => Response) => {
    const mock = mockFetch((url) => handler(url));
    restore = mock.restore;
    return mock;
  };

  it('copies a new issue, and makes its cover and headlines from that same download', async () => {
    const { calls } = serve(() => pdf());
    const { storage, uploads, downloaded } = fakeStorage();
    const { reader, rendered, read } = fakeReader();
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], reader);

    assert.deepEqual(result, { ...nothing, stored: 1, covers: 1, texts: 1 });
    assert.deepEqual(calls.map((c) => c.url), ['https://karvina.cz/file/11044/download/'], 'one city request serves all three');
    assert.deepEqual(downloaded, [], 'and nothing is read back from the bucket');
    assert.deepEqual(uploads.map((u) => u.key), [OCTOBER_PDF, OCTOBER_COVER, OCTOBER_TEXT]);
    assert.deepEqual(uploads[0].body, PDF_BYTES);
    assert.equal(uploads[0].options.contentType, 'application/pdf', 'the content type decides whether the browser shows it');
    assert.deepEqual(uploads[1].body, COVER_BYTES);
    assert.equal(uploads[1].options.contentType, 'image/jpeg');
    assert.deepEqual(JSON.parse(uploads[2].body.toString('utf8')), HEADLINES);
    assert.equal(uploads[2].options.contentType, 'application/json', 'exactly this type, as the bucket lists it');
    assert.deepEqual(rendered, [PDF_BYTES]);
    assert.deepEqual(read, [PDF_BYTES]);
    assert.equal(row.url, `${PUBLIC}/${OCTOBER_PDF}`);
    assert.equal(row.image_url, `${PUBLIC}/${OCTOBER_COVER}`);
    assert.equal(row.summary, HEADLINES.join('\n'));
  });

  it('opens nothing for an issue that is entirely stored, and reads only the small headline file', async () => {
    const { calls } = serve(() => pdf());
    const { storage, uploads, downloaded } = fakeStorage({
      existing: [OCTOBER_PDF, OCTOBER_COVER, OCTOBER_TEXT],
      files: { [OCTOBER_TEXT]: JSON.stringify(HEADLINES) },
    });
    const { reader, rendered, read } = fakeReader();
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], reader);

    assert.deepEqual(result, { ...nothing, present: 1 });
    assert.equal(calls.length, 0);
    assert.equal(uploads.length, 0);
    assert.deepEqual(downloaded, [OCTOBER_TEXT], 'not the PDF');
    assert.equal(rendered.length + read.length, 0);
    assert.equal(row.url, `${PUBLIC}/${OCTOBER_PDF}`);
    assert.equal(row.image_url, `${PUBLIC}/${OCTOBER_COVER}`);
    assert.equal(row.summary, HEADLINES.join('\n'));
  });

  it('opens our copy of the PDF once, not the city’s, when both cover and headlines are missing', async () => {
    const { calls } = serve(() => pdf());
    const { storage, uploads, downloaded } = fakeStorage({ existing: [OCTOBER_PDF] });
    const { reader, rendered, read } = fakeReader();
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], reader);

    assert.deepEqual(result, { ...nothing, present: 1, covers: 1, texts: 1 });
    assert.equal(calls.length, 0, 'the city is not asked again');
    assert.deepEqual(downloaded, [OCTOBER_PDF], 'read back a single time for both');
    assert.deepEqual(rendered, [PDF_BYTES]);
    assert.deepEqual(read, [PDF_BYTES]);
    assert.deepEqual(uploads.map((u) => u.key), [OCTOBER_COVER, OCTOBER_TEXT]);
    assert.equal(row.summary, HEADLINES.join('\n'));
  });

  it('remembers a cover without headlines, so it is not opened again every hour', async () => {
    serve(() => pdf());
    const first = fakeStorage();
    const row = OCTOBER();

    await storeIssuePdfs(first.storage, [row], fakeReader({ headlines: [] }).reader);

    assert.equal(first.uploads.find((u) => u.key === OCTOBER_TEXT)?.body.toString('utf8'), '[]', 'a file, never an empty one');
    assert.equal(row.summary, null);

    // The next run finds that file and does not open the PDF.
    const next = fakeStorage({ existing: [OCTOBER_PDF, OCTOBER_COVER, OCTOBER_TEXT], files: { [OCTOBER_TEXT]: '[]' } });
    const { reader, read } = fakeReader();
    const again = OCTOBER();
    const result = await storeIssuePdfs(next.storage, [again], reader);

    assert.equal(result.texts, 0);
    assert.equal(read.length, 0);
    assert.deepEqual(next.downloaded, [OCTOBER_TEXT]);
    assert.equal(again.summary, null);
  });

  it('reads the headlines again from the PDF when the stored file is damaged', async () => {
    serve(() => pdf());
    const { storage, downloaded, uploads } = fakeStorage({
      existing: [OCTOBER_PDF, OCTOBER_COVER, OCTOBER_TEXT],
      files: { [OCTOBER_TEXT]: '{"not": "a list"' },
    });
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], fakeReader().reader);

    assert.equal(result.texts, 1);
    assert.deepEqual(downloaded, [OCTOBER_TEXT, OCTOBER_PDF]);
    assert.deepEqual(JSON.parse(uploads[0].body.toString('utf8')), HEADLINES);
    assert.equal(row.summary, HEADLINES.join('\n'));
  });

  it('keeps the city picture when the cover cannot be made, but still has the PDF link and the text', async () => {
    serve(() => pdf());
    const { storage, uploads } = fakeStorage();
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], fakeReader({ coverFails: 'native module not found' }).reader);

    assert.equal(result.stored, 1);
    assert.deepEqual(result.failures, []);
    assert.deepEqual(result.coverFailures, [{ key: OCTOBER_COVER, message: 'native module not found' }]);
    assert.deepEqual(uploads.map((u) => u.key), [OCTOBER_PDF, OCTOBER_TEXT]);
    assert.equal(row.url, `${PUBLIC}/${OCTOBER_PDF}`);
    assert.equal(row.image_url, CITY_PICTURE);
    assert.equal(row.summary, HEADLINES.join('\n'));
  });

  it('has no text when the headlines cannot be read, and tries again next time', async () => {
    serve(() => pdf());
    const { storage, uploads } = fakeStorage();
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], fakeReader({ textFails: 'bad page' }).reader);

    assert.deepEqual(result.textFailures, [{ key: OCTOBER_TEXT, message: 'bad page' }]);
    assert.deepEqual(result.coverFailures, []);
    assert.deepEqual(uploads.map((u) => u.key), [OCTOBER_PDF, OCTOBER_COVER], 'no headline file, so the next run reads again');
    assert.equal(row.summary, null);
    assert.equal(row.image_url, `${PUBLIC}/${OCTOBER_COVER}`);
    assert.equal(row.url, `${PUBLIC}/${OCTOBER_PDF}`);
  });

  it('keeps the city picture when the cover upload is rejected', async () => {
    serve(() => pdf());
    const { storage } = fakeStorage({ uploadFails: [OCTOBER_COVER] });
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], fakeReader().reader);

    assert.deepEqual(result.coverFailures, [{ key: OCTOBER_COVER, message: 'quota exceeded' }]);
    assert.equal(row.image_url, CITY_PICTURE);
    assert.equal(row.url, `${PUBLIC}/${OCTOBER_PDF}`);
  });

  it('reads nothing from an issue whose PDF could not be copied', async () => {
    serve(() => new Response('', { status: 503 }));
    const { storage } = fakeStorage();
    const { reader, rendered, read } = fakeReader();
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], reader);

    assert.equal(result.failures.length, 1);
    assert.match(result.failures[0].message, /HTTP 503/);
    assert.deepEqual([result.coverFailures, result.textFailures], [[], []]);
    assert.equal(rendered.length + read.length, 0);
    assert.equal(row.url, 'https://karvina.cz/file/11044/download/');
    assert.equal(row.image_url, CITY_PICTURE);
    assert.equal(row.summary, null);
  });

  it('creates the bucket, public and for PDFs, JPEGs and JSON, only when it is missing', async () => {
    serve(() => pdf());
    const missing = fakeStorage({ bucket: false });
    await storeIssuePdfs(missing.storage, [OCTOBER()], fakeReader().reader);
    assert.deepEqual(missing.created, [{ id: 'zpravodaj', options: { public: true, allowedMimeTypes: ALL_TYPES } }]);

    const there = fakeStorage({ bucket: true });
    await storeIssuePdfs(there.storage, [OCTOBER()], fakeReader().reader);
    assert.deepEqual(there.created, []);
  });

  it('widens a bucket that does not accept every type yet, and leaves a suitable one alone', async () => {
    serve(() => pdf());
    for (const allowedTypes of [['application/pdf'], ['application/pdf', 'image/jpeg']]) {
      const old = fakeStorage({ allowedTypes });
      await storeIssuePdfs(old.storage, [OCTOBER()], fakeReader().reader);
      assert.deepEqual(old.updated, [{ id: 'zpravodaj', options: { public: true, allowedMimeTypes: ALL_TYPES } }]);
    }

    const current = fakeStorage({ allowedTypes: ALL_TYPES });
    await storeIssuePdfs(current.storage, [OCTOBER()], fakeReader().reader);
    assert.deepEqual(current.updated, []);

    const unrestricted = fakeStorage({ allowedTypes: undefined });
    await storeIssuePdfs(unrestricted.storage, [OCTOBER()], fakeReader().reader);
    assert.deepEqual(unrestricted.updated, []);
  });

  it('refuses an HTML page (what karvina.cz answers for an unknown file) and leaves the row alone', async () => {
    serve(() => pdf('<html>Stránka nenalezena</html>', 'text/html; charset=UTF-8'));
    const { storage, uploads } = fakeStorage();
    const row = OCTOBER();

    const result = await storeIssuePdfs(storage, [row], fakeReader().reader);

    assert.equal(result.stored, 0);
    assert.equal(result.failures.length, 1);
    assert.match(result.failures[0].message, /not a PDF/);
    assert.equal(uploads.length, 0);
    assert.equal(row.url, 'https://karvina.cz/file/11044/download/');
  });

  it('refuses a body that only claims to be a PDF', async () => {
    serve(() => pdf('<html>nope</html>', 'application/pdf'));
    const { storage, uploads } = fakeStorage();

    const result = await storeIssuePdfs(storage, [OCTOBER()], fakeReader().reader);

    assert.match(result.failures[0].message, /signature/);
    assert.equal(uploads.length, 0);
  });

  it('keeps going when one issue fails, and that one keeps the city link for a retry', async () => {
    serve(() => pdf());
    const { storage, uploads } = fakeStorage({ uploadFails: [OCTOBER_PDF] });
    const october = OCTOBER();
    const september = SEPTEMBER();

    const result = await storeIssuePdfs(storage, [october, september], fakeReader().reader);

    assert.equal(result.stored, 1);
    assert.equal(result.covers, 1);
    assert.equal(result.texts, 1);
    assert.deepEqual(result.failures, [{ key: OCTOBER_PDF, message: 'quota exceeded' }]);
    assert.deepEqual(uploads.map((u) => u.key), [SEPTEMBER_PDF, SEPTEMBER_COVER, SEPTEMBER_TEXT]);
    assert.equal(october.url, 'https://karvina.cz/file/11044/download/');
    assert.equal(september.url, `${PUBLIC}/${SEPTEMBER_PDF}`);
    assert.equal(september.image_url, `${PUBLIC}/${SEPTEMBER_COVER}`);
    assert.equal(september.summary, HEADLINES.join('\n'));
  });

  it('throws, without touching the rows, when the bucket cannot be listed', async () => {
    serve(() => pdf());
    const { storage } = fakeStorage({ listError: 'permission denied' });
    const row = OCTOBER();

    await assert.rejects(
      storeIssuePdfs(storage, [row], fakeReader().reader),
      /Cannot list the zpravodaj bucket: permission denied/,
    );
    assert.equal(row.url, 'https://karvina.cz/file/11044/download/');
    assert.equal(row.image_url, CITY_PICTURE);
    assert.equal(row.summary, null);
  });

  it('does nothing, not even touch the bucket, for rows without a city PDF link', async () => {
    const { calls } = serve(() => pdf());
    const { storage, created } = fakeStorage({ bucket: false });

    const result = await storeIssuePdfs(storage, [{ ...OCTOBER(), url: `${PUBLIC}/${OCTOBER_PDF}` }], fakeReader().reader);

    assert.deepEqual(result, nothing);
    assert.deepEqual(created, []);
    assert.equal(calls.length, 0);
  });
});
