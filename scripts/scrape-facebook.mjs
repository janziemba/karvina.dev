#!/usr/bin/env node
/**
 * Standalone Playwright script for scraping Facebook events.
 * Runs as a child process to avoid Metro bundling playwright.
 * Outputs JSON array to stdout.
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
const NAV_TIMEOUT = 20_000;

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

async function collectEventIds(page, listUrl) {
  try {
    await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  } catch {
    process.stderr.write(`[facebook] failed to load listing: ${listUrl}\n`);
    return [];
  }
  await dismissOverlays(page);
  await page.waitForTimeout(3000);
  try {
    await page.evaluate(() => window.scrollBy(0, 1500));
    await page.waitForTimeout(2000);
  } catch { /* ignore */ }

  const ids = await page.evaluate(() => {
    const out = new Set();
    for (const a of document.querySelectorAll('a[href*="/events/"]')) {
      const m = a.href.match(/\/events\/(\d+)/);
      if (m) out.add(m[1]);
    }
    return [...out];
  });
  return ids.slice(0, MAX_EVENTS_PER_PAGE);
}

async function scrapeDetail(page, fbId) {
  const eventUrl = `https://www.facebook.com/events/${fbId}`;
  try {
    await page.goto(eventUrl, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  } catch {
    process.stderr.write(`[facebook] failed to load event: ${eventUrl}\n`);
    return null;
  }
  await dismissOverlays(page);
  await page.waitForTimeout(2000);

  const raw = await page.evaluate(() => {
    const meta = (prop) =>
      document.querySelector(`meta[property="${prop}"]`)?.getAttribute('content') ?? '';
    return {
      title: meta('og:title'),
      ogDesc: meta('og:description'),
      imageUrl: meta('og:image'),
      bodyText: document.body.innerText.slice(0, 6000),
    };
  });

  const title = raw.title.replace(/\s*\|\s*Facebook$/, '').trim();
  if (!title) return null;

  return { fbId, title, ogDesc: raw.ogDesc, imageUrl: raw.imageUrl || null, bodyText: raw.bodyText };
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

    const eventMap = new Map();
    for (const p of PAGES) {
      try {
        const ids = await collectEventIds(page, p.url);
        for (const id of ids) {
          if (!eventMap.has(id)) eventMap.set(id, p.label);
        }
        process.stderr.write(`[facebook] ${p.label}: found ${ids.length} events\n`);
      } catch (e) {
        process.stderr.write(`[facebook] error scraping ${p.label}: ${e}\n`);
      }
    }

    const results = [];
    for (const [fbId, pageLabel] of eventMap) {
      try {
        const detail = await scrapeDetail(page, fbId);
        if (detail) results.push({ ...detail, pageLabel });
      } catch (e) {
        process.stderr.write(`[facebook] error scraping event ${fbId}: ${e}\n`);
      }
    }

    await context.close();
    process.stderr.write(`[facebook] total: ${results.length} events from ${eventMap.size} listings\n`);

    // Only stdout gets parsed; stderr is for logs
    process.stdout.write(JSON.stringify(results));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  process.stderr.write(`[facebook] fatal: ${e}\n`);
  process.exit(1);
});
