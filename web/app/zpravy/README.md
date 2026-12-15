# Zprávy z Karviné v Next.js: `/zpravy` (za heslem)

Projekt na rozcestníku karvina.dev (viz `../../../README.md`). Zprávy z Karviné a okolí z místních zdrojů (články z tabulky `news`,
čísla Karvinského zpravodaje), filtry (zdroj, téma, období, „Včetně okolí“) a přehrávač ranního přehledu. Dřív to byla stránka
Karviňoku (`/karvinok/zpravy`, ta přesměruje na `/zpravy`); o sdružených popisech a ověřování z doby přepisu viz `../kam/README.md`.

- **Je to jediný projekt za heslem.** `passwordPaths: ['/zpravy']` v `project.ts` si vezme brána (`../../proxy.ts`, `../../lib/siteGate.ts`).
  Důvod: zdroje zpráv povolují jen osobní a nekomerční použití. Chrání se stránka, ne data (viz „Heslo“ v `../../../README.md`).
- **Ranní přehled** se skládá ze zpráv, proto je přehrávač (`_components/BriefingPlayer.tsx`) jen tady, vedle nadpisu, a při odchodu ze
  stránky se zvuk zastaví.
- **Stránky:** `page.tsx` načte články a čísla Zpravodaje na serveru (ISR, 5 minut) a do HTML dá 20 nejnovějších bez filtrů; filtry jsou
  v URL a živou obrazovku s nimi vykreslí prohlížeč (stejně jako u akcí). `_lib/paths.ts` je jediné místo, kde se jmenuje předpona `/zpravy`.
- **`layout.tsx`** obaluje stránku `Providers` (react-query pro sdílené hooky `useBriefing`) a patičkou. Hlavička `_components/NewsHeader.tsx`
  skládá sdílený `../_components/PageHeader.tsx`; karty, štítky a dlaždice jsou v `../_components/`.
- Za `error.tsx` stojí sdílená `../_components/PageError.tsx`.
