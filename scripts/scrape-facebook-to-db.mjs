#!/usr/bin/env node
/**
 * Scrape Facebook events with Playwright and write them to InstantDB.
 * Designed to run in GitHub Actions where Chromium is available.
 *
 * Required env vars: INSTANT_APP_ID, INSTANT_APP_ADMIN_TOKEN
 */
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { init, id as newId } from '@instantdb/admin';

const __dirname = dirname(fileURLToPath(import.meta.url));

const { INSTANT_APP_ID, INSTANT_APP_ADMIN_TOKEN } = process.env;
if (!INSTANT_APP_ID || !INSTANT_APP_ADMIN_TOKEN) {
  console.error('Missing INSTANT_APP_ID or INSTANT_APP_ADMIN_TOKEN');
  process.exit(1);
}

const db = init({ appId: INSTANT_APP_ID, adminToken: INSTANT_APP_ADMIN_TOKEN });

// ── Helpers (same logic as server/sources/facebook.ts) ──────────────────────

function makeEventId(parts) {
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 20);
}

function makeSlug(title, eventId) {
  const DIACRITICS = {
    á:'a',č:'c',ď:'d',é:'e',ě:'e',í:'i',ň:'n',
    ó:'o',ř:'r',š:'s',ť:'t',ú:'u',ů:'u',ý:'y',ž:'z',
  };
  const base = title.toLowerCase()
    .replace(/[áčďéěíňóřšťúůýž]/g, ch => DIACRITICS[ch] ?? ch)
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${base}-${eventId.slice(0, 6)}`;
}

function toIsoUtcNoon(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0)).toISOString();
}

const CZ_MONTHS = {
  ledna:1,února:2,března:3,dubna:4,května:5,června:6,
  července:7,srpna:8,září:9,října:10,listopadu:11,prosince:12,
};

function parseFbDateText(text) {
  const t = text.replace(/\u00a0/g, ' ');
  if (/Právě probíhá/i.test(t)) {
    const now = new Date();
    return { start: toIsoUtcNoon(now.getFullYear(), now.getMonth() + 1, now.getDate()) };
  }
  const czm = t.match(/(\d{1,2})\.\s+([a-záéíóúůěřťďňšžčý]+)\s+(\d{4})/i);
  if (czm) {
    const month = CZ_MONTHS[czm[2].toLowerCase()];
    if (month) {
      const tm = t.match(/(?:v|ve|,)\s*(\d{1,2}):(\d{2})/);
      return { start: toIsoUtcNoon(Number(czm[3]), month, Number(czm[1])), time: tm ? `${String(Number(tm[1])).padStart(2,'0')}:${tm[2]}` : undefined };
    }
  }
  const nm = t.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (nm) {
    const tm = t.match(/(?:v|ve|,)\s*(\d{1,2}):(\d{2})/);
    return { start: toIsoUtcNoon(Number(nm[3]), Number(nm[2]), Number(nm[1])), time: tm ? `${String(Number(tm[1])).padStart(2,'0')}:${tm[2]}` : undefined };
  }
  const shortNum = t.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(?:ve?\s*(\d{1,2}):(\d{2}))?/);
  if (shortNum) {
    const day = Number(shortNum[1]), month = Number(shortNum[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { start: toIsoUtcNoon(new Date().getFullYear(), month, day), time: shortNum[3] ? `${String(Number(shortNum[3])).padStart(2,'0')}:${shortNum[4]}` : undefined };
    }
  }
  return null;
}

const NOISE = /^(Událost vytvořena|Právě probíhá|Nadcházející|Uplynulé|Informace|Diskuze?|Zobrazit|·\s|sledující|Další|\d+\s*(lidé|lidi|osob|má zájem))/i;

function parseCardText(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let title, venue;
  const descParts = [];
  for (const line of lines) {
    if (NOISE.test(line)) continue;
    if (/^(Po|Út|St|Čt|Pá|So|Ne|Mon|Tue|Wed|Thu|Fri|Sat|Sun)[,\s]/i.test(line)) continue;
    if (/^\d{1,2}\.\s*\d{1,2}\.\s/.test(line)) continue;
    if (/a\s+\d+\s+dalš/i.test(line)) continue;
    if (!title) { title = line; continue; }
    if (!venue) { venue = line.slice(0, 200); continue; }
    descParts.push(line);
  }
  const description = descParts.join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*Zobrazit víc\s*/gi, ' ')
    .replace(/\s*See more\s*/gi, ' ')
    .replace(/\s*Zobrazit více\s*/gi, ' ')
    .trim().slice(0, 2000) || undefined;
  return { title, venue, description };
}

function extractDescription(text) {
  for (const re of [/Veřejná\s*\n\s*·?\s*Kdokoli[^\n]*/i, /Public\s*\n\s*·?\s*Anyone[^\n]*/i, /Soukromá\s*\n/i]) {
    const m = text.match(re);
    if (!m) continue;
    const after = text.slice(m.index + m[0].length).trim();
    const endIdx = after.search(/\n(?:Navrhované události|Suggested events|Soukromí|Privacy)/i);
    const desc = (endIdx > 0 ? after.slice(0, endIdx) : after.slice(0, 2000)).trim();
    if (desc.length > 10) {
      return desc
        .replace(/\s+/g, ' ')
        .replace(/\s*Zobrazit víc\s*/gi, ' ')
        .replace(/\s*See more\s*/gi, ' ')
        .replace(/\s*Zobrazit více\s*/gi, ' ')
        .trim()
        .slice(0, 2000);
    }
  }
  return undefined;
}

function extractDuration(text) {
  const m = text.match(/Trvání:\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?/i)
    ?? text.match(/Duration:\s*(?:(\d+)\s*hr?)?\s*(?:(\d+)\s*min)?/i);
  if (!m) return undefined;
  const total = Number(m[1] || 0) * 60 + Number(m[2] || 0);
  return total > 0 ? total : undefined;
}

function inferEventCategory(text) {
  const x = text.toLowerCase();
  if (x.includes('koncert')) return 'koncerty';
  if (x.includes('divadlo') || x.includes('představení') || x.includes('predstaveni')) return 'divadlo';
  if (x.includes('film') || x.includes('kino')) return 'kino';
  if (x.includes('sport')) return 'sport';
  if (x.includes('výstava') || x.includes('vystava') || x.includes('expozic') || x.includes('vernisá')) return 'vystavy';
  if (x.includes('workshop') || x.includes('kurz') || x.includes('dílna') || x.includes('lekce') || x.includes('seminář')) return 'kurzy-workshopy';
  if (x.includes('přednáš') || x.includes('prednas') || x.includes('besed') || x.includes('diskuz')) return 'prednasky-besedy';
  return 'ostatni';
}

const SOURCE = 'facebook';

function rawToRow(raw) {
  const dateInfo = parseFbDateText(raw.cardText);
  if (!dateInfo) return null;
  const { title, venue, description: cardDesc } = parseCardText(raw.cardText);
  if (!title) return null;

  const detailDesc = raw.detail ? extractDescription(raw.detail.bodyText) : undefined;
  const detailDate = raw.detail ? parseFbDateText(raw.detail.bodyText) : null;
  const description = detailDesc || cardDesc;
  const pick = (u) => u && !u.includes('lookaside.fbsbx.com') ? u : undefined;
  const imageUrl = pick(raw.detail?.ogImage) || pick(raw.imageUrl) || undefined;
  const durationMinutes = raw.detail ? extractDuration(raw.detail.bodyText) : undefined;
  const time = detailDate?.time || dateInfo.time;
  const start = detailDate?.start || dateInfo.start;
  const evId = makeEventId([SOURCE, raw.fbId]);

  return {
    eventId: evId,
    slug: makeSlug(title, evId),
    title,
    description: description ?? '',
    imageUrl: imageUrl ?? '',
    time: time ?? '',
    venue: venue ?? '',
    durationMinutes: durationMinutes ?? 0,
    start,
    end: '',
    url: `https://www.facebook.com/events/${raw.fbId}`,
    source: SOURCE,
    sourceLabel: `${raw.pageLabel} (Facebook)`,
    category: inferEventCategory(`${title} ${description ?? ''}`),
    targetAudience: 'dospeli',
    csfdRating: 0,
    csfdUrl: '',
    iDivadloRating: 0,
    iDivadloUrl: '',
    price: '',
    isLongRunning: false,
  };
}

// ── Main ────────────────────────────────────────────────────────────────────

const BATCH = 50;

async function runBatched(steps) {
  for (let i = 0; i < steps.length; i += BATCH) {
    await db.transact(steps.slice(i, i + BATCH));
  }
}

async function main() {
  // Phase 1: Run Playwright scraper
  console.log('[fb-to-db] Running Playwright scraper...');
  const scraperPath = join(__dirname, 'scrape-facebook.mjs');
  let rawJson;
  try {
    rawJson = execFileSync('node', [scraperPath], {
      timeout: 90_000,
      maxBuffer: 5 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'inherit'],
    }).toString();
  } catch (e) {
    console.error('[fb-to-db] Scraper failed:', e.message);
    process.exit(1);
  }

  const rawCards = JSON.parse(rawJson);
  console.log(`[fb-to-db] Got ${rawCards.length} raw events`);

  // Phase 2: Parse events
  const rows = rawCards.map(rawToRow).filter(Boolean);
  console.log(`[fb-to-db] Parsed ${rows.length} events`);

  if (rows.length === 0) {
    console.log('[fb-to-db] No events to upsert, done.');
    return;
  }

  // Phase 3: Upsert into DB
  const existing = await db.query({ events: {} });
  const existingEvents = existing.events ?? [];

  const keepId = new Map();
  for (const e of existingEvents) {
    if (!keepId.has(e.eventId)) keepId.set(e.eventId, e.id);
  }

  // Delete old facebook events no longer in the fresh set
  const freshIds = new Set(rows.map(r => r.eventId));
  const staleDbIds = existingEvents
    .filter(e => e.source === SOURCE && !freshIds.has(e.eventId))
    .map(e => e.id);

  const deleteSteps = staleDbIds.map(dbId => db.tx.events[dbId].delete());
  const upsertSteps = rows.map(row => {
    const existingId = keepId.get(row.eventId);
    const dbId = existingId ?? newId();
    return db.tx.events[dbId].update(row);
  });

  await runBatched([...deleteSteps, ...upsertSteps]);

  console.log(`[fb-to-db] Done: upserted=${rows.length} staleDeleted=${staleDbIds.length}`);
}

main().catch(e => {
  console.error('[fb-to-db] Fatal:', e);
  process.exit(1);
});
