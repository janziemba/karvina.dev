#!/usr/bin/env node
/**
 * Standalone Playwright script for scraping Kina Karviná program.
 * The site moved to a JS-rendered Next.js layout with Vercel bot protection,
 * so plain HTTP fetching no longer works.
 *
 * Outputs JSON to stdout; logs go to stderr.
 */
import { chromium } from 'playwright';

const PROGRAM_URL = 'https://www.kinokarvina.cz/';
const NAV_TIMEOUT = 45_000;
const PROGRAM_READY_TIMEOUT = 90_000;

const log = (msg) => process.stderr.write(`[kinokarvina] ${msg}\n`);

function decodeEventUrl(href) {
  if (!href) return null;
  try {
    const u = new URL(href, PROGRAM_URL);
    const drawer = u.searchParams.get('drawerUrl');
    if (drawer) {
      let decoded = drawer;
      for (let i = 0; i < 2; i++) {
        try {
          decoded = decodeURIComponent(decoded);
        } catch {
          break;
        }
      }
      const m = decoded.match(/event\/(\d+)/);
      if (m) return `https://shop.entradio.cz/event/${m[1]}`;
    }
  } catch {
    /* ignore */
  }
  const m = href.match(/event%2F(\d+)/i) || href.match(/event\/(\d+)/);
  return m ? `https://shop.entradio.cz/event/${m[1]}` : null;
}

function scrapeDayRows() {
  return [...document.querySelectorAll('div.w-full.py-1.grid')].map((el) => {
    const title = el.querySelector('h6')?.textContent?.trim() ?? '';
    const venue = [...el.querySelectorAll('p')]
      .map((p) => p.textContent?.trim())
      .find((t) => t && (t.startsWith('Kino ') || t.startsWith('Letní kino')));
    const format = [...el.querySelectorAll('p')]
      .map((p) => p.textContent?.trim())
      .find((t) => t && t.includes('•'));
    const chip = el.querySelector('.MuiChip-label')?.textContent?.trim();
    const time = el.querySelector('button')?.textContent?.trim() ?? '';
    const href = el.querySelector('a[href*="drawerUrl"]')?.getAttribute('href') ?? '';
    return { title, venue, format, chip, time, href };
  }).filter((r) => r.title && r.time);
}

function scrapeFilmMeta() {
  const map = new Map();
  for (const dateEl of document.querySelectorAll('div, p, span')) {
    const dateText = dateEl.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (dateText.length > 80 || dateText.length < 12) continue;
    if (!/\d{1,2}\.\s*\d{1,2}\.\s*\d{4}\s*•\s*\d{1,2}:\d{2}/.test(dateText)) continue;
    const card = dateEl.closest('.grid');
    if (!card) continue;
    const title = card.querySelector('h6')?.textContent?.trim();
    if (!title || map.has(title)) continue;
    const texts = [...card.querySelectorAll('p')]
      .map((p) => p.textContent?.trim())
      .filter(Boolean);
    const desc = texts.find(
      (t) =>
        t.length > 25 &&
        !t.includes('•') &&
        !/\d{4}/.test(t) &&
        t !== title &&
        !/^Kino|^Letní|^Dnes|^Zítra/.test(t),
    );
    const img = card.querySelector('img')?.getAttribute('src') ?? undefined;
    map.set(title, { description: desc, imageUrl: img });
  }
  return Object.fromEntries(map);
}

async function scrollPage(page) {
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => window.scrollBy(0, 1500));
    await page.waitForTimeout(250);
  }
}

async function waitForProgram(page) {
  const title = await page.title();
  if (/security checkpoint|verifying/i.test(title)) {
    log(`Vercel checkpoint detected (${title}), waiting for program…`);
  }
  await page.waitForSelector('a[href*="filterIndex="]', {
    timeout: PROGRAM_READY_TIMEOUT,
  });
  const readyTitle = await page.title();
  if (/security checkpoint|verifying/i.test(readyTitle)) {
    throw new Error(`still on Vercel checkpoint: ${readyTitle}`);
  }
}

async function launchBrowser() {
  return chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled',
    ],
  });
}

async function main() {
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      locale: 'cs-CZ',
      timezoneId: 'Europe/Prague',
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 900 },
    });
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });
    });
    const page = await context.newPage();

    await page.goto(PROGRAM_URL, {
      waitUntil: 'domcontentloaded',
      timeout: NAV_TIMEOUT,
    });
    await waitForProgram(page);
    await page.waitForTimeout(1000);
    await scrollPage(page);

    const filmMeta = await page.evaluate(scrapeFilmMeta);
    log(`film meta entries: ${Object.keys(filmMeta).length}`);

    const tabs = await page.evaluate(() =>
      [...document.querySelectorAll('a[href*="filterIndex="]')].map((a) => ({
        filterIndex: new URL(a.href).searchParams.get('filterIndex') ?? '',
        label: a.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      })),
    );
    log(`day tabs: ${tabs.length}`);

    const seen = new Set();
    const screenings = [];

    for (const tab of tabs) {
      try {
        const tabLink = page.locator(`a[href*="filterIndex=${tab.filterIndex}"]`).first();
        await tabLink.click({ timeout: 10_000 });
        await page.waitForTimeout(600);
        await page
          .waitForSelector('div.w-full.py-1.grid, .swiper-slide', { timeout: 12_000 })
          .catch(() => undefined);

        const rows = await page.evaluate(scrapeDayRows);
        for (const row of rows) {
          const key = [row.title, tab.label, row.time, row.venue ?? ''].join('|');
          if (seen.has(key)) continue;
          seen.add(key);
          screenings.push({
            ...row,
            tabLabel: tab.label,
            eventUrl: decodeEventUrl(row.href),
          });
        }
      } catch (e) {
        log(`tab failed ${tab.label}: ${e}`);
      }
    }

    log(`screenings: ${screenings.length} across ${tabs.length} days`);
    if (screenings.length === 0) {
      const debug = await page.evaluate(() => ({
        title: document.title,
        url: location.href,
        body: document.body.innerText.slice(0, 300),
      }));
      log(`debug: title=${debug.title} url=${debug.url} body=${JSON.stringify(debug.body)}`);
    }
    process.stdout.write(JSON.stringify({ screenings, filmMeta }));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  log(`fatal: ${e}`);
  process.exit(1);
});
