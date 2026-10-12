import * as cheerio from 'cheerio';
import { inferEventCategory } from '../lib/eventCategory';
import { extractOgImageFromHtml } from '../lib/extractOgImage';
import { fetchText } from '../lib/http';
import { makeEventId } from '../lib/id';
import { parseMedkDateLine, parseMedkDateRange } from '../lib/normalize';
import type { AggregatedEvent } from '../types';

const LIST_URL = 'https://www.medk.cz/kulturni-akce';
const SOURCE = 'medk';
const LABEL = 'MěDK Karviná';
const MEDK_ORIGIN = 'https://www.medk.cz';

function medkDetailHref(href: string): string {
  const u = new URL(href, `${MEDK_ORIGIN}/`);
  u.hash = '';
  return u.href;
}

function medkAbsImageSrc(raw: string | undefined): string | undefined {
  if (!raw || raw.startsWith('data:')) {
    return undefined;
  }
  try {
    return new URL(raw, `${MEDK_ORIGIN}/`).href;
  } catch {
    return undefined;
  }
}

function imageUrlFromInlineBackground(style: string | undefined): string | undefined {
  if (!style) {
    return undefined;
  }
  const m = style.match(/url\s*\(\s*['"]?([^'")\s]+)['"]?\s*\)/i);
  if (!m) {
    return undefined;
  }
  try {
    return new URL(m[1], `${MEDK_ORIGIN}/`).href;
  } catch {
    return undefined;
  }
}

function pickMedkDetailImageUrl(html: string): string | undefined {
  const $ = cheerio.load(html);
  function fromSelector(sel: string): string | undefined {
    const $root = $(sel).first();
    if ($root.length === 0) {
      return undefined;
    }
    const $img = $root.is('img') ? $root : $root.find('img').first();
    if ($img.length === 0) {
      return undefined;
    }
    const src = $img.attr('src') ?? $img.attr('data-src') ?? $img.attr('data-lazy-src');
    return medkAbsImageSrc(src);
  }
  return fromSelector('.description') ?? fromSelector('.main_image');
}

function stripNeniAkceMedkNoise(s: string): string {
  let t = s
    .replace(/\s*NEN[ÍI]\s+AKCE\s+M\u011bDK\s*/gi, ' ')
    .replace(/\s*NEN[ÍI]\s+AKCE\s+MEDK\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  t = t.replace(/^[,;.\s]+|[,;.\s]+$/g, '');
  return t.trim();
}

type MedkDetailFields = {
  time?: string;
  venue?: string;
  description?: string;
  price?: string;
};

function parseMedkDetail(html: string): MedkDetailFields {
  const $ = cheerio.load(html);
  const out: MedkDetailFields = {};
  $('.main_info tr').each((_, tr) => {
    const $tr = $(tr);
    const th = $tr.find('td.th').first().text();
    const raw = $tr.find('td').eq(1).text().replace(/\s+/g, ' ').trim();
    const val = stripNeniAkceMedkNoise(raw);
    if (!val) {
      return;
    }
    if (th.includes('Čas akce')) {
      const m = val.match(/\b(\d{1,2}):(\d{2})\b/);
      if (m) {
        const h = Number(m[1]);
        const min = Number(m[2]);
        if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
          out.time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
        }
      }
    } else if (th.includes('Místo konání')) {
      out.venue = val;
    } else if (th.includes('Vstupné')) {
      out.price = val;
    }
  });
  const descText = $('.description').first().text().replace(/\s+/g, ' ').trim();
  if (descText) {
    out.description = descText.slice(0, 2000);
  }
  return out;
}

export async function fetchMedkEvents(): Promise<AggregatedEvent[]> {
  const html = await fetchText(LIST_URL);
  const $ = cheerio.load(html);
  const out: AggregatedEvent[] = [];
  $('.eventBoxNew a.ev_link').each((_, el) => {
    const $a = $(el);
    const href = $a.attr('href');
    if (!href) return;
    const title = $a.find('.td_popis .title strong').first().text().replace(/\s+/g, ' ').trim();
    if (!title) return;
    const dateLine = $a.find('.td_popis .date').first().text().replace(/\s+/g, ' ').trim();
    const catLine = $a.find('.td_popis .category').first().text().replace(/\s+/g, ' ').trim();
    const url = new URL(href, `${MEDK_ORIGIN}/`).href;
    const range = parseMedkDateRange(dateLine);
    const parsed = parseMedkDateLine(dateLine);
    const start = range?.start ?? parsed;
    if (!start) {
      // Showing it as "today" would be wrong; better to leave it out and make the problem visible.
      console.warn(`[medk] skipping "${title}": cannot parse date "${dateLine}"`);
      return;
    }
    const end = range?.end;
    const id = makeEventId([SOURCE, url, start, title]);
    let imageUrl: string | undefined;
    const $evImg = $a.find('img.ev_image').first();
    const imgSrc =
      $evImg.attr('src') ?? $evImg.attr('data-src') ?? $evImg.attr('data-lazy-src');
    if (imgSrc) {
      try {
        imageUrl = new URL(imgSrc, `${MEDK_ORIGIN}/`).href;
      } catch {
        imageUrl = undefined;
      }
    }
    if (!imageUrl) {
      imageUrl = imageUrlFromInlineBackground($a.find('.event').first().attr('style'));
    }
    out.push({
      id,
      title,
      imageUrl,
      start,
      end,
      url,
      source: SOURCE,
      sourceLabel: LABEL,
      category: inferEventCategory(`${catLine} ${title}`),
    });
  });
  return Promise.all(
    out.map(async (ev) => {
      try {
        const detailUrl = medkDetailHref(ev.url);
        const detailHtml = await fetchText(detailUrl);
        const d = parseMedkDetail(detailHtml);
        const venue = d.venue ? stripNeniAkceMedkNoise(d.venue) : undefined;
        let imageUrl = pickMedkDetailImageUrl(detailHtml);
        if (!imageUrl) {
          imageUrl = ev.imageUrl;
        }
        if (!imageUrl) {
          const og = extractOgImageFromHtml(detailHtml);
          if (og) {
            try {
              imageUrl = new URL(og, `${MEDK_ORIGIN}/`).href;
            } catch {
              imageUrl = undefined;
            }
          }
        }
        return {
          ...ev,
          imageUrl,
          description: d.description ?? ev.description,
          time: d.time,
          venue: venue || undefined,
          price: d.price,
        };
      } catch {
        return ev;
      }
    }),
  );
}
