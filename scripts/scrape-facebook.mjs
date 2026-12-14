#!/usr/bin/env node
/**
 * Standalone Playwright script for scraping Facebook events.
 * Runs as a child process (see server/lib/runScript.ts), not imported into the scraper.
 *
 * Phase 1: Extract basic data from listing pages (title, date, venue, image).
 * Phase 2: Enrich with detail pages (description, duration, photos) within a time budget.
 * Outputs JSON array to stdout; logs go to stderr.
 *
 * Images: this script only reports what is on the page. Which photo is the event's own cover is
 * decided in server/sources/facebook.ts (`pickEventImage`), which is unit-tested.
 */
import { chromium } from 'playwright';
import { cardIsOver } from './lib/fbCard.mjs';

const PAGES = [
  { url: 'https://www.facebook.com/lodickydokoran/events', label: 'Lodičky Dokořán' },
  { url: 'https://www.facebook.com/profile.php?id=100068521386520&sk=events', label: 'Hasiči Karviná - Ráj' },
  { url: 'https://www.facebook.com/Regionalni.knihovna.Karvina/events', label: 'Regionální knihovna Karviná' },
  { url: 'https://www.facebook.com/karvina.oficialni.stranka.mesta/events', label: 'Karviná - město' },
  { url: 'https://www.facebook.com/svcjuventus/events', label: 'SVC Juventus Karviná' },
  { url: 'https://www.facebook.com/profile.php?id=61575273418465&sk=events', label: 'SDH Karviná - Staré Město' },
  { url: 'https://www.facebook.com/valimese/events', label: 'Valíme se' },
  { url: 'https://www.facebook.com/porodnicekarvina/events', label: 'Rodinná Porodnice Karviná' },
  { url: 'https://www.facebook.com/tjjaklkarvina/events', label: 'TJ Jäkl Karviná' },
  { url: 'https://www.facebook.com/profile.php?id=61587028890821&sk=events', label: 'Inspira eventy' },
  { url: 'https://www.facebook.com/profile.php?id=100063718476182&sk=events', label: 'Hard Cafe' },
  { url: 'https://www.facebook.com/slu.opf/events', label: 'OPF Slezská univerzita' },
  { url: 'https://www.facebook.com/events/?date_filter_option=ANY_DATE&discover_tab=CUSTOM&location_id=108155352545415', label: 'Události v Karviné', scrolls: 8 },
];

const MAX_EVENTS_PER_PAGE = 20;
const NAV_TIMEOUT = 15_000;
/** Any single Playwright action (click, wait…) gives up after this; the default of 30 s made pages crawl. */
const ACTION_TIMEOUT = 5_000;
/** Pages loaded in parallel while listing. */
const LISTING_CONCURRENCY = 3;
/** Hard limits for the whole script. It must print its (possibly partial) result before the parent kills it. */
const LISTING_BUDGET_MS = 70_000;
const TOTAL_BUDGET_MS = 110_000;

const log = (msg) => process.stderr.write(`[facebook] ${msg}\n`);

async function dismissOverlays(page) {
  // Two overlays can stack: the cookie consent, and behind it a login dialog. Both cover the page,
  // so clicks (e.g. "Zobrazit víc") are swallowed until they are gone.
  const cookieButtons = [
    // Current markup: <div role="button"> without a title, so it is found by its accessible name.
    // Declining the optional cookies is enough to remove the dialog.
    page.getByRole('button', { name: /^(Odmítnout volitelné soubory cookie|Decline optional cookies)$/i }).first(),
    // Older banner variants.
    ...[
      '[data-cookiebanner="accept_button"]',
      '[data-testid="cookie-policy-manage-dialog-accept-button"]',
      'button[title="Allow all cookies"]',
      'button[title="Povolit všechny cookies"]',
      'button[title="Povolit vše"]',
    ].map((selector) => page.locator(selector).first()),
  ];
  for (const btn of cookieButtons) {
    try {
      if (await btn.isVisible()) {
        await btn.click({ timeout: 2000 });
        await page.waitForTimeout(500);
        break;
      }
    } catch { /* next */ }
  }
  try {
    const close = page.locator('[aria-label="Close"], [aria-label="Zavřít"]').first();
    if (await close.isVisible()) {
      // The login dialog's close button is often covered by an overlay; Escape works either way.
      await close.click({ timeout: 2000 }).catch(() => page.keyboard.press('Escape'));
    }
  } catch { /* ignore */ }
}

// ── Phase 1: Listing pages ──────────────────────────────────────────────────

async function scrapeListingPage(page, listUrl, scrollCount = 3) {
  try {
    await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  } catch {
    log(`failed to load: ${listUrl}`);
    return [];
  }

  await dismissOverlays(page);
  await page.waitForTimeout(2000);

  for (let i = 0; i < scrollCount; i++) {
    try {
      await page.evaluate(() => window.scrollBy(0, 1500));
      await page.waitForTimeout(1000);
    } catch { /* ignore */ }
  }

  const cards = await page.evaluate(() => {
    const results = [];
    const seen = new Set();
    const eventIdOf = (el) => (el.closest('a[href*="/events/"]')?.href.match(/\/events\/(\d+)/) ?? [])[1];

    for (const anchor of document.querySelectorAll('a[href*="/events/"]')) {
      const m = anchor.href.match(/\/events\/(\d+)/);
      if (!m || seen.has(m[1])) continue;
      seen.add(m[1]);

      let card = anchor;
      for (let i = 0; i < 8; i++) {
        if (!card.parentElement) break;
        card = card.parentElement;
        if (card.offsetWidth > 400) break;
      }

      const text = card.innerText || '';
      // Only a photo inside this event's own link belongs to it: a wide container can hold other events' cards too.
      const img = [...card.querySelectorAll('img[src*="fbcdn"], img[src*="scontent"], img[src*="lookaside"]')]
        .find((el) => eventIdOf(el) === m[1]);
      let imageUrl = null;
      if (img) {
        // Prefer highest-res from srcset
        if (img.srcset) {
          const parts = img.srcset.split(',').map(s => s.trim());
          for (const part of parts) {
            const [url] = part.split(/\s+/);
            if (url && url.includes('scontent')) imageUrl = url;
          }
        }
        if (!imageUrl) imageUrl = img.src || null;
      }

      results.push({ fbId: m[1], cardText: text.slice(0, 1500), imageUrl });
    }

    return results;
  });

  return cards.slice(0, MAX_EVENTS_PER_PAGE);
}

// ── Phase 2: Detail pages ───────────────────────────────────────────────────

async function scrapeDetailPage(page, fbId) {
  const url = `https://www.facebook.com/events/${fbId}`;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  } catch {
    return null;
  }

  await dismissOverlays(page);
  await page.waitForTimeout(1500);

  // Expand truncated description
  for (const label of ['Zobrazit víc', 'See more', 'Zobrazit více']) {
    try {
      const btn = page.getByRole('button', { name: label }).first();
      if (await btn.isVisible()) {
        await btn.click({ timeout: 2000 });
        await page.waitForTimeout(500);
        break;
      }
    } catch { /* next */ }
    try {
      const link = page.locator(`text="${label}"`).first();
      if (await link.isVisible()) {
        await link.click({ timeout: 2000 });
        await page.waitForTimeout(500);
        break;
      }
    } catch { /* next */ }
  }

  // The cover is the one big photo that is not a link to another event (those are the suggestions).
  // An event without a cover never gets one, so a timeout here is normal.
  try {
    await page.waitForFunction(
      () => [...document.images].some((i) => i.src.includes('scontent') && i.naturalWidth >= 400 && !i.closest('a[href*="/events/"]')),
      { timeout: 5000 },
    );
  } catch { /* no cover (yet), report what is there */ }

  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 8000));
  const photos = await page.evaluate(collectPhotos);

  return { photos, bodyText };
}

/**
 * Runs in the page (so it must not use anything from this file). Lists every Facebook photo with
 * the context that tells an event's own cover from the thumbnails of other events: Facebook adds
 * "Navrhované události" below the event, and those thumbnails can be larger than a small cover.
 * The cover itself is also drawn a second time, blurred and 320 px wide, as the header backdrop.
 */
function collectPhotos() {
  const heading = [...document.querySelectorAll('*')].find(
    (el) => el.children.length === 0 && /^(Navrhované události|Suggested events)$/i.test((el.textContent || '').trim()),
  );
  const photos = [];
  for (const img of document.images) {
    let url = img.src;
    if (img.srcset) {
      for (const part of img.srcset.split(',')) {
        const [candidate] = part.trim().split(/\s+/);
        if (candidate && candidate.includes('scontent')) url = candidate; // the last one is the largest
      }
    }
    if (!url.includes('scontent')) continue;
    const link = img.closest('a[href*="/events/"]');
    photos.push({
      url,
      width: img.naturalWidth,
      height: img.naturalHeight,
      linkedEventId: link ? (link.href.match(/\/events\/(\d+)/) ?? [])[1] ?? null : null,
      belowSuggestions: heading ? Boolean(heading.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING) : false,
    });
  }
  return photos;
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const t0 = Date.now();
  const allEvents = new Map();
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      locale: 'cs-CZ',
      timezoneId: 'Europe/Prague',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 2,
    });
    context.setDefaultTimeout(ACTION_TIMEOUT);

    // Phase 1: listings, a few pages at a time (each worker owns one tab).
    const queue = [...PAGES];
    const listingWorker = async () => {
      const page = await context.newPage();
      while (queue.length > 0) {
        if (Date.now() - t0 > LISTING_BUDGET_MS) {
          log(`listing budget exhausted, ${queue.length} pages skipped`);
          queue.length = 0;
          break;
        }
        const p = queue.shift();
        try {
          const cards = await scrapeListingPage(page, p.url, p.scrolls);
          for (const c of cards) {
            if (!allEvents.has(c.fbId)) {
              allEvents.set(c.fbId, { ...c, pageLabel: p.label, detail: null });
            }
          }
          log(`${p.label}: ${cards.length} events`);
        } catch (e) {
          log(`error ${p.label}: ${e}`);
        }
      }
      await page.close().catch(() => {});
    };
    await Promise.all(Array.from({ length: LISTING_CONCURRENCY }, listingWorker));
    log(`listings done in ${((Date.now() - t0) / 1000).toFixed(1)}s — ${allEvents.size} unique events`);

    // Phase 2: detail pages (description, duration, photos) for as many events as the budget allows.
    // Past events are dropped later anyway, and they used to eat the budget: it ran out after 54 of
    // 88 pages in every scheduled run, leaving upcoming events without description or cover.
    const todayYmd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date());
    const pending = [...allEvents.values()].filter((ev) => !cardIsOver(ev.cardText, todayYmd));
    log(`${allEvents.size - pending.length} of ${allEvents.size} events are over, their detail pages are skipped`);
    let enriched = 0;
    const detailWorker = async () => {
      const page = await context.newPage();
      while (pending.length > 0) {
        if (Date.now() - t0 > TOTAL_BUDGET_MS) {
          log(`detail budget exhausted after ${enriched} pages`);
          pending.length = 0;
          break;
        }
        const ev = pending.shift();
        try {
          const detail = await scrapeDetailPage(page, ev.fbId);
          if (detail) {
            ev.detail = detail;
            enriched++;
          }
        } catch { /* skip */ }
      }
      await page.close().catch(() => {});
    };
    await Promise.all(Array.from({ length: LISTING_CONCURRENCY }, detailWorker));
    log(`enriched ${enriched}/${allEvents.size} events with detail pages in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

    await context.close();
  } finally {
    // Whatever happened, hand over what we have; the parent treats a non-JSON stdout as a failure.
    process.stdout.write(JSON.stringify([...allEvents.values()]));
    await browser.close().catch(() => {});
  }
}

main().catch((e) => {
  log(`fatal: ${e}`);
  process.exit(1);
});
