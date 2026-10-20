#!/usr/bin/env npx tsx
/**
 * Collects local news from the RSS feeds in `server/news/sources.ts` and stores them in the Supabase
 * `news` table, together with the newest issues of Karvinský zpravodaj (`server/news/zpravodaj.ts`; their `url`
 * is the PDF, a copy of which `server/news/zpravodajPdf.ts` keeps in our own storage). Headlines and perexes are kept exactly as published; AI only assigns each new article a topic.
 *
 * Usage:
 *   npm run scrape:news              writes to Supabase
 *   npm run scrape:news -- --dry-run prints what would be stored
 *
 * Environment: SUPABASE_URL, SUPABASE_SECRET_KEY, OPENROUTER_API_KEY (see .env.example); without the
 * OpenRouter key topics come from keywords.
 */
import { chunk } from '../server/lib/concurrency';
import { logUsageSummary, warn } from '../server/lib/openrouter';
import { createAdminClient, type AdminClient } from '../server/lib/supabase';
import { isNewsCategory } from '../lib/newsCategory';
import { ZPRAVODAJ_SOURCE } from '../lib/zpravodaj';
import { classifyNews } from '../server/news/classify';
import { collectNews, type NewsRow } from '../server/news/sources';
import { collectZpravodaj } from '../server/news/zpravodaj';
import { storeIssuePdfs } from '../server/news/zpravodajPdf';

/**
 * The feeds only show their latest ~25 items, so stored rows are the history; they are pruned by age.
 * The zpravodaj is exempt: it is monthly, so its newest issues are older than this most of the time.
 */
const KEEP_DAYS = 90;

/** Topics already stored, by guid. A stored article keeps its topic, so reruns are free and stable. */
async function storedCategories(db: AdminClient, guids: string[]): Promise<Map<string, string>> {
  const known = new Map<string, string>();
  for (const batch of chunk(guids, 100)) {
    const { data, error } = await db.from('news').select('guid, category').in('guid', batch);
    if (error) throw new Error(`Cannot read stored news: ${error.message}`);
    for (const r of data) if (r.category) known.set(r.guid, r.category);
  }
  return known;
}

/** Fills `category` on every row: from the database when known, otherwise by classifying. */
async function categorize(db: AdminClient, rows: NewsRow[]): Promise<void> {
  // A row that arrives with a topic (the zpravodaj is always "mesto") needs neither the database nor the classifier.
  const unset = rows.filter((r) => !r.category);
  const known = await storedCategories(db, unset.map((r) => r.guid));
  const fresh: NewsRow[] = [];
  for (const r of unset) {
    const stored = known.get(r.guid);
    if (isNewsCategory(stored)) r.category = stored;
    else fresh.push(r);
  }
  console.log(`[news] Classifying ${fresh.length} new articles (${rows.length - fresh.length} already have a topic)…`);
  const topics = await classifyNews(fresh);
  fresh.forEach((r, i) => {
    r.category = topics[i];
    console.log(`  ${topics[i].padEnd(10)} ${r.title.slice(0, 80)}`);
  });
}

/**
 * Copies each zpravodaj PDF into our own storage and points the row at the copy, so the browser shows it instead
 * of downloading it. A failure here is only a warning: the rows keep the city's link, which still works.
 */
async function hostZpravodajPdfs(db: AdminClient, rows: NewsRow[]): Promise<void> {
  try {
    const { stored, present, covers, texts, failures, coverFailures, textFailures } = await storeIssuePdfs(
      db.storage,
      rows.filter((r) => r.source === ZPRAVODAJ_SOURCE),
    );
    console.log(
      `[news] Zpravodaj PDFs: ${stored} copied, ${present} already stored, ${covers} covers made, ${texts} texts read, ` +
        `${failures.length + coverFailures.length + textFailures.length} failed`,
    );
    for (const f of failures) warn(`[news] zpravodaj PDF ${f.key} not stored, the city's link stays: ${f.message}`);
    for (const f of coverFailures) warn(`[news] zpravodaj cover ${f.key} not made, the city's picture stays: ${f.message}`);
    for (const f of textFailures) warn(`[news] zpravodaj text ${f.key} not read, the card has no text: ${f.message}`);
  } catch (e) {
    warn(`[news] zpravodaj PDFs not stored, the city's links stay: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  console.log(`[news] Fetching feeds${dryRun ? ' (dry run)' : ''}…`);

  const [feeds, zpravodaj] = await Promise.all([collectNews(), collectZpravodaj()]);
  const rows = [...feeds.rows, ...zpravodaj.rows];
  const errors = [...feeds.errors, ...zpravodaj.errors];
  const attempted = [...feeds.attempted, ...zpravodaj.attempted];
  for (const e of errors) warn(`[news] source "${e.source}" failed: ${e.message}`);
  if (errors.length === attempted.length) throw new Error('Every news source failed; leaving the database untouched.');

  for (const r of rows) console.log(`  [${r.source}] ${r.published_at.slice(0, 10)} ${r.title}`);
  console.log(`[news] ${rows.length} articles from ${attempted.length - errors.length}/${attempted.length} sources`);
  if (dryRun) return;
  if (rows.length === 0) throw new Error('The feeds produced no articles; leaving the database untouched.');

  const db = createAdminClient();
  await categorize(db, rows);
  logUsageSummary();
  await hostZpravodajPdfs(db, rows);
  const { error } = await db.from('news').upsert(rows, { onConflict: 'guid' });
  if (error) throw new Error(`Cannot store news: ${error.message}`);

  const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
  const pruned = await db.from('news').delete({ count: 'exact' }).lt('published_at', cutoff).neq('source', ZPRAVODAJ_SOURCE);
  if (pruned.error) throw new Error(`Cannot prune old news: ${pruned.error.message}`);

  console.log(`[news] Done: upserted=${rows.length} pruned=${pruned.count ?? 0}`);
}

main().catch((e) => {
  console.error('[news] Fatal:', e);
  process.exit(1);
});
