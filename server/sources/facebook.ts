import { inferEventCategory } from '../lib/eventCategory';
import { makeEventId } from '../lib/id';
import { toIsoUtcNoon } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

// Playwright is loaded via dynamic import() to avoid Metro bundling it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PwPage = any;

const SOURCE = 'facebook';

const PAGES = [
  { url: 'https://www.facebook.com/lodickydokoran/events', label: 'Lodičky Dokořán' },
  { url: 'https://www.facebook.com/profile.php?id=100068521386520&sk=events', label: 'Hasiči Karviná - Ráj' },
  { url: 'https://www.facebook.com/Regionalni.knihovna.Karvina/events', label: 'Regionální knihovna Karviná' },
  { url: 'https://www.facebook.com/karvina.oficialni.stranka.mesta/events', label: 'Karviná - město' },
  { url: 'https://www.facebook.com/svcjuventus/events', label: 'SVC Juventus Karviná' },
];

const MAX_EVENTS_PER_PAGE = 20;
const NAV_TIMEOUT = 20_000;

const CZ_MONTHS: Record<string, number> = {
  ledna: 1, února: 2, března: 3, dubna: 4, května: 5, června: 6,
  července: 7, srpna: 8, září: 9, října: 10, listopadu: 11, prosince: 12,
};

const EN_MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

type ParsedDate = { start: string; time?: string };

function parseFbDateText(text: string): ParsedDate | null {
  const t = text.replace(/\u00a0/g, ' ');

  // Czech genitive month: "19. dubna 2025"
  const czRe = /(\d{1,2})\.\s+([a-záéíóúůěřťďňšžčý]+)\s+(\d{4})/i;
  const czm = t.match(czRe);
  if (czm) {
    const day = Number(czm[1]);
    const month = CZ_MONTHS[czm[2].toLowerCase()];
    const year = Number(czm[3]);
    if (month && day >= 1 && day <= 31) {
      const timeMatch = t.match(/(?:v|,)\s*(\d{1,2}):(\d{2})/);
      const time = timeMatch
        ? `${String(Number(timeMatch[1])).padStart(2, '0')}:${timeMatch[2]}`
        : undefined;
      return { start: toIsoUtcNoon(year, month, day), time };
    }
  }

  // Numeric: "19. 4. 2025" or "19.4.2025"
  const numRe = /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/;
  const nm = t.match(numRe);
  if (nm) {
    const day = Number(nm[1]);
    const month = Number(nm[2]);
    const year = Number(nm[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const timeMatch = t.match(/(?:v|,)\s*(\d{1,2}):(\d{2})/);
      const time = timeMatch
        ? `${String(Number(timeMatch[1])).padStart(2, '0')}:${timeMatch[2]}`
        : undefined;
      return { start: toIsoUtcNoon(year, month, day), time };
    }
  }

  // English: "April 19, 2025"
  const enRe = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/;
  const enm = t.match(enRe);
  if (enm) {
    const month = EN_MONTHS[enm[1].toLowerCase()];
    const day = Number(enm[2]);
    const year = Number(enm[3]);
    if (month && day >= 1 && day <= 31) {
      const timeMatch = t.match(/at\s+(\d{1,2}):(\d{2})/i);
      const time = timeMatch
        ? `${String(Number(timeMatch[1])).padStart(2, '0')}:${timeMatch[2]}`
        : undefined;
      return { start: toIsoUtcNoon(year, month, day), time };
    }
  }

  return null;
}

async function dismissOverlays(page: PwPage): Promise<void> {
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

async function collectEventIds(page: PwPage, listUrl: string): Promise<string[]> {
  try {
    await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  } catch {
    console.warn(`[facebook] failed to load listing: ${listUrl}`);
    return [];
  }

  await dismissOverlays(page);
  await page.waitForTimeout(3000);

  // Scroll once to trigger lazy-loaded events
  try {
    await page.evaluate(() => window.scrollBy(0, 1500));
    await page.waitForTimeout(2000);
  } catch { /* ignore */ }

  const ids = await page.evaluate(() => {
    const out = new Set<string>();
    for (const a of document.querySelectorAll('a[href*="/events/"]')) {
      const m = (a as HTMLAnchorElement).href.match(/\/events\/(\d+)/);
      if (m) out.add(m[1]);
    }
    return [...out];
  });

  return ids.slice(0, MAX_EVENTS_PER_PAGE);
}

const VENUE_SKIP = /^(Informace|Diskuze?|Pozvat|Podrobnosti|Další|Nadcházející|Uplynulé|Právě probíhá|Po\s|Út\s|St\s|Čt\s|Pá\s|So\s|Ne\s|\d+\s*(lidé|lidi|osob)|Událost\s)/i;

function extractVenue(lines: string[], titleIdx: number): string | undefined {
  // On FB detail pages the venue/address sits on the line right after the title.
  for (let i = titleIdx + 1; i < Math.min(titleIdx + 4, lines.length); i++) {
    const l = lines[i].trim();
    if (!l || l.length < 3) continue;
    if (VENUE_SKIP.test(l)) continue;
    // Skip lines that look like dates or the "· City" location hint
    if (/^\d{1,2}\.\s/.test(l)) continue;
    if (/^·\s/.test(l)) continue;
    return l.slice(0, 200);
  }
  return undefined;
}

function extractDescription(text: string): string | undefined {
  // The real description appears after the "Veřejná · Kdokoli…" or "Public · Anyone…"
  // block and before "Navrhované události" / "Suggested events" / page footer.
  for (const startMarker of [
    /Veřejná\s*\n\s*·?\s*Kdokoli[^\n]*/i,
    /Public\s*\n\s*·?\s*Anyone[^\n]*/i,
    /Soukromá\s*\n/i,
  ]) {
    const m = text.match(startMarker);
    if (!m) continue;
    const after = text.slice((m.index ?? 0) + m[0].length).trim();
    const endIdx = after.search(/\n(?:Navrhované události|Suggested events|Soukromí|Privacy)/i);
    const desc = (endIdx > 0 ? after.slice(0, endIdx) : after.slice(0, 2000)).trim();
    if (desc.length > 10) return desc.replace(/\s+/g, ' ').slice(0, 2000);
  }
  return undefined;
}

function extractDuration(text: string): number | undefined {
  // "Trvání: 1 h 30 min" or "Duration: 1 hr 30 min"
  const m = text.match(/Trvání:\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/i)
    ?? text.match(/Duration:\s*(?:(\d+)\s*hr?)?\s*(?:(\d+)\s*min)?/i);
  if (!m) return undefined;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const total = h * 60 + min;
  return total > 0 ? total : undefined;
}

async function scrapeDetail(
  page: PwPage,
  fbId: string,
): Promise<Omit<AggregatedEvent, 'source' | 'sourceLabel'> | null> {
  const eventUrl = `https://www.facebook.com/events/${fbId}`;

  try {
    await page.goto(eventUrl, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  } catch {
    console.warn(`[facebook] failed to load event: ${eventUrl}`);
    return null;
  }

  await dismissOverlays(page);
  await page.waitForTimeout(2000);

  const raw = await page.evaluate(() => {
    const meta = (prop: string) =>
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

  const dateInfo = parseFbDateText(raw.bodyText) ?? parseFbDateText(raw.ogDesc);
  if (!dateInfo) {
    console.warn(`[facebook] no date found for event ${fbId}`);
    return null;
  }

  const lines = raw.bodyText.split('\n').map((l) => l.trim());
  const titleIdx = lines.findIndex((l) => l === title);

  const venue = extractVenue(lines, titleIdx >= 0 ? titleIdx : 0);
  const description = extractDescription(raw.bodyText);
  const durationMinutes = extractDuration(raw.bodyText);

  const id = makeEventId([SOURCE, fbId]);
  const combinedText = `${title} ${description ?? ''}`;

  return {
    id,
    title,
    description,
    imageUrl: raw.imageUrl || undefined,
    time: dateInfo.time,
    venue,
    durationMinutes,
    start: dateInfo.start,
    url: eventUrl,
    category: inferEventCategory(combinedText),
  };
}

export async function fetchFacebookEvents(): Promise<AggregatedEvent[]> {
  let browser;
  try {
    const { chromium } = await import('playwright');
    browser = await chromium.launch({ headless: true });
  } catch (e) {
    console.error('[facebook] failed to launch browser:', e);
    return [];
  }

  try {
    const context = await browser.newContext({
      locale: 'cs-CZ',
      timezoneId: 'Europe/Prague',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();

    // Collect event IDs from all pages, tracking which page they came from
    const eventMap = new Map<string, string>(); // fbId → pageLabel
    for (const p of PAGES) {
      try {
        const ids = await collectEventIds(page, p.url);
        for (const id of ids) {
          if (!eventMap.has(id)) eventMap.set(id, p.label);
        }
        console.log(`[facebook] ${p.label}: found ${ids.length} events`);
      } catch (e) {
        console.warn(`[facebook] error scraping ${p.label}:`, e);
      }
    }

    // Scrape details for each unique event
    const events: AggregatedEvent[] = [];
    for (const [fbId, pageLabel] of eventMap) {
      try {
        const detail = await scrapeDetail(page, fbId);
        if (detail) {
          events.push({
            ...detail,
            source: SOURCE,
            sourceLabel: `${pageLabel} (Facebook)`,
          });
        }
      } catch (e) {
        console.warn(`[facebook] error scraping event ${fbId}:`, e);
      }
    }

    await context.close();
    console.log(`[facebook] total: ${events.length} events from ${eventMap.size} unique listings`);
    return events;
  } finally {
    await browser.close();
  }
}
