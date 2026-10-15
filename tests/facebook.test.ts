import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';
import {
  cardsToEvents,
  isFacebookPhotoUrl,
  mainSection,
  parseFbDateText,
  photoFileName,
  pickEventImage,
  type FbPhoto,
  type RawFbCard,
} from '../server/sources/facebook';
import { cardIsOver, cardStartYmd } from '../scripts/lib/fbCard.mjs';

// Trimmed copies of real cards + detail pages scraped from Facebook (October 2026).
const cards: RawFbCard[] = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'facebook-cards.json'), 'utf8'));

describe('Facebook date parsing', () => {
  afterEach(() => mock.timers.reset());

  it('reads Czech dates with weekday, year and time', () => {
    assert.deepEqual(parseFbDateText('Pondělí 26. října 2026 v 15:30 až 17:00 CET'), {
      start: '2026-10-26T12:00:00.000Z',
      time: '15:30',
    });
  });

  it('reads short card dates and assumes the current year', () => {
    const now = new Date();
    const parsed = parseFbDateText('Pá, 30. 10. v 19:00 CET\nAkustika');
    assert.equal(parsed?.time, '19:00');
    assert.equal(parsed?.start.slice(0, 4), String(now.getFullYear()));
    assert.equal(parsed?.start.slice(5, 10), '10-30');
  });

  it('turns "Právě probíhá" into today (Prague) – but only when allowed', () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-11T22:30:00Z') }); // already the 12th in Prague
    assert.equal(parseFbDateText('Právě probíhá\nFestival')?.start, '2026-10-12T12:00:00.000Z');
    assert.equal(parseFbDateText('Právě probíhá\nFestival', { allowOngoing: false }), null);
  });

  it('cuts a detail page above the "suggested events" section', () => {
    const text = 'Úterý 13. října 2026 v 16:00\nProhlídka\nNavrhované události\nPrávě probíhá\nJiná akce';
    assert.equal(mainSection(text), 'Úterý 13. října 2026 v 16:00\nProhlídka\n');
    assert.equal(mainSection('bez doporučení'), 'bez doporučení');
  });
});

describe('cardsToEvents', () => {
  it('does not mistake another event\'s "Právě probíhá" in the suggestions for this event\'s date', () => {
    // Every one of these detail pages contains a "Právě probíhá" suggestion further down.
    for (const c of cards) assert.match(c.detail?.bodyText ?? '', /Právě probíhá/);

    const byTitle = new Map(cardsToEvents(cards).map((e) => [e.title, e]));
    assert.equal(byTitle.get('Kácení Májky 2026')?.start.slice(0, 10), '2026-05-30');
    assert.equal(byTitle.get('Oslava 100 let založení SDH Hasiči Karviná Ráj')?.start.slice(0, 10), '2024-05-18');
    assert.equal(byTitle.get('Kouzelný svět knih aneb Z kapsáře našich knihovnic')?.start.slice(0, 10), '2026-10-26');
  });

  it('prefers the detail page date and time over the card', () => {
    const e = cardsToEvents(cards).find((x) => x.title.startsWith('Kouzelný svět knih'));
    assert.equal(e?.time, '15:30');
    assert.equal(e?.sourceLabel, 'Regionální knihovna Karviná (Facebook)');
  });
});

// ── Images ──────────────────────────────────────────────────────────────────
// The photos below are the ones the scraper found on the real "Plener 2026" page (October 2026),
// minus the signed query strings. Its cover is small, so thumbnails of other events are larger.

const cdn = (file: string, ctp = '') => `https://scontent-prg1-1.xx.fbcdn.net/v/t39.30808-6/${file}?stp=dst-jpg_tt6${ctp}`;
const COVER_FILE = '810813796_1533090402192697_8195990277062960810_n.jpg';
const COVER_URL = cdn(COVER_FILE, '&ctp=s947x491');

const photo = (url: string, size: [number, number], extra: Partial<FbPhoto> = {}): FbPhoto => ({
  url,
  width: size[0],
  height: size[1],
  linkedEventId: null,
  belowSuggestions: false,
  ...extra,
});

const plenerPhotos: FbPhoto[] = [
  photo(cdn(COVER_FILE), [320, 166]), // the blurred header backdrop: the same photo, drawn a second time
  photo(COVER_URL, [947, 491]), // 464 977 px²
  // "Navrhované události": thumbnails of other events, all larger than the cover
  photo(cdn('830573574_1564864258772253_3727168763416874350_n.jpg', '&ctp=s720x720'), [720, 720], { linkedEventId: '1100129412290432', belowSuggestions: true }),
  photo(cdn('825266606_122215820636502088_4556225297545596198_n.jpg', '&ctp=s689x689'), [689, 689], { linkedEventId: '1416464570658014', belowSuggestions: true }),
  photo(cdn('729437924_1404868024804638_7647616693024407527_n.png', '&ctp=s720x720'), [720, 720], { linkedEventId: '985891944414799', belowSuggestions: true }),
];

function plener(photos: FbPhoto[] | undefined = plenerPhotos, listingImage: string | null = null): RawFbCard {
  return {
    fbId: '1885439759291769',
    cardText: 'Právě probíhá\nPlener 2026\nMasarykovo náměstí 9/7, 733 01 Karviná, Česko',
    imageUrl: listingImage,
    pageLabel: 'Regionální knihovna Karviná',
    detail: { photos, bodyText: 'Plener 2026\nÚterý 13. října 2026 v 9:00\nNavrhované události\nPrávě probíhá\nJiná akce' },
  };
}

describe('Facebook event images', () => {
  it('takes the event\'s own cover although a suggested event\'s thumbnail is larger (Plener 2026)', () => {
    // This is the bug: the biggest photo of the page was a concert poster from the suggestions.
    assert.equal(pickEventImage(plener()), COVER_URL);
    assert.equal(cardsToEvents([plener()])[0].imageUrl, COVER_URL);
  });

  it('has no image rather than another event\'s when the page shows no cover', () => {
    assert.equal(pickEventImage(plener(plenerPhotos.slice(2))), undefined);
    assert.equal(cardsToEvents([plener(plenerPhotos.slice(2))])[0].imageUrl, undefined);
  });

  it('ignores a photo linked to another event, whatever its position', () => {
    const linked = photo(cdn('other_1_1_n.jpg'), [1200, 630], { linkedEventId: '555' });
    assert.equal(pickEventImage(plener([linked])), undefined);
  });

  it('ignores photos below the suggestions heading, whether or not they are links', () => {
    const below = photo(cdn('below_1_1_n.jpg'), [1200, 630], { belowSuggestions: true });
    assert.equal(pickEventImage(plener([below])), undefined);
  });

  it('accepts a photo that links to the event itself', () => {
    const own = photo(COVER_URL, [947, 491], { linkedEventId: '1885439759291769' });
    assert.equal(pickEventImage(plener([own])), COVER_URL);
  });

  it('does not take the blurred backdrop or an avatar for a cover', () => {
    const backdropAndAvatar = [photo(cdn(COVER_FILE), [320, 166]), photo(cdn('avatar_1_1_n.jpg'), [60, 60])];
    assert.equal(pickEventImage(plener(backdropAndAvatar)), undefined);
  });

  it('picks the largest of several own photos', () => {
    const photos = [photo(cdn('a_1_1_n.jpg'), [500, 500]), photo(cdn('b_1_1_n.jpg'), [1920, 1080]), photo(cdn('c_1_1_n.jpg'), [800, 600])];
    assert.equal(pickEventImage(plener(photos)), cdn('b_1_1_n.jpg'));
  });

  describe('with the listing thumbnail', () => {
    const thumbnail = cdn(COVER_FILE, '&ctp=s235x162');

    it('uses it when the page has no usable cover (or was not scraped at all)', () => {
      assert.equal(pickEventImage(plener([], thumbnail)), thumbnail);
      assert.equal(pickEventImage(plener(plenerPhotos.slice(2), thumbnail)), thumbnail);
      assert.equal(pickEventImage({ ...plener(undefined, thumbnail), detail: null }), thumbnail);
    });

    it('prefers the full-size cover when it is the same photo', () => {
      assert.equal(pickEventImage(plener(plenerPhotos, thumbnail)), COVER_URL);
    });

    it('trusts the listing over a page "cover" that is another photo, and says so', () => {
      // e.g. Facebook changes its markup and a suggestion no longer looks like one
      const stranger = photo(cdn('830573574_1564864258772253_3727168763416874350_n.jpg', '&ctp=s720x720'), [720, 720]);
      const warn = mock.method(console, 'warn', () => {});
      try {
        assert.equal(pickEventImage(plener([stranger], thumbnail)), thumbnail);
        assert.equal(warn.mock.callCount(), 1);
        assert.match(String(warn.mock.calls[0].arguments[0]), /not the photo the listing shows/);
      } finally {
        warn.mock.restore();
      }
    });
  });

  it('never returns anything that is not a displayable Facebook photo', () => {
    const lookaside = 'https://lookaside.fbsbx.com/lookaside/crawler/media/?media_id=1885439759291769';
    assert.equal(isFacebookPhotoUrl(lookaside), false); // an HTML redirect page, not an image
    assert.equal(isFacebookPhotoUrl('https://static.xx.fbcdn.net/rsrc.php/v4/y1/r/icon.png'), false);
    assert.equal(isFacebookPhotoUrl(COVER_URL.replace('https:', 'http:')), false);
    assert.equal(isFacebookPhotoUrl('javascript:alert(1)'), false);
    assert.equal(isFacebookPhotoUrl('not a url'), false);
    assert.equal(isFacebookPhotoUrl(COVER_URL), true);

    assert.equal(pickEventImage(plener([photo(lookaside, [1200, 630])], lookaside)), undefined);
  });

  it('reads the file name of a photo without its query string', () => {
    assert.equal(photoFileName(COVER_URL), COVER_FILE);
    assert.equal(photoFileName('nonsense'), '');
  });

  it('gives no image for cards scraped without photos', () => {
    for (const e of cardsToEvents(cards)) assert.equal(e.imageUrl, undefined);
  });
});

describe('past-card detection (decides which detail pages are worth a visit)', () => {
  const TODAY = '2026-10-15';

  it('reads the date the same way parseFbDateText does, on real cards', () => {
    for (const card of cards) {
      const parsed = parseFbDateText(card.cardText);
      // parseFbDateText may report "today" for an ongoing event; compare the others.
      if (!parsed || /Právě probíhá/i.test(card.cardText)) continue;
      const year = parsed.start.slice(0, 4);
      const expected = parsed.start.slice(0, 10);
      // the helper assumes the year of the day it is given, like the parser assumes the current one
      assert.equal(cardStartYmd(card.cardText, `${year}-10-15`), expected, card.cardText.split('\n')[0]);
    }
  });

  it('flags an event with an explicit past year, and a dated one earlier this year', () => {
    assert.ok(cardIsOver('So, 18. 5. 2024\nOslava 100 let založení SDH', TODAY));
    assert.ok(cardIsOver('So, 30. 5.\nKácení Májky 2026', TODAY));
    assert.ok(cardIsOver('Pondělí 5. října 2026 v 15:30', TODAY));
  });

  it('keeps today, the future and next year', () => {
    assert.ok(!cardIsOver('Čt, 15. 10. ve 19:00 CEST\nAkustika', TODAY));
    assert.ok(!cardIsOver('Pá, 30. 10. ve 19:00 CET\nAkustika', TODAY));
    assert.ok(!cardIsOver('Pá, 8. 1. 2027\nNovoroční koncert', TODAY));
  });

  it('never flags an ongoing event or one with further dates, whatever the first date is', () => {
    assert.ok(!cardIsOver('Právě probíhá\nFestival', TODAY));
    assert.ok(!cardIsOver('Po, 12. 10. ve 0:00 CEST a 19 dalších\nŘíjen s Leonardem', TODAY));
  });

  it('does not flag a card whose date it cannot read', () => {
    assert.ok(!cardIsOver('Nějaká událost bez data', TODAY));
    assert.ok(!cardIsOver('', TODAY));
    assert.ok(!cardIsOver('32. 13.\nNesmysl', TODAY)); // not a calendar date
  });

  it('on the real fixture cards flags exactly the past ones', () => {
    const over = cards.filter((c) => cardIsOver(c.cardText, TODAY)).map((c) => c.cardText.split('\n')[0].replace(/\u00a0/g, ' '));
    assert.deepEqual(over, ['So, 18. 5. 2024', 'So, 30. 5.']);
  });
});
