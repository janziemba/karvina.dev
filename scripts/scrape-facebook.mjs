#!/usr/bin/env node
/**
 * Standalone Playwright script for scraping Facebook events.
 * Runs as a child process to avoid Metro bundling playwright.
 *
 * Phase 1: Extract basic data from listing pages (title, date, venue, image).
 * Phase 2: Enrich with detail pages (description, duration) within a time budget.
 * Outputs JSON array to stdout; logs go to stderr.
 */
import { chromium } from 'playwright';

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
const DETAIL_BUDGET_MS = 60_000;

const log = (msg) => process.stderr.write(`[facebook] ${msg}\n`);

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
      const img = card.querySelector('img[src*="fbcdn"], img[src*="scontent"], img[src*="lookaside"]');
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
      if (await btn.isVisible({ timeout: 800 })) {
        await btn.click();
        await page.waitForTimeout(500);
        break;
      }
    } catch { /* next */ }
    try {
      const link = page.locator(`text="${label}"`).first();
      if (await link.isVisible({ timeout: 500 })) {
        await link.click();
        await page.waitForTimeout(500);
        break;
      }
    } catch { /* next */ }
  }

  try {
    await page.waitForFunction(
      () => [...document.querySelectorAll('img')].some(i => i.naturalWidth > 400),
      { timeout: 5000 },
    );
  } catch { /* images may not load in time, continue anyway */ }

  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 8000));

  // Click the cover image to open the lightbox with high-res version
  let hiResImage = null;
  try {
    const coverImg = page.locator('img[src*="scontent"]').first();
    if (await coverImg.isVisible({ timeout: 2000 })) {
      await coverImg.click();
      await page.waitForTimeout(1500);

      // Wait for the high-res image to load in the lightbox
      try {
        await page.waitForFunction(
          () => {
            const dialog = document.querySelector('[role="dialog"], [aria-modal="true"]');
            if (!dialog) return false;
            return [...dialog.querySelectorAll('img')].some(i => i.naturalWidth > 800);
          },
          { timeout: 5000 },
        );
      } catch { /* may not fully load */ }

      hiResImage = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"], [aria-modal="true"]');
        if (!dialog) return null;
        let best = null;
        let bestArea = 0;
        for (const img of dialog.querySelectorAll('img')) {
          const area = img.naturalWidth * img.naturalHeight;
          const src = img.src || '';
          if (area > bestArea && src.includes('scontent')) {
            bestArea = area;
            best = src;
          }
        }
        return best;
      });

      // Close lightbox
      try {
        const close = page.locator('[role="dialog"] [aria-label="Close"], [role="dialog"] [aria-label="Zavřít"]').first();
        if (await close.isVisible({ timeout: 1000 })) {
          await close.click();
        } else {
          await page.keyboard.press('Escape');
        }
      } catch {
        await page.keyboard.press('Escape');
      }
    }
  } catch { /* lightbox extraction failed, fall through to page-level image */ }

  const pageImage = await page.evaluate(() => {
    let best = null;
    let bestArea = 0;
    for (const img of document.querySelectorAll('img')) {
      const candidates = [];
      if (img.srcset) {
        for (const part of img.srcset.split(',').map(s => s.trim())) {
          const [u] = part.split(/\s+/);
          if (u && u.includes('scontent')) candidates.push(u);
        }
      }
      if (img.src && img.src.includes('scontent')) candidates.push(img.src);
      const area = img.naturalWidth * img.naturalHeight;
      if (area > bestArea && candidates.length > 0) {
        bestArea = area;
        best = candidates[candidates.length - 1];
      }
    }
    if (!best || bestArea < 200 * 200) {
      const og = document.querySelector('meta[property="og:image"]');
      if (og) best = og.getAttribute('content') || best;
    }
    return best;
  });

  return {
    ogImage: hiResImage || pageImage,
    bodyText,
  };
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const t0 = Date.now();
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
    const page = await context.newPage();

    // Phase 1: listings
    const allEvents = new Map();
    for (const p of PAGES) {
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

    const listingDone = Date.now();
    log(`listings done in ${((listingDone - t0) / 1000).toFixed(1)}s — ${allEvents.size} unique events`);

    // Phase 2: detail pages within time budget
    const deadline = t0 + DETAIL_BUDGET_MS;
    let enriched = 0;
    for (const [fbId, ev] of allEvents) {
      if (Date.now() > deadline) {
        log(`detail budget exhausted after ${enriched} pages`);
        break;
      }
      try {
        const detail = await scrapeDetailPage(page, fbId);
        if (detail) {
          ev.detail = detail;
          enriched++;
        }
      } catch { /* skip */ }
    }
    log(`enriched ${enriched}/${allEvents.size} events with detail pages`);

    await context.close();

    const results = [...allEvents.values()];
    process.stdout.write(JSON.stringify(results));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  log(`fatal: ${e}`);
  process.exit(1);
});
