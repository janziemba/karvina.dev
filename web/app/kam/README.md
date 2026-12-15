# Kam v Karviné v Next.js: `/kam`

Projekt na rozcestníku karvina.dev (viz `../../../README.md`). Jsou v něm **jen akce**: seznam (`/kam`), kalendář (`/kam/kalendar`),
stránka události (`/kam/udalost/[slug]`), hlavička s přepínačem seznam/kalendář a filtry. Projekt se dřív jmenoval Karviňok (`/karvinok`)
a obsahoval i zprávy a počasí; ty jsou dnes samostatné projekty ([`../zpravy`](../zpravy/README.md), `/zpravy`, za heslem, a
[`../pocasi`](../pocasi/README.md), `/pocasi`). Heslo, přihlášení a nasazení jsou společné pro celý web, popsané v
`../../../README.md`; akce, kalendář a stránka události jsou veřejné.

Kde co leží: stránky jsou v této složce (`page.tsx`, `kalendar/`, `udalost/[slug]/`), komponenty v `_components/`, logika bez Reactu v
`_lib/` (`paths.ts` je jediné místo, kde se jmenuje předpona `/kam`; složka `app/kam` a `slug` v `project.ts` se musí jmenovat stejně).
`layout.tsx` přidává jen počítadlo navštívených stránek (pro odkaz „Zpět na seznam“) a patičku; **react-query tu není potřeba**, události
se načítají na serveru a žádný sdílený hook se tu nevolá. `project.ts` je karta na rozcestníku s přesměrováním starých adres. Co používá
víc projektů (hlavička `PageHeader`, `Badge`, `Poster`, `TileGrid`, `FilterControls`, `Providers`, `PageError`), je v `../_components/`.
Kořenový `yarn typecheck` složku `web/` ignoruje (je v `exclude` kořenového `tsconfig.json`; web má vlastní `yarn typecheck`) a kořenový
`yarn test` z ní spouští jen testy projektu `odpad`.

> **Popisy níže** vznikly, když byl Karviňok celý web (`/`, `/kalendar`, `/zpravy`, `/udalost/…`). Dnes mají akce
> předponu `/kam`, zprávy `/zpravy` a počasí `/pocasi`, a soubory jsou v `app/kam`, `app/zpravy`, `app/pocasi` a `app/_components`.
> Staré adresy přesměrují na nové (307, i s dotazem), takže dříve sdílené odkazy fungují. Záložky Akce / Zprávy / Počasí zmizely.

## Co se sdílí s kořenem repa

Kód z `../lib` se importuje přímo (`@lib/*`) a sdílí ho se scrapery (`server/`, `scripts/`) a s testy v kořeni: dotazy do Supabase a
hooky pro zprávy, počasí, varování a briefing, filtry, formátování, kalendář, radar, `.ics`. `eventCategory.ts`, `targetAudience.ts`,
`weatherIcon.ts` a `newsCategoryIcon.ts` importují ikony z `lucide-react`. Ve `../` je kvůli webu jen `tsconfig.json` (`exclude`) a
`.gitignore` (`.next/`, `web/next-env.d.ts`, `*.tsbuildinfo`).

Dvě podmínky, aby to fungovalo:

- **`@tanstack/react-query`, `@supabase/supabase-js` a `lucide-react` jsou ve `web/package.json` a `../lib` je bere odtud** (`resolveAlias` v
  `next.config.ts` a `paths` v `tsconfig.json`). Hooky v `../lib` a `Providers` ve `web/` se musí dostat na jednu kopii
  `react-query` (jinak „No QueryClient set“) a nic se nehledá v kořenovém `node_modules`, který na Vercelu není nainstalovaný.
  Ověřeno kopií repa bez kořenového `node_modules` a bez kořenového `.env`: `yarn install --frozen-lockfile` a `yarn build` ve
  `web/` prošly a stránky fungují.
- **Dva veřejné klíče Supabase jsou pojmenovaně v `env:` v `next.config.ts`**, protože Next vkládá do prohlížeče jen
  `NEXT_PUBLIC_*` a hooky ve `../lib` čtou `process.env.EXPO_PUBLIC_*`. Tyto dvě hodnoty (URL a publishable klíč) jsou tedy
  záměrně v klientském balíčku. Nikdy tam nedávat celé `process.env` ani kořenový `.env` (jsou v něm tajné klíče). Předpona
  `EXPO_PUBLIC_` zůstala z doby, kdy tu byla Expo aplikace; je nastavená na Vercelu, v GitHubu i ve scraperech, takže se
  přejmenovává na všech těch místech najednou.

## Jak je to rozdělené mezi server a prohlížeč

| Stránka | Server (ISR, 5 min) | Prohlížeč |
| --- | --- | --- |
| `/kam`, `/kam/kalendar` | načte události, do HTML dá první dny / aktuální měsíc **bez filtrů** | vykreslí živou obrazovku z dat, která dostal, s filtry z URL |
| `/zpravy` (dnes projekt `../zpravy`) | načte články a čísla Zpravodaje, do HTML dá 20 nejnovějších bez filtrů | totéž |
| `/kam/udalost/[slug]` | celá stránka včetně `og:` tagů, skutečný 404 | lightbox, `.ics`, zpět |
| `/pocasi` (dnes projekt `../pocasi`) | jen obal a stav načítání | Open-Meteo, ČHMÚ a radar |

Filtry jsou v URL (`?kategorie=…`) a cachovaná stránka je nezná. Proto je `useSearchParams` pod `Suspense`: v HTML je
kopie bez filtrů, prohlížeč ji po načtení nahradí živou verzí. Změny filtrů, měsíce a dne jdou přes `history.replaceState`
(Next je promítne do `useSearchParams`), nic se nenaviguje a nic se znovu nenačítá. Počasí zůstává v prohlížeči
záměrně: kdyby se Open-Meteo volalo ze serveru, mění se, kdo požadavky posílá (a v HTML by byla předpověď, což dnes není).

## Co bylo ověřeno

Při přepisu webu se každá stránka zkoušela v Chromiu (Playwright, 390 a 1280 px) a testy chování; skripty jsou jen v dočasném
adresáři, v repu nejsou. Porovnání s původní aplikací, která už v repu není, se tu nedrží, zůstává v historii gitu.

- **HTML bez JavaScriptu:** `og:` tagy události, skutečný 404 s `noindex`, události v seznamu a kalendáři, články ve zprávách.
- **Filtry v URL** u seznamu, kalendáře i zpráv (chip, hledání, „Zrušit filtry“, reload s URL, přepínač seznam/kalendář nese filtry);
  rychlé psaní do hledání neztrácí znaky; postupné načítání dnů; po návratu z detailu zůstanou načtené dny i scroll
  (odkazem i tlačítkem Zpět v prohlížeči).
- **Cachovaná stránka z „včerejška“** (hodiny prohlížeče posunuté o den): po načtení správné „Dnes“, včerejší události pryč,
  tečka čerstvosti zčervená, žádná chyba hydratace; u zpráv se stáří řídí hodinami prohlížeče.
- **Počasí:** hodiny 12→24, přehrávání radaru, odkazy, legenda podle šířky, výpadek Open-Meteo a „Zkusit znovu“.
- **Heslová brána** (produkční build, testovací heslo; **historické:** tehdy chránila celý web, dnes jen `/zpravy`, viz `../../../README.md`): bez cookie 307 na `/prihlaseni` s `noindex` pro každou stránku včetně stránky
  události a včetně předrenderovaných; chybné heslo = hláška a žádná cookie, správné = návrat na původní adresu s dotazem; cookie je
  `httpOnly`/`Lax`/30 dní a není to heslo; vymyšlená cookie neprojde; přesměrování mimo web (`//evil`, `https://evil`, `/\evil`) se
  zablokuje; po zahřátí cache stejná adresa bez cookie pořád přesměruje; bez `WEBSITE_PASSWORD` je zamčeno vše; se `SITE_ACCESS=public` (dnes `DISABLE_PASSWORD_GATE=1`)
  se nic neptá; statické soubory a `robots.txt` zůstávají otevřené. Celý web po přihlášení bez chyby v konzoli.
- **Výpadek databáze** u stránky události: HTTP 500, chyba se necachuje, `retry()` po zotavení načte data.
- **Přehrávač ranního přehledu** (s namockovaným dnešním `latest.json`): tlačítko se přepne na „Ranní přehled“ přesně na 520 px,
  přepis, přehrání a pauza fungují (**historické:** zvuk tehdy přežil přepnutí Akce → Zprávy; přehrávač je dnes jen na stránce Zprávy a při odchodu z ní se zvuk zastaví).
- **Výstrahy ČHMÚ a výhled deště** (mock souboru výstrah: platná výstraha + předběžné varování, zastaralý soubor, chybějící
  soubor; mock srážek v odpovědi Open-Meteo): bloky i text se vykreslí správně.
- **Stránka události** po všech změnách (lightbox, `.ics`, odkazy, zpět, související termíny): beze změny.
- **Celý web projitý** (záložky, přepínač, filtry, události tam a zpět): žádná chyba ani 404 v konzoli. `yarn dev` bez varování
  na všech trasách. Kořenový `app/error.tsx` zkoušen při simulovaném výpadku databáze ve vývojovém režimu (HTTP 500, po zotavení
  „Zkusit znovu“ načte seznam bez přenačtení stránky).
- **Velikost JS** před událostí `load` (gzip): seznam a kalendář 269 kB, zprávy 257 kB, počasí 234 kB, událost 153 kB
  (po načtení se v Next dotáhne ještě prefetch dalších tras).
- Build a server v `TZ=Pacific/Auckland` (tam je už sobota 12.) vyrobí HTML seznamu a kalendáře shodné s pražským: „pátek 11. prosince“,
  shodné do posledního znaku; stránka události vykreslí pražský čas.
- **Klíče:** v klientském balíčku jsou jen dvě záměrně vložené veřejné hodnoty; hodnoty tajných klíčů z kořenového `.env`
  (hledáno podle hodnoty) tam nejsou, ani názvy `service_role`, `OPENROUTER`, `ELEVENLABS` (řetězec `sb_secret_` je v kódu
  `supabase-js`, který kontroluje předponu klíče).

## Záludnosti, na které jsme narazili

1. **`revalidate` samo nestačí.** Na dynamické trase nedělá nic, dokud stránka nemá `generateStaticParams` (stačí `return []`).
2. **`loading.tsx` by z 404 udělal 200** (po zahájení streamování nejde stavový kód změnit). Segment události ho nemá.
3. **404 se cachuje 5 minut**, i neexistující slugy (každý dostane vlastní záznam). Před nasazením rozmyslet.
4. **Funkce se nedají předat z serverové komponenty do klientské** (ikony se předávají jako hotový prvek, `Poster` bere `fallback`).
5. **Hodnota importovaná z modulu s `'use client'` je na serveru odkaz, ne hodnota.** `PAGE_SIZE` ze `NewsScreen` udělal
   `slice(0, NaN)`, takže v HTML nebyl ani jeden článek, bez chyby a bez varování. Konstanty patří do běžného modulu.
6. **`reset()` v `error.tsx` data nenačte znovu**, jen znovu vykreslí chybový výstup. Pro „Zkusit znovu“ je správné `retry()`.
7. **Sdílený `lib/` čte čas sám** (`dayHeadingPrague`, `dateRangeBounds` volají `new Date()`) a nejde mu předat `now`. Proto se
   živá obrazovka vykresluje v prohlížeči a server posílá jen kopii bez filtrů. HTML tak ukazuje den serveru, dokud se stránka
   nenačte (cachované HTML může být staré hodiny i dny: `stale-while-revalidate` je rok). **Stejná latentní vada je na stránce
   události: „Další termíny“ filtruje server podle svého „dnes“ a nepřekreslují se.**
8. **Ovládané pole vázané na URL ztrácí znaky.** Next aplikuje `replaceState` v přechodu (po ~10 ms), takže `SearchField` drží
   vlastní text a za URL se řídí jen při změně zvenčí.
9. **Prohlížeč neřekne, jestli před stránkou byla jiná stránka tohoto webu.** `history.length` počítá i weby, odkud návštěvník
   přišel. `NavTracker` (30 řádků) proto počítá stránky navštívené na webu. Slabé místo: přímé otevření a pak „Další termíny“
   (`replace`) napočítá 2 a tlačítko by vedlo ven z webu.
10. **Sdílený kód mimo adresář vyžaduje `turbopack.root` na kořen repa**, takže bundler sleduje celé repo. Do budoucna by se `lib/`
    mělo vyčlenit do balíčku (workspace) a rozdělit `events.ts` (dotazy bez hooků + hooky).
11. **Šířky řídí CSS, ne měření.** Počty sloupců dělají container queries (prahy jsou odvozené z vnitřní šířky kontejneru, bez
    okrajů a odsazení) a radar je box s poměrem stran a vrstvami v procentech; nic se neměří v JavaScriptu.
12. **`EventCard` je klientská komponenta** kvůli zapamatování scrollu před odchodem ze seznamu (`onOpen`); celý seznam tak jde i do
    klientského JS. HTML `/` má 258 kB (45 kB gzip), protože události jdou v datech stránky a navíc v kopii bez filtrů.
13. **`next dev` zapisuje do složky `AGENTS.md`** s pokyny pro AI agenty. V `next.config.ts` je vypnuté (`agentRules` a
    `experimental.agentUpgrade`).
14. **Štítek se v HTML zalamuje.** Když se štítek („Krimi a nehody“) nevejde do úzkého sloupce karty, zalomí se popisek na druhý
    řádek (+16 px na kartě). Řeší `whitespace-nowrap`. Projevilo se jen na 672 px u zpráv; kontrola přes řadu šířek takové věci chytá,
    dva snímky 390 a 1280 ne.
15. **Hluboký odkaz na filtr bliká.** `/kam?kategorie=kino` nebo `/kam/kalendar?mesic=…` ukáže nejdřív HTML bez filtrů a po načtení se přepne
    na filtrovanou verzi.
16. **Build potřebuje dosažitelný Supabase a obě proměnné.** `/`, `/kalendar` a `/zpravy` se předrenderují při buildu (a `env:` se vkládá
    při buildu), takže build bez databáze selže.
17. Drobnosti: odkazy jsou skutečné `<a>` (funguje prostřední tlačítko a „kopírovat adresu“), lightbox je nativní
    `<dialog>` a na kartu v seznamu se dá přejít i klávesnicí se zapamatováním scrollu.

## Neověřeno

- Vše běželo jen v Chromiu. Safari, Firefox a skutečný telefon ne. Lightbox: zavření kliknutím na pozadí a dotyková gesta ne.
- Přehrávání briefingu proběhlo s vyrobeným tichým souborem (WAV pod názvem `.mp3`), ne se skutečným MP3 od ElevenLabs.
- Výstrahy a výhled deště jsou ověřené jen přes mock (skutečná výstraha dnes neplatí).
- Čtečka obrazovky a klávesnice jen v lightboxu (Esc, fokus).
- **Náhledy odkazů** fungují u veřejných stránek (`og:` tagy jsou v HTML); u Zpráv ne, ty jsou za heslem. Vzhled stránky 404 je dnes
  výchozí stránka Next.
- Brána je zkoušená lokálně (produkční build, Playwright), ne na Vercelu; chování `proxy` před cachí CDN na Vercelu jsem neověřil, jen
  podle dokumentace Next, že běží před vykreslením.
- Zastaralý slug se vykreslí pod starou adresou; lepší by bylo přesměrování (301) a `canonical`.
- Nasazení (Vercel), CI brána (typecheck, test, build) pro `web/`, `sitemap`/`robots`, regresní sada Playwright v repu.
- Počasí v HTML: server posílá jen stav načítání (viz výše).
