/**
 * Czech as a radio host says it. The speech model reads "19. října" unreliably (some voices say the digits), so
 * everything the broadcast says aloud is written out; the date is built here rather than left to the language model.
 */
const WEEKDAYS = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'] as const;

/** "první" to "třicátý první" in the genitive, which "dnes je pondělí devatenáctého října" asks for. */
const DAYS_GENITIVE = [
  'prvního', 'druhého', 'třetího', 'čtvrtého', 'pátého', 'šestého', 'sedmého', 'osmého', 'devátého', 'desátého',
  'jedenáctého', 'dvanáctého', 'třináctého', 'čtrnáctého', 'patnáctého', 'šestnáctého', 'sedmnáctého',
  'osmnáctého', 'devatenáctého', 'dvacátého', 'dvacátého prvního', 'dvacátého druhého', 'dvacátého třetího',
  'dvacátého čtvrtého', 'dvacátého pátého', 'dvacátého šestého', 'dvacátého sedmého', 'dvacátého osmého',
  'dvacátého devátého', 'třicátého', 'třicátého prvního',
] as const;

const MONTHS_GENITIVE = [
  'ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince',
] as const;

/** `2026-10-19` → "pondělí devatenáctého října". The year is left out, as a radio host would. */
export function spokenDate(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${ymd}`);
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Noon UTC is the same calendar day everywhere, so the weekday does not depend on the machine's time zone.
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay()];
  const dayWords = DAYS_GENITIVE[day - 1];
  const monthWords = MONTHS_GENITIVE[month - 1];
  if (!dayWords || !monthWords) throw new Error(`Not a calendar date: ${ymd}`);
  return `${weekday} ${dayWords} ${monthWords}`;
}
