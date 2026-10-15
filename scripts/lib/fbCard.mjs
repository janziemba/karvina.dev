/**
 * Reads the date out of a Facebook event card on a listing page, so scripts/scrape-facebook.mjs can
 * tell a past event from an upcoming one before it spends a detail-page visit on it.
 *
 * Plain JavaScript on purpose: the script runs as a child process under node, without a TypeScript
 * loader. The rules mirror `parseFbDateText` in server/sources/facebook.ts (tests/facebook.test.ts
 * checks both against the same cards).
 */

const CZ_MONTHS = {
  ledna: 1, února: 2, března: 3, dubna: 4, května: 5, června: 6,
  července: 7, srpna: 8, září: 9, října: 10, listopadu: 11, prosince: 12,
};

/** @returns {string | null} `YYYY-MM-DD`, or null when the numbers are not a calendar date */
function ymd(year, month, day) {
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The first date on the card as `YYYY-MM-DD`. A card shows the year only for another year than the
 * current one ("So, 18. 5. 2024" vs "So, 30. 5."), so a date without a year belongs to `todayYmd`'s year.
 *
 * @param {string} cardText
 * @param {string} todayYmd today in Europe/Prague, `YYYY-MM-DD`
 * @returns {string | null}
 */
export function cardStartYmd(cardText, todayYmd) {
  const t = cardText.replace(/ /g, ' ');

  const named = t.match(/(\d{1,2})\.\s+([a-záéíóúůěřťďňšžčý]+)\s+(\d{4})/i);
  const month = named ? CZ_MONTHS[named[2].toLowerCase()] : undefined;
  if (named && month) {
    const date = ymd(Number(named[3]), month, Number(named[1]));
    if (date) return date;
  }

  const numeric = t.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (numeric) {
    const date = ymd(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
    if (date) return date;
  }

  const short = t.match(/(\d{1,2})\.\s*(\d{1,2})\./);
  if (short) return ymd(Number(todayYmd.slice(0, 4)), Number(short[2]), Number(short[1]));

  return null;
}

/**
 * True only when the card clearly describes an event that is over. Cards that are ongoing
 * ("Právě probíhá") or have further dates ("… a 19 dalších", where the first date is just the
 * earliest of many) are never reported as over, and neither is a card without a readable date.
 *
 * @param {string} cardText
 * @param {string} todayYmd today in Europe/Prague, `YYYY-MM-DD`
 */
export function cardIsOver(cardText, todayYmd) {
  if (/Právě probíhá|a\s+\d+\s+dalš/i.test(cardText)) return false;
  const start = cardStartYmd(cardText, todayYmd);
  return start !== null && start < todayYmd;
}
