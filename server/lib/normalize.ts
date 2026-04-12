import * as cheerio from 'cheerio';

const MONTHS: Record<string, number> = {
  leden: 1,
  únor: 2,
  unor: 2,
  březen: 3,
  brezen: 3,
  duben: 4,
  květen: 5,
  kveten: 5,
  červen: 6,
  cerven: 6,
  červenec: 7,
  cervenec: 7,
  srpen: 8,
  září: 9,
  zari: 9,
  říjen: 10,
  rijen: 10,
  listopad: 11,
  prosinec: 12,
};

export function stripHtml(html: string): string {
  const $ = cheerio.load(html);
  return $.text().replace(/\s+/g, ' ').trim();
}

export function toIsoUtcNoon(y: number, m: number, d: number): string {
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0));
  return dt.toISOString();
}

export function parseCzechPremiere(text: string): string | null {
  const t = text.trim().toLowerCase();
  const m = t.match(/(\d{1,2})\.\s*([a-záéíóúěřťďňů]+)\s+(\d{4})/i);
  if (m) {
    const day = Number(m[1]);
    const mon = MONTHS[m[2]];
    const year = Number(m[3]);
    if (mon && day >= 1 && day <= 31) {
      return toIsoUtcNoon(year, mon, day);
    }
  }
  const m2 = t.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (m2) {
    const day = Number(m2[1]);
    const month = Number(m2[2]);
    const year = Number(m2[3]);
    return toIsoUtcNoon(year, month, day);
  }
  return null;
}

function parseMonthYear(text: string): { month: number; year: number } | null {
  const lower = text.toLowerCase().trim();
  const exact = lower.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (exact) {
    return { month: Number(exact[2]), year: Number(exact[3]) };
  }
  for (const [name, mon] of Object.entries(MONTHS)) {
    if (name.length < 3) continue;
    const re = new RegExp(`${name}\\s+(\\d{4})`, 'i');
    const mm = lower.match(re);
    if (mm) return { month: mon, year: Number(mm[1]) };
  }
  return null;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function parseMedkDateLine(line: string): string | null {
  const m = line.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (m) {
    return toIsoUtcNoon(Number(m[3]), Number(m[2]), Number(m[1]));
  }
  const lower = line.toLowerCase();
  for (const [name, mon] of Object.entries(MONTHS)) {
    if (name.length < 3) continue;
    const re = new RegExp(`\\b${name}\\s+(\\d{4})`, 'i');
    const mm = lower.match(re);
    if (mm) {
      const year = Number(mm[1]);
      return toIsoUtcNoon(year, mon, 1);
    }
  }
  return null;
}

export function parseMedkDateRange(line: string): { start: string; end: string } | null {
  const parts = line.split(/\s*-\s*/);
  if (parts.length < 2) return null;
  const a = parseMonthYear(parts[0]);
  const b = parseMonthYear(parts[1]);
  if (!a || !b) return null;
  if (a.year === b.year && a.month === b.month) return null;
  return {
    start: toIsoUtcNoon(a.year, a.month, 1),
    end: toIsoUtcNoon(b.year, b.month, lastDayOfMonth(b.year, b.month)),
  };
}

export function parseDokoranRange(text: string): { start: string; end?: string } | null {
  const re =
    /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}),\s*(\d{1,2}):(\d{2})/;
  const m = text.replace(/\u00a0/g, ' ').match(re);
  if (!m) return null;
  const sy = Number(m[3]);
  const sm = Number(m[2]);
  const sd = Number(m[1]);
  const ey = Number(m[8]);
  const em = Number(m[7]);
  const ed = Number(m[6]);
  return { start: toIsoUtcNoon(sy, sm, sd), end: toIsoUtcNoon(ey, em, ed) };
}

export function parseHcbSidebarDate(text: string, reference: Date): string | null {
  const raw = text.replace(/<[^>]+>/g, ' ');
  const combined = raw.replace(/\s+/g, ' ').trim().toLowerCase();
  if (combined.includes('včera') || combined.includes('vcera')) {
    const d = new Date(reference);
    d.setUTCDate(d.getUTCDate() - 1);
    return toIsoUtcNoon(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  if (combined.includes('dnes')) {
    return toIsoUtcNoon(reference.getUTCFullYear(), reference.getUTCMonth() + 1, reference.getUTCDate());
  }
  const m = raw.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (m) {
    return toIsoUtcNoon(Number(m[3]), Number(m[2]), Number(m[1]));
  }
  return null;
}
