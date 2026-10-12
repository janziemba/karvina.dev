---
name: Kam v Karviné
description: A calm, dense, dark noticeboard of what is on in Karviná, one amber accent over night-slate, hairline-bordered square tiles.
colors:
  night-slate: "#020617"
  panel-slate: "#0f172a"
  raised-slate: "#1e293b"
  hairline-slate: "#334155"
  muted-slate: "#475569"
  quiet-text: "#94a3b8"
  body-text: "#cbd5e1"
  strong-text: "#e2e8f0"
  paper-white: "#ffffff"
  lamp-amber: "#f59e0b"
  lamp-amber-text: "#fbbf24"
  amber-wash: "#fde68a"
  amber-heading: "#fef3c7"
  fault-rose: "#fca5a5"
  poster-scrim: "rgba(0, 0, 0, 0.95)"
  price-green: "#6ee7b7"
  cat-koncerty: "#4c1d95"
  cat-divadlo: "#881337"
  cat-predstaveni: "#701a75"
  cat-kino: "#172554"
  cat-sport: "#064e3b"
  cat-vystavy: "#451a03"
  cat-prednasky: "#082f49"
  cat-kurzy: "#1a2e05"
  cat-ostatni: "#292524"
  aud-deti: "#831843"
  aud-mladistvi: "#312e81"
  aud-dospeli: "#134e4a"
  aud-seniori: "#7c2d12"
typography:
  display:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: "36px"
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "28px"
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "1.375"
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "1.625"
  control:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: "20px"
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
rounded:
  square: "0px"
  focus: "2px"
  panel: "8px"
  pill: "9999px"
spacing:
  hair: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  event-card:
    backgroundColor: "{colors.panel-slate}"
    textColor: "{colors.paper-white}"
    rounded: "{rounded.square}"
    padding: "12px 16px"
    height: "120px"
  filter-panel:
    backgroundColor: "{colors.panel-slate}"
    textColor: "{colors.body-text}"
    rounded: "{rounded.square}"
    padding: "16px"
  chip:
    backgroundColor: "{colors.raised-slate}"
    textColor: "{colors.strong-text}"
    typography: "{typography.control}"
    rounded: "{rounded.square}"
    padding: "0 14px"
    height: "44px"
  chip-active:
    backgroundColor: "{colors.lamp-amber}"
    textColor: "{colors.amber-wash}"
    typography: "{typography.control}"
    rounded: "{rounded.square}"
    padding: "0 14px"
    height: "44px"
  input-search:
    backgroundColor: "{colors.night-slate}"
    textColor: "{colors.strong-text}"
    rounded: "{rounded.square}"
    padding: "8px 48px 8px 12px"
    height: "44px"
  button-primary:
    backgroundColor: "{colors.lamp-amber}"
    textColor: "{colors.amber-wash}"
    typography: "{typography.body}"
    rounded: "{rounded.square}"
    padding: "0 20px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.raised-slate}"
    textColor: "{colors.strong-text}"
    typography: "{typography.control}"
    rounded: "{rounded.square}"
    padding: "0 16px"
    height: "44px"
---

# Design System: Kam v Karviné

## Overview

**Creative North Star: "The Town Noticeboard"**

Kam v Karviné looks like a local noticeboard that happens to be lit for the evening: a near-black slate field, a single amber lamp for everything interactive or important, and a grid of plainly bordered tiles pinned in order, day by day, with today first. It is a place to scan, not a place to admire. The product's promise is completeness and trust, so the interface takes the posture of a civic board: nothing glossy, nothing that competes with the listings themselves.

The mood is calm, dense, and trustworthy. Information carries the page; colour is used as a code (one hue per category, one per audience) and as one amber accent for the "you can act here" signal. There are no shadows, gradients, or decorative flourishes, and depth is conveyed only by a stepped slate ladder and hairline borders. Typography is the platform's own system sans, so the board feels native on every device and never loads a font.

Because the same code ships to web, iOS, and Android, the design is one shared language rather than three native dialects. Layouts are narrow-first and centre into a 1024px column on wide screens. The one local touch is voice, not decoration: today's heading reads "Dnes v Karviné" and carries a small amber square, the lamp that marks where you are.

**Key Characteristics:**
- Night-slate field with a stepped slate ladder instead of shadows
- One amber accent, reserved for interaction, focus, and headings of structure
- Square corners and 1px hairline borders on every surface, list, filters, and detail page alike
- Colour-coded category and audience badges as a quiet legend, not decoration
- System font stack: 14 to 16px for reading and controls, 12px only for badges, one 30px page title
- Content-first: posters are evidence on the tile, never a hero; the list leads with today

## Colors

A single-hue neutral (Tailwind slate) carries the page, one amber carries action, and two small families of dark-tinted badge colours encode categories and audiences.

### Primary
- **Lamp Amber** (#f59e0b): The one accent. Focus ring, active-filter border (as a 20% wash), spinner, the disclosure chevrons, the skip-link, and the small square beside today's heading. Its rarity on a screen is the point.
- **Lamp Amber Text** (#fbbf24): Amber when it must be read as text on slate, always an interactive element: the "← Zpět na seznam" link, the venue and rating links, "Zrušit filtry".
- **Amber Wash** (#fde68a): Text on an active amber chip and on the "Na stránky pořadatele" button; also the focus outline on the skip-link.
- **Amber Heading** (#fef3c7): Retired from headings. Day and section headings are now Paper White so amber only ever means interactive; the token stays for a warm text step if one is needed.

### Neutral
- **Night Slate** (#020617): The page, status bar, theme-color, the search input, and image wells behind posters.
- **Panel Slate** (#0f172a): Tile and filter-panel fill at 40 to 60% opacity over Night Slate.
- **Raised Slate** (#1e293b): Idle chips and secondary buttons.
- **Hairline Slate** (#334155): Borders on inputs and idle chips; the placeholder-image glyph. Section dividers use slate-800 (#1e293b) hairlines.
- **Muted Slate** (#475569): Reserved step in the ladder; rarely used directly.
- **Quiet Text** (#94a3b8): Placeholder, metadata labels (Místo, Datum), icon strokes, last-updated line.
- **Body Text** (#cbd5e1): Descriptions, venue, filter labels, helper copy.
- **Strong Text** (#e2e8f0): Idle chip labels, input text, buttons.
- **Paper White** (#ffffff): Event titles and the page title.

### Signal
- **Fault Rose** (#fca5a5): Error messages only.
- **Price Green** (#6ee7b7): The "Vstupné" (admission) value only.
- **Poster Scrim** (rgba(0, 0, 0, 0.95)): The full-screen poster viewer's backdrop; the only near-black that is not Night Slate.

### Category and audience codes
Each category has a dark tint fill at 50 to 70% opacity with a lighter 100-step text and a 700-step border at about 50%: koncerty violet, divadlo rose, představení a show fuchsia, kino blue, sport emerald, výstavy amber-brown, přednášky a besedy sky, kurzy a workshopy lime, ostatní stone. Audiences use the same recipe: děti pink, mládež indigo, dospělí teal (hidden on tiles because it is the default), senioři orange. The hex values in the frontmatter are the dark fill step of each family; use the full class recipe in `lib/eventCategory.ts` and `lib/targetAudience.ts` for badges.

### Named Rules
**The One Lamp Rule.** Amber is the only accent and it means "you can act here" or, once per screen, "this is today". It is never used for headings, never for category coding, and the category hues never imitate it (the výstavy badge is the one near neighbour and stays brown-dark).

**The Legend, Not Rainbow Rule.** Category and audience colours are a legend. They appear only inside small badges and active chips, never as backgrounds of tiles, headings, or sections.

## Typography

**Display Font:** System UI sans (San Francisco, Segoe UI, Roboto, with Helvetica Neue and Arial fallbacks)
**Body Font:** The same system sans
**Label/Mono Font:** The same system sans

**Character:** One family, no custom font, so the board loads instantly and feels native on iOS, Android, and every desktop. Hierarchy comes from weight (400, 500, 600, 700) and size, with white reserved for titles and headings and slate for everything else.

### Hierarchy
- **Display** (700, 30px/36px, -0.025em tracking): The "Kam v Karviné" page title only.
- **Headline** (600, 20px/28px): Day headings on the list ("Dnes v Karviné · pondělí 12. října") and "Další termíny" on the detail page, white.
- **Title** (600, 18px, 1.375 leading): Event title on a tile, white, three lines at most.
- **Body** (400, 16px, 1.625 leading): Page subline, detail-page rows and description. The description is capped at 42rem (about 70 characters). Tile meta (time, venue) and the updated-at line are 14px.
- **Control** (500, 14px): Chips, buttons, disclosure rows, filter labels.
- **Label** (500, 12px): Category and audience badges only. Nothing is smaller than 12px.

### Named Rules
**The Quiet Type Rule.** Type stays plain and the floor is firm: 16px for reading, 14px for controls and meta, 12px for badges only, never 10px. There is exactly one large moment per screen (the page title on the list, the event title on a detail page); everything else sits between 12 and 20px.

## Layout

Single column, centred. The list page is a `max-w-5xl` (1024px) container with 16px side gutters, 24px top padding, and 80px bottom padding. The page leads with what is on today: a compact header (title, one-line subline, updated-at), one row of filters, a one-line "Dlouhodobé akce · N" disclosure, then the days. Rhythm comes from three steps: 16px between header, filters, and disclosure; 32px before the first day; 40px between days; inside a day, 12px between heading and tiles and between tiles.

Each day is a grid of event tiles: one column below a 640px container width and two above it, measured from the container, not the window. Tiles in a row share a height. There are no horizontal rails; nothing on the list scrolls sideways. Long-running events (exhibitions and similar) sit behind the disclosure and open into the same grid, staying open when they are all a filter leaves. Month headers appear in the flow with a 1px divider when the month changes, and the list ends with a plain "To je všechno, co zatím víme."

The filters are one row of toggle chips (Dnes, Zítra, Víkend, Tento týden) plus a "Filtry" button that opens a bordered panel with search, category, and audience. The panel opens by itself when any of those is active and a "Zobrazeno X z Y" line with "Zrušit filtry" appears under the row. Chip groups wrap; they never scroll sideways.

The event detail page is one narrow column: back link, badges, title, source, poster (half-width on web), label/value rows, description, the "Na stránky pořadatele" and "Do kalendáře" buttons, and a "Další termíny" grid of tiles. There is no tab bar (hidden) and no persistent header. Every interactive element is at least 44px tall.

## Elevation & Depth

Flat by design. Depth is expressed with a stepped slate ladder (Night Slate page, Panel Slate tiles, Raised Slate controls) and 1px hairline borders; there are no shadows, blurs, or glows anywhere.

### Named Rules
**The Flat-By-Default Rule.** Surfaces never lift. State changes are expressed by border colour and a tint (the active chip's amber border plus 20% amber fill), not by elevation.

## Shapes

Square, everywhere. Tiles, filter panel, inputs, chips, badges, buttons, the poster frame, and the poster viewer's close button all have 0px radius and 1px borders; the system reads as a printed grid of notices. The one softening is the 2px radius on the global focus outline.

## Components

### Event Tile
- **Shape:** Square (0px), 1px slate-800 border, 120px minimum height, horizontal. One design for the list, the long-running grid, and "Další termíny".
- **Background:** Panel Slate at 60% over Night Slate.
- **Poster well:** 112px wide, Night Slate at 40%, poster shown `contain` so nothing is cropped; a missing poster shows a 28px slate-600 "image off" glyph.
- **Content (16px inset, vertically centred):** a meta line with the time in Strong Text semibold and the venue in Body Text (the date range for long-running events and in "Další termíny"; a 00:00 time is never shown), then the title in white 18px semibold, then the badge row.
- **Interaction:** the whole tile is one link; its screen-reader label is title, category, audience (if not adult), time, and venue.

### Filter Row and Panel
- **Row:** four toggle chips and a "Filtry" button (bordered, slate-600, with a sliders icon and chevron; amber wash and a count when category, audience, or search is on). Chips wrap onto a second line on narrow screens.
- **Panel:** Panel Slate at 40%, 1px hairline border, 16px padding, 16px between groups. Labels in Body Text 14px above each group: Hledat, Kategorie, Pro koho.
- **Status:** "Zobrazeno X z Y" in Body Text 14px beside an amber underlined "Zrušit filtry" link, only while a filter is on (announced politely).

### Chips
- **Idle:** Raised Slate fill, 1px Hairline Slate border, 14px Strong Text label, 44px tall, 14px side padding, square.
- **Active (date):** 1px Lamp Amber border, 20% amber fill, Amber Wash label.
- **Active (category, audience):** The item's own badge recipe (dark tint fill, light text, tinted border) so the chip doubles as the legend.
- **Behaviour:** A toggle with `aria-pressed`: tap to switch on, tap again to switch off. There is no "Vše" chip.

### Badges
- **Style:** Square, 1px tinted border, dark tint fill, 100-step text at 12px, with a 12px icon; padding 8px by 2px.
- **Rule:** Adult audience is the default and is never shown. On the detail page they are links that filter the list, with a 44px hit area around the visible badge.

### Search Input
- **Style:** Night Slate fill, 1px Hairline border, 44px tall, 16px Strong Text, Quiet Text placeholder, and a 44px clear (×) button inside the right edge once there is text. It matches title, description, venue, source, category, and audience names.
- **Focus:** global 2px Lamp Amber outline, 2px offset.

### Disclosure Row
- **Style:** Panel Slate at 40%, 1px slate-800 border, 44px tall, 16px Strong Text semibold label with a count ("Dlouhodobé akce · 5") and an amber chevron.

### Buttons
- **Primary ("Na stránky pořadatele", detail page):** Amber 15% fill, 1px amber border at 70%, Amber Wash 16px semibold label, 48px tall, 20px side padding, with a leading icon.
- **Secondary ("Do kalendáře"):** Slate 900 at 60% fill, 1px slate-700 border, Strong Text label, 48px tall, with a leading icon. The "Zrušit filtry" button in the empty state uses the Raised Slate flavour.
- **Link:** Lamp Amber Text, underlined when it opens an external destination, with a 44px hit area.

### Navigation
There is no navigation chrome. A "← Zpět na seznam" amber text link leads back; a skip-link ("Přeskočit na obsah") slides in on focus as a square amber rectangle with Night Slate text.

### States
- **Loading:** a centred amber spinner with "Načítám události…" in Body Text on Night Slate; loading more days shows a small spinner labelled "Načítám další dny".
- **Empty:** centred Body Text and, when a filter caused it, a "Zrušit filtry" button.
- **Error:** Fault Rose text in plain Czech, never the raw error message, and a retry button.
- **End of list:** a centred "To je všechno, co zatím víme." in Quiet Text.

## Do's and Don'ts

### Do:
- **Do** keep the page Night Slate (#020617) and step up through Panel Slate and Raised Slate for surfaces.
- **Do** keep amber for interaction and focus, plus the one square beside today's heading, and keep the 2px amber focus ring on every focusable control.
- **Do** keep corners at 0px and borders at 1px on every surface, the detail page included.
- **Do** show category in every tile badge row and hide the audience badge when it is the adult default.
- **Do** use the system font stack, 16px for reading, 14px for controls and meta, 12px for badges only, with a single large title per screen.
- **Do** make every interactive element at least 44px tall.
- **Do** put the time first on a tile and hide a 00:00 time.
- **Do** set times, dates, and months in Czech and in the Europe/Prague time zone, with plain Czech copy.
- **Do** preserve `prefers-reduced-motion` behaviour: state changes should not rely on animation.

### Don't:
- **Don't** add shadows, blurs, gradients, or glows to create depth.
- **Don't** use amber for headings, category coding, or anything that is not interactive; don't put category hues on tile backgrounds, headings, or sections.
- **Don't** crop posters (they are shown `contain`); don't let a poster become a full-bleed hero.
- **Don't** introduce rounded or pill shapes anywhere.
- **Don't** add a kicker or eyebrow above a heading, or horizontal scrolling rails, or an "all" chip beside a toggle that already clears itself.
- **Don't** add a custom font or display type; this board is plain on purpose.
- **Don't** hide that data is dated: keep the "Naposledy aktualizováno" line visible.
