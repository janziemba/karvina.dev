---
name: Kam v Karviné
description: A bright, clean daily listing of what is on in Karviná. White cards on a cool canvas, Figtree type, and three accents that each mean one thing (blue act, green add, red today).
colors:
  canvas: "#f3f5f8"
  surface: "#ffffff"
  muted: "#eef1f5"
  line: "#e3e7ed"
  line-strong: "#d3d9e2"
  field: "#858fa2"
  ink: "#0f172a"
  ink-2: "#475467"
  ink-3: "#5f6b7e"
  blue-50: "#eef3ff"
  blue-100: "#dce6ff"
  blue-200: "#bccfff"
  blue-500: "#2f62ea"
  blue-600: "#1f4fd6"
  blue-700: "#1a42b4"
  green-50: "#e7f6ee"
  green-600: "#0f7d4c"
  green-700: "#0b6a40"
  red-500: "#de2b44"
  red-600: "#c21d35"
typography:
  display:
    fontFamily: "Figtree_700Bold"
    fontSize: "32px"
    lineHeight: "36px"
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Figtree_700Bold"
    fontSize: "28px"
    lineHeight: "34px"
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Figtree_700Bold"
    fontSize: "20px"
    lineHeight: "28px"
  card-title:
    fontFamily: "Figtree_600SemiBold"
    fontSize: "17px"
    lineHeight: "22px"
  body:
    fontFamily: "Figtree_400Regular"
    fontSize: "16px"
    lineHeight: "1.625"
  control:
    fontFamily: "Figtree_500Medium"
    fontSize: "15px"
  meta:
    fontFamily: "Figtree_400Regular"
    fontSize: "14px"
    lineHeight: "20px"
  label:
    fontFamily: "Figtree_500Medium"
    fontSize: "13px"
    lineHeight: "16px"
rounded:
  pill: "9999px"
  card: "16px"
  control: "12px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "28px"
  section: "40px"
components:
  event-card:
    backgroundColor: "{colors.surface}"
    border: "1px {colors.line}"
    rounded: "{rounded.card}"
    minHeight: "120px"
  chip:
    backgroundColor: "{colors.surface}"
    border: "1px {colors.line-strong}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.pill}"
    height: "44px"
  chip-active:
    backgroundImage: "linear-gradient(to bottom, {colors.blue-500}, {colors.blue-600})"
    textColor: "#ffffff"
    typography: "{typography.control}"
    rounded: "{rounded.pill}"
    height: "44px"
  button-primary:
    backgroundImage: "linear-gradient(to bottom, {colors.blue-500}, {colors.blue-600})"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    height: "48px"
  button-calendar:
    backgroundImage: "linear-gradient(to bottom, {colors.green-600}, {colors.green-700})"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    height: "48px"
  today-marker:
    backgroundImage: "linear-gradient(to bottom, {colors.red-500}, {colors.red-600})"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
  badge-category:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  badge-audience:
    backgroundColor: "{colors.green-50}"
    textColor: "{colors.green-700}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
  input-search:
    backgroundColor: "{colors.surface}"
    border: "1px {colors.field}"
    rounded: "{rounded.control}"
    height: "48px"
---

# Design System: Kam v Karviné

## Overview

**Creative North Star: "The Town Noticeboard, in Daylight"**

Kam v Karviné is still a noticeboard: one list of everything on in town, day by day, today first. It is now set in daylight. White cards sit on a cool, light canvas; posters and film stills bring the colour; the interface itself stays quiet so the listings carry the page. It should feel modern and tidy without looking generated: no decorative blobs, no gradient text, no tinted hero, no rainbow of category colours.

Colour in the chrome is a signal, never decoration. There are exactly three accents and each has one job: **blue** means you can act or something is selected, **green** means add it or who it is for, **red** means today (or something to clear or fix). A reader learns the code in one visit.

The same code ships to web, iOS and Android, so the system is one shared language. Layouts are narrow-first and centre into a 1024px column on wide screens.

**Key characteristics:**
- Light canvas (`#f3f5f8`) with white surfaces and 1px hairlines instead of shadows
- Figtree in four static weights; hierarchy from weight and size, ink for titles, two greys for everything else
- Three semantic accents (blue, green, red), all at least 4.5:1 for text
- Gradients only on filled accent controls, as a subtle same-hue top-to-bottom shade
- Rounded and soft: pills for chips and badges, 16px cards, 12px buttons and fields
- Images are never cropped: shown whole over a blurred copy of themselves

## Colors

### Neutrals
- **Canvas** (`#f3f5f8`): The page, under every list and detail view; also the recessed filter panel.
- **Surface** (`#ffffff`): Cards, the header band, the info card, chips at rest, the search field.
- **Muted** (`#eef1f5`): Category badges, count pills, icon tiles, the poster well behind an image.
- **Line** (`#e3e7ed`): Card borders, the header band's bottom edge, dividers inside the info card.
- **Line Strong** (`#d3d9e2`): Chip borders and the month divider.
- **Field** (`#858fa2`): The search input border; 3.3:1 on white so the field reads as a field.
- **Ink** (`#0f172a`): Titles, headings, chip labels, values.
- **Ink 2** (`#475467`): Sub-lines, descriptions, panel labels, the "Zobrazeno" count.
- **Ink 3** (`#5f6b7e`): Venue, metadata, the updated line, placeholders, small labels, icons at rest.

### Accents
- **Blue** (`#1f4fd6`, gradient from `#2f62ea`): Times on cards, date ranges, links, the selected chip, the "Filtry" count bubble, the primary button, chevrons, the focus ring and the skip-link. `blue-50`/`blue-100`/`blue-200` are the pressed, hover and "filters on" tints.
- **Green** (`#0b6a40`, gradient from `#0f7d4c`): The "Do kalendáře" button, the audience badge (green-50 fill, green-700 text), the admission price, and the dot beside "Naposledy aktualizováno" while the data is fresh.
- **Red** (`#c21d35`, gradient from `#de2b44`): The "Dnes" marker on today's heading, "Zrušit filtry", error messages, and the updated-line dot once a daily scrape has been missed (`isFreshUpdate`, 36 hours; 2 hours on the weather page, whose data is polled every 15 minutes).

### Named Rules
**The Three Signals Rule.** Blue, green and red are the only hues in the interface, and each keeps its meaning everywhere. Don't use red as a general highlight or blue for decoration, and don't add a fourth accent.

**The Legend Is Grey Rule.** Categories are told apart by icon and label, not colour. Category badges are neutral; only the audience badge is tinted (green), and the adult default is never shown.

**The Contrast Floor.** Every text/fill pair is at least 4.5:1, including the lighter top of each gradient: white on blue-500 5.2, on green-600 5.2, on red-500 4.6; blue-600 on white 6.7; green-700 on white 6.2; red-600 on white 6.0; ink-3 on canvas 4.9. Re-check before adding a pair.

## Typography

**Family:** Figtree (Google Fonts), static weights 400, 500, 600 and 700 from `@expo-google-fonts/figtree`, loaded with `useFonts` in `app/_layout.tsx`. Native waits for the files; on the web the server render puts `@font-face` (with `font-display: swap`) and preload links into the page head, so nothing blocks.

**One family per weight.** React Native cannot pick a weight out of a family, so each weight is its own family and its own class: `font-sans` (400), `font-sans-medium` (500), `font-sans-semibold` (600), `font-sans-bold` (700). Never combine them with `font-medium`/`font-semibold`/`font-bold`: the web would draw fake bold on top (the page sets `font-synthesis: none` as a guard) and Android may fall back to the system font. On the web each family also carries a system fallback stack (the `@variant web` block in `global.css`); native gets the bare name.

**Every `Text` needs a font class.** React Native text does not inherit a font from the page, and React Native Web sets its own system font on every text node.

### Hierarchy
- **Display** (700, 32/36, tight tracking): "Kam v Karviné" on the list.
- **Title** (700, 28/34, tight tracking): the event title on its detail page.
- **Headline** (700, 20/28): day headings, "Další termíny"; "Popis" is 18px.
- **Card title** (600, 17/22): event titles on cards, three lines at most.
- **Body** (400, 16, 1.625 for descriptions): sub-lines and descriptions; descriptions stop at 42rem.
- **Control** (500, 15): chips and the "Filtry" button. Buttons use 600 at 16.
- **Meta** (400, 14): venue line, updated line, counts; the time inside it is 600 blue with tabular figures.
- **Label** (500, 13/16): badges; info-card labels use 400 at 13.

Nothing is smaller than 12px (the count bubble); reading text is 16px.

## Layout

The list page opens with a full-width white **header band** (bottom hairline): title, one-line sub-line, the updated line with its freshness dot, then the filters. The band stays compact so today's heading is near the top. Everything below sits on the canvas inside a `max-w-5xl` column with 16px gutters: the long-running disclosure, then the days, 40px apart. A month change gets a small label with a hairline running to the right.

Each **day** is a heading row (today's red "Dnes" marker plus "v Karviné · čtvrtek 15. října", or the plain heading for other days, and an event count such as "8 akcí" on the right) above a grid of cards: one column below a 640px container width, two above it, 12px gaps, equal heights per row (`TileGrid`). Nothing scrolls sideways; chip groups wrap.

The **detail page** has a slim white band with "Zpět na seznam", then on the canvas: badges, the title, the source line, then the poster and the info card. On phones they stack; from 768px the poster takes two fifths beside the info card and the buttons. The action buttons sit right under the facts, before the description, so the organiser link is reachable without scrolling through long text. "Další termíny" closes the page in the same card grid.

The **calendar** (`/kalendar`) shares the header band and the filters with the list; its month and selected day live in the URL (`mesic`, `den`). Below the band: the month name with "Dnes" and the previous/next arrows, the month grid, then the selected day as the usual day heading and card grid, and the long-running disclosure for exhibitions that overlap the month. The data holds only what has not finished yet, so the calendar never goes back before the current month nor forward past the last month that has an event.

Every interactive element is at least 44px tall (buttons 48px).

## Elevation & Depth

Flat. Depth comes from white surfaces on the canvas and 1px hairlines; there are no drop shadows. State shows through tint and border: a pressed card or row takes `blue-50`, a hovered card or chip on the web takes a `blue-200` border, the "Filtry" button takes `blue-50` with a `blue-200` border while filters are on.

### Named Rules
**The One Gradient Role Rule.** Gradients appear only on filled accent controls: the selected chip, the primary and calendar buttons, the "Dnes" marker. They run top to bottom within one hue (`bg-linear-to-b from-blue-500 to-blue-600` and the green/red equivalents). Never put a gradient on a surface, background, header, text or border. On native, Uniwind turns these classes into React Native's `experimental_backgroundImage`.

## Shapes

- **Pill** (full radius): chips, badges, count pills, the "Dnes" marker, the back link's pressed state.
- **Card** (16px): event cards, the long-running row, the filter panel, the info card, poster frames.
- **Control** (12px): buttons, the search field, the retry button, icon tiles in the info card.

## Components

### Event Card (`components/EventCard.tsx`)
White, 16px radius, 1px line border, at least 120px tall, horizontal. One design for days, long-running events and "Další termíny". A 112px poster column on the left, then a meta line (time in blue semibold with tabular figures, or the date range for long-running events and "Další termíny"; a 00:00 time is never shown; venue in ink-3), the title, and the badges. The whole card is one link with a composed screen-reader label.

### Poster (`components/Poster.tsx`)
The image is shown whole (`contain`) over a blurred, enlarged copy of itself, so landscape stills and portrait posters both fill the frame. With no image, or when a signed Facebook link has expired (`onError`), the frame shows the category icon on muted grey. On the detail page the frame takes the image's own ratio, clamped between square (phones) or 3:4 (wide screens) and 16:9.

### Badge (`components/Badge.tsx`)
Pill, 13px medium label with a 13px icon. Neutral for the category, green for the audience. On the detail page badges are links to the filtered list, with a 44px hit area.

### Chips and the filter panel (`components/FilterBar.tsx`)
- **Chip at rest:** white, 1px line-strong border, ink label, 44px tall pill.
- **Chip selected:** blue gradient, white label (and white icon). It is a toggle with `aria-pressed`; tapping again clears it. There is no "Vše" chip.
- **"Filtry" button:** a chip with the sliders icon and a chevron; while search, category or audience is on it turns `blue-50` with a blue count bubble.
- **Panel:** canvas fill, 1px line border, 16px radius and padding, 20px between groups, labels in ink-2 semibold: Hledat, Kategorie, Pro koho.
- **Search field:** white, 1px field border, 12px radius, 48px, search icon on the left, a 48px clear button on the right once there is text.
- **Status line:** "Zobrazeno X z Y" in ink-2 and a red "Zrušit filtry" with an X, only while a filter is on (announced politely).

### Day Heading (`components/DaySection.tsx`)
Today: red gradient "Dnes" pill followed by "v Karviné · čtvrtek 15. října" (the screen-reader label is the full "Dnes v Karviné · …"). Other days: the plain heading ("Zítra · pátek 16. října"). The count on the right uses `eventCountLabel` (1 akce, 2–4 akce, 5+ akcí).

### Long-running Disclosure (`components/LongRunningSection.tsx`)
White card row, 56px, "Dlouhodobé akce" with a grey count pill and a blue chevron. Open, it shows "Výstavy a podobné akce na delší období." and the card grid.

### View Switch (`components/ViewSwitch.tsx`)
A two-segment pill on the title row of the header band: "Seznam" and "Kalendář". The current view is the blue gradient segment (`aria-current="page"`); the other is plain. Below 520px wide only the icons show, each with its label for screen readers. The filters travel across; the date range does not (the calendar's month is its date).

### Month Calendar (`components/MonthCalendar.tsx`)
One white card, 16px radius, cells separated by 1px hairlines, Monday first (Po … Ne). Days before today and the neighbouring months' days sit on the canvas with ink-3 numbers; days before today are not tappable and show nothing. Today's number is the red gradient pill; the selected day has a `blue-50` cell and a blue pill. Events carry no colour: neutral chips, time in blue semibold, as on the cards.
- **Wide (container 640px and up):** each cell is at least 148px tall and lists up to three chips (time and title, one line) and a blue "+N další" that selects the day. Chips are 28px tall, a deliberate exception to the 44px rule because seven columns do not fit more; the same events are full cards in the day list below. The number row is the 44px button that selects the day.
- **Narrow:** a cell is one 56px button with the number and up to three blue dots; the events appear in the day list below.
- Events that run over several days show on each of their days.

### Info Card (detail page)
White card of rows divided by hairlines: a 36px muted icon tile, a 13px label (Místo, Datum, Vstupné, Formát, Znění, Přístupnost, ČSFD, i-divadlo) and the value. Rows that open an external page (maps, ČSFD, i-divadlo) are links across their full width, with the value in underlined blue and an external-link icon. The price is green.

### Buttons
- **Primary ("Na stránky pořadatele"):** blue gradient, white 16px semibold label with an external-link icon, 48px, 12px radius.
- **Calendar ("Do kalendáře"):** the same in green.
- **Secondary (retry, the empty state's "Zrušit filtry"):** white, 1px line-strong border, 12px radius, blue or red label.
- Full width and stacked on phones, side by side from 640px.

### Briefing player (`components/BriefingPlayer.tsx`)
In the header band, opposite the title, on every section: a secondary button (white, 1px line-strong border, 12px radius, 44px, blue 16px semibold "Ranní přehled" with a play or pause icon and the length in ink-3) and a 44px icon button for the transcript ("Přepis", blue-50 fill when open). The transcript opens as a canvas-coloured panel on its own line under the title row, so the band only grows while it is open. The pair is absent unless a briefing exists for today (Prague); it never shows a dead or yesterday's button. While the audio loads the icon is a small blue spinner; after a failure the label becomes "Zkusit znovu". One audio element serves the whole site, so playback continues when the section tab changes. Nothing plays by itself.

### Weather page (`app/(tabs)/pocasi.tsx`)
The header band is the same, with the third section tab "Počasí" and no filters. Below it, on the canvas, each block is a headline (20px bold) above a white 16px card: the warnings list (a quiet one-line card when nothing applies), "Teď v Karviné" (temperature and sky, then facts in a grid), the next two hours of rain (one sentence and 15-minute bars), the rain radar, then hourly and 7-day forecasts side by side from about 900px and stacked below, and air quality. All of it is neutral: ink on white, grey icon tiles, and no hue marks temperature, rain, air quality or warning level. A graded value is shown by words and by how many steps of a bar are filled (air quality six, warnings three), never by colour, because the three accents each keep one meaning. The hourly forecast is a wrapping grid of twelve hours with a button for twelve more, not a sideways rail. Open question: whether the highest warning level may take the red accent.
The radar is a cropped 120 × 80 km window of ČHMÚ's frame over a muted ground, with rings every 25 km, a dot for Karviná and a few labelled towns; a transparent frame with no colour means no rain. Play/pause is a 44px button; nothing animates by itself.

### Navigation
There is no tab bar and no persistent header: the sections (Akce, Zprávy, Počasí) are tabs under the title in the header band, and the list and the calendar are switched with the View Switch in the same band. "Zpět na seznam" with a chevron sits in the detail page's white band. The skip-link ("Přeskočit na obsah") slides in on focus as a blue rounded rectangle with white text. The focus ring is a 2px blue outline, 2px offset, following each element's radius.

### States
- **Loading:** a blue spinner and "Načítám události…" in ink-2 on the canvas; more days load with a small blue spinner.
- **Empty:** centred ink-2 text and, when a filter caused it, a secondary "Zrušit filtry" button.
- **Error:** red text in plain Czech, never the raw error, and a retry button.
- **End of list:** "To je všechno, co zatím víme." in ink-3.

## Do's and Don'ts

### Do:
- **Do** keep the canvas light and the surfaces white, separated by hairlines.
- **Do** keep blue for acting and selection, green for adding and audience, red for today, clearing and errors.
- **Do** put a `font-sans*` class on every `Text` and `TextInput`, and pick the weight with the family class.
- **Do** check contrast (4.5:1 for text) for any new colour pair, including the light end of a gradient.
- **Do** show images whole; let the blurred backdrop fill the frame.
- **Do** keep every interactive element at least 44px tall and keep the focus ring visible.
- **Do** keep the "Naposledy aktualizováno" line visible; the dot only adds to it.
- **Do** set times, dates and months in Czech and in Europe/Prague time; keep copy plain Czech.
- **Do** keep colour values for icons and inline styles in `lib/theme.ts`, in step with `global.css`.

### Don't:
- **Don't** add drop shadows, glows, blurs on surfaces, or gradients outside filled accent controls.
- **Don't** colour category badges, card backgrounds or headings; don't add a fourth accent.
- **Don't** use `font-medium`, `font-semibold` or `font-bold`, or a second typeface.
- **Don't** crop posters on cards or turn a poster into a full-bleed hero.
- **Don't** add eyebrows above headings, horizontal scrolling rails, or a "Vše" chip.
- **Don't** grow the header band: today's events must stay near the top.
