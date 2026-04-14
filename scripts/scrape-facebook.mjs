#!/usr/bin/env node
/**
 * Standalone Playwright script for scraping Facebook events.
 * Runs as a child process to avoid Metro bundling playwright.
 *
 * Strategy: extract event data directly from listing pages (title, date,
 * venue are all visible there) instead of visiting each detail page.
 * Outputs JSON array to stdout; logs go to stderr.
 */
import { chromium } from 'playwright';

const PAGES = [
  { url: 'https://www.facebook.com/lodickydokoran/events', label: 'Lodičky Dokořán' },
  { url: 'https://www.facebook.com/profile.php?id=100068521386520&sk=events', label: 'Hasiči Karviná - Ráj' },
  { url: 'https://www.facebook.com/Regionalni.knihovna.Karvina/events', label: 'Regionální knihovna Karviná' },
  { url: 'https://www.facebook.com/karvina.oficialni.stranka.mesta/events', label: 'Karviná - město' },
  { url: 'https://www.facebook.com/svcjuventus/events', label: 'SVC Juventus Karviná' },
];

const MAX_EVENTS_PER_PAGE = 20;
const NAV_TIMEOUT = 15_000;

async function dismissOverlays(page) {
  for (const selector of [
    '[data-cookiebanner="accept_button"]',
    '[data-testid="cookie-policy-manage-dialog-accept-button"]',
    'button[title="Allow all cookies"]',
    'button[title="Povolit všechny cookies"]',
    'button[title="Povolit vše"]',
  ]) {
    try {
      const btn = page.locator(selector).first();
      if (await btn.isVisible({ timeout: 1500 })) {
        await btn.click();
        await page.waitForTimeout(500);
        return;
      }
    } catch { /* next */ }
  }
  try {
    const close = page.locator('[aria-label="Close"], [aria-label="Zavřít"]').first();
    if (await close.isVisible({ timeout: 1000 })) {
      await close.click();
    }
  } catch { /* ignore */ }
}

/**
 * For each event link on the listing page, walk up to the card container
 * and grab its full text content + the event ID.
 */
async function scrapeListingPage(page, listUrl) {
  try {
    await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  } catch {
    process.stderr.write(`[facebook] failed to load: ${listUrl}\n`);
    return [];
  }

  await dismissOverlays(page);
  await page.waitForTimeout(2500);

  try {
    await page.evaluate(() => window.scrollBy(0, 2000));
    await page.waitForTimeout(1500);
  } catch { /* ignore */ }

  const cards = await page.evaluate(() => {
    const results = [];
    const seen = new Set();

    for (const anchor of document.querySelectorAll('a[href*="/events/"]')) {
      const m = anchor.href.match(/\/events\/(\d+)/);
      if (!m || seen.has(m[1])) continue;
      seen.add(m[1]);

      // Walk up to find the event card container (usually 3-6 levels up)
      let card = anchor;
      for (let i = 0; i < 8; i++) {
        if (!card.parentElement) break;
        card = card.parentElement;
        // Stop when the card is wide enough to be the main container
        if (card.offsetWidth > 400) break;
      }

      const text = card.innerText || '';
      // Try to grab an image from the card
      const img = card.querySelector('img[src*="fbcdn"], img[src*="facebook"]');
      const imageUrl = img?.src || null;

      results.push({ fbId: m[1], cardText: text.slice(0, 1500), imageUrl });
    }

    return results;
  });

  return cards.slice(0, MAX_EVENTS_PER_PAGE);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      locale: 'cs-CZ',
      timezoneId: 'Europe/Prague',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();

    const allEvents = new Map(); // fbId → { cardText, imageUrl, pageLabel }
    for (const p of PAGES) {
      try {
        const cards = await scrapeListingPage(page, p.url);
        for (const c of cards) {
          if (!allEvents.has(c.fbId)) {
            allEvents.set(c.fbId, { ...c, pageLabel: p.label });
          }
        }
        process.stderr.write(`[facebook] ${p.label}: ${cards.length} events\n`);
      } catch (e) {
        process.stderr.write(`[facebook] error ${p.label}: ${e}\n`);
      }
    }

    await context.close();

    const results = [...allEvents.values()];
    process.stderr.write(`[facebook] total: ${results.length} unique events\n`);
    process.stdout.write(JSON.stringify(results));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  process.stderr.write(`[facebook] fatal: ${e}\n`);
  process.exit(1);
});
