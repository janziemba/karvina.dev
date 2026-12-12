# Web Kam v Karviné v Next.js

Přepis celého webu z Expo na Next.js 16, zatím na větvi a nenasazený. Přepsané je všechno, co návštěvník vidí: seznam (`/`),
kalendář (`/kalendar`), zprávy (`/zpravy`), počasí (`/pocasi`), stránka události (`/udalost/[slug]`), hlavička, záložky, filtry
a přehrávač ranního přehledu. Web je **za heslem na serveru** (viz „Heslo“); původní `SiteLock` z Expo se nepřenáší. Kořenový
`yarn typecheck`, `yarn test` i `eas-deploy.yml` složku `web/` ignorují (je v `exclude` kořenového `tsconfig.json`).

## Spuštění

```sh
cd web
yarn install
# .env.local: jen dvě veřejné hodnoty z kořenového .env (Next kořenový .env nečte, tajné klíče sem nepatří)
grep '^EXPO_PUBLIC_SUPABASE' ../.env > .env.local
echo 'WEBSITE_PASSWORD=zvolte-heslo' >> .env.local   # bez něj je web zamčený a nedá se přihlásit
# (pro vývoj bez hesla místo toho: echo 'SITE_ACCESS=public' >> .env.local)
yarn build && yarn start -p 3100    # nebo `yarn dev`
```

## Co se sdílí s Expo appkou

Kód z `../lib` se importuje přímo (`@lib/*`): dotazy do Supabase a hooky pro zprávy, počasí, varování a briefing,
filtry, formátování, kalendář, radar, `.ics`. `eventCategory.ts`, `targetAudience.ts`, `weatherIcon.ts` a
`newsCategoryIcon.ts` importují ikony z `lucide-react-native`; web je dostane z `lucide-react` přes alias v
`next.config.ts` a `tsconfig.json` (stejné názvy i props). Ve `../` se nezměnilo nic kromě `tsconfig.json` (`exclude`) a
`.gitignore` (`.next/`, `web/next-env.d.ts`, `*.tsbuildinfo`).

Dvě podmínky, aby to fungovalo:

- **`@tanstack/react-query` a `@supabase/supabase-js` jsou ve `web/package.json` a `../lib` je bere odtud** (`resolveAlias` v
  `next.config.ts` a `paths` v `tsconfig.json`). Hooky v `../lib` a `Providers` ve `web/` se musí dostat na jednu kopii
  `react-query` (jinak „No QueryClient set“) a nic se nehledá v kořenovém `node_modules`, který na Vercelu není nainstalovaný.
  Ověřeno kopií repa bez kořenového `node_modules` a bez kořenového `.env`: `yarn install --frozen-lockfile` a `yarn build` ve
  `web/` prošly a stránky fungují.
- **Dva veřejné klíče Supabase jsou pojmenovaně v `env:` v `next.config.ts`**, protože Next vkládá do prohlížeče jen
  `NEXT_PUBLIC_*` a hooky ve `../lib` čtou `process.env.EXPO_PUBLIC_*`. Tyto dvě hodnoty (URL a publishable klíč) jsou tedy
  záměrně v klientském balíčku, jako v Expo. Nikdy tam nedávat celé `process.env` ani kořenový `.env` (jsou v něm tajné klíče).

## Heslo

Web je soukromý. Hlídá ho `proxy.ts` (dříve `middleware`) na serveru, **dřív než se vykreslí stránka nebo se vrátí cachovaná
kopie**, takže bez cookie nedostane návštěvník nic: ani HTML, ani data, ani náhled odkazu (crawler Facebooku nebo iMessage dostane
přesměrování na přihlášení). Na rozdíl od `SiteLock` v Expo, který jen schoval obrazovku v prohlížeči.

- Přihlašovací stránka `/prihlaseni` (server action), po přihlášení návrat na původní adresu i s dotazem. Cookie `kvk_gate` je
  `httpOnly`, `SameSite=Lax`, 30 dní a obsahuje HMAC hesla, ne heslo. Změna `WEBSITE_PASSWORD` odhlásí všechny.
- **`WEBSITE_PASSWORD`** (běhová proměnná, nesmí být `NEXT_PUBLIC_*` ani v `env:`) je heslo. Bez ní je web zamčený úplně
  (nezamyká se „na otevřeno“). `SITE_ACCESS=public` bránu vypne a web otevře; mění se při buildu (`robots.txt` a `noindex` v
  metadatech), takže po přepnutí je potřeba nové nasazení.
- Dokud je soukromý: hlavička `X-Robots-Tag: noindex, nofollow` na každé odpovědi, `robots.txt` s `Disallow: /` a `noindex` v metadatech.
- **Čeho se to netýká:** data jsou v Supabase čitelná veřejným klíčem (jako dosud, klíč je v balíčku záměrně), brána chrání web, ne
  databázi. **Chybí omezení počtu pokusů**: server action jen zdržuje chybné pokusy o 0,4 s; sdílené počítadlo v serverless prostředí
  není. Jedno sdílené heslo, žádní jednotliví uživatelé.
- Na Vercelu **Hobby neexistuje Password Protection** ([placené rozšíření Pro](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/password-protection)),
  proto je brána v aplikaci. Vercel Authentication (přihlášení účtem Vercelu) je zdarma na všech plánech, ale vstoupí jen členové týmu.

## Nasazení na Vercel (Hobby) a doména karvina.dev

Vercel MCP v tomhle prostředí nebyl k dispozici, kroky jsou proto ručně. Postup:

1. **Projekt:** Import z GitHubu, **Root Directory `web`**, Framework Preset Next.js, Node 22 (z `engines`), volba „Include source files
   outside of the Root Directory“ zapnutá (u nových projektů je výchozí; `web/` čte `../lib`). Install a build příkazy nechat výchozí.
2. **Proměnné** (Production i Preview): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (potřebuje už build) a
   `WEBSITE_PASSWORD` (stejné heslo jako dosud). `SITE_ACCESS` nenastavovat.
3. **Region funkcí** nastavit blízko Supabase projektu (server volá databázi při každém sestavení a obnovení cache).
4. **Ověřit na adrese `*.vercel.app`:** bez cookie přesměrování na `/prihlaseni`, po přihlášení všechny stránky.
5. **Doména:** v projektu přidat `karvina.dev`, u registrátora nastavit záznamy přesně podle hodnot, které Vercel u domény ukáže (A pro
   apex, CNAME pro `www`), odstranit staré AAAA, u Cloudflare vypnout proxy. `.dev` je (podle mých znalostí) jen HTTPS, takže chyba v DNS
   vypadá jako web, který se nenačítá.
6. **Až potom** vypnout `eas-deploy.yml` (jinak se po každém pushi nasazuje i starý web) a případně nechat běžet scrapery v GitHub Actions
   (na hostingu webu nezávisí).
7. **Čeho si všimnout:** Vercel sám nespouští `yarn test` ani typecheck kořene; nechte GitHub Actions jako povinnou kontrolu na `main`.
   Build potřebuje dosažitelný Supabase. Hobby je jen pro nekomerční použití ([Terms](https://vercel.com/legal/terms)).

## Karviná 3D na `/3d`

3D model a hra Karviné je statická stránka (Three.js, bez Reactu) v `public/3d`, na adrese `/3d`. Do Nextu se nezapojuje:
`next.config.ts` jen přepisuje `/3d` na `/3d/index.html` a nastavuje cache. Je za heslem jako zbytek webu (`proxy.ts`).

- **Aktualizace:** po nové verzi projektu (`Karvina-3D/vytvor-web.py` vytvoří `~/Downloads/Karvina-3D-web`) spustit ve `web/`
  `node scripts/karvina-3d.mjs` (případně s cestou ke složce jako argumentem), **potom `node scripts/karvina-3d-lite.mjs`** (zmenšené
  fasády pro telefony, viz níže), pak commit a push. Skript zkopíruje jen změněné
  soubory, smaže ty, které ve zdroji už nejsou, vynechá `.htaccess`, `_headers` a `NAHRAT-NA-WEB.txt` a do `index.html` vloží
  `<base href="/3d/">`. Bez něj by relativní cesty stránky (`js/…`, `data/…`) na `/3d` bez lomítka mířily do kořene webu.
- **Cache:** stránka, skripty a data se ověřují při každé návštěvě (při beze změny jen 304), aby se po aktualizaci nemíchaly nové
  skripty se starými daty; postavy (`humans/`, 240 MB, nemění se) se drží týden.
- **Velikost:** asi 270 MB ve 216 souborech, největší soubor má 10 MB (GitHub odmítá nad 100 MB). Návštěvník na počítači stáhne
  postupně až asi 280 MB, na telefonu asi 140 MB. Hobby má 100 GB Fast Data Transfer za měsíc a po překročení Vercel pozastaví
  celý účet, tedy i ostatní stránky. Za heslem to nehrozí; před zveřejněním webu (`SITE_ACCESS=public`) postavy zmenšit nebo je
  dát na jiný hosting.
- **iPhone a další telefony:** stránka načte všech 50 fotografií fasád (`tex/facade`, 2048 px široké, až 4520 px vysoké) jako
  nekomprimované textury s mipmapami, dohromady asi 0,9 GB paměti GPU. Safari na iPhonu takovou kartu ukončí bez jakékoli chyby
  (hláška „Při opakovaném načítání došlo k potížím“; paměť sdílí CPU a GPU a limit Apple nezveřejňuje). Telefonům (User-Agent s
  `iPhone|iPod|Android|Mobile`) proto `next.config.ts` na adrese `/3d/tex/facade/…` podstrčí kopie široké nejvýš 1024 px z
  `public/3d-lite/` (vyrábí je `scripts/karvina-3d-lite.mjs` přes `sharp`; kód stránky zůstává beze změny a nic v něm na velikosti
  obrázku nezávisí). Měřeno v emulaci telefonu (Chromium, odhad z volání WebGL): odhad texturní paměti 2,24–2,36 GB → 1,73 GB.
  **Neověřeno na skutečném iPhonu.** iPad, který žádá o verzi pro počítač, dostane plné soubory. Dál se dá snížit šířku
  (`MAX_WIDTH` ve skriptu), poslat telefonům menší `humans/index.json` (postavy jsou KTX2/ASTC, asi 0,3 GB) nebo zmenšit základ scény
  přímo v projektu Karvina-3D; to je změna v jejich kódu.
- **Živé autobusy z ODIS** a skutečný pohled Google tu nejsou (stránka je zapíná jen na `localhost`).
- Ověřeno produkčním buildem (`next build` + `next start`, Playwright): bez cookie přesměrování na přihlášení, s cookie se stránka
  i hra načtou, typy souborů (i `.wasm`) a hlavičky cache sedí, `/3d/` přesměruje na `/3d`. Na Vercelu neověřeno.

## Jak je to rozdělené mezi server a prohlížeč

| Stránka | Server (ISR, 5 min) | Prohlížeč |
| --- | --- | --- |
| `/`, `/kalendar` | načte události, do HTML dá první dny / aktuální měsíc **bez filtrů** | vykreslí živou obrazovku z dat, která dostal, s filtry z URL |
| `/zpravy` | načte články a čísla Zpravodaje, do HTML dá 20 nejnovějších bez filtrů | totéž |
| `/udalost/[slug]` | celá stránka včetně `og:` tagů, skutečný 404 | lightbox, `.ics`, zpět |
| `/pocasi` | jen obal a stav načítání | Open-Meteo, ČHMÚ a radar jako v Expo |

Filtry jsou v URL (`?kategorie=…`) a cachovaná stránka je nezná. Proto je `useSearchParams` pod `Suspense`: v HTML je
kopie bez filtrů, prohlížeč ji po načtení nahradí živou verzí. Změny filtrů, měsíce a dne jdou přes `history.replaceState`
(Next je promítne do `useSearchParams`), nic se nenaviguje a nic se znovu nenačítá. Počasí zůstává v prohlížeči
záměrně: kdyby se Open-Meteo volalo ze serveru, mění se, kdo požadavky posílá (a v HTML by byla předpověď, což dnes není).

## Co bylo ověřeno

Každá stránka se porovnala s Expo (Playwright, 390 a 1280 px) a prošla testy chování; skripty jsou jen v dočasném adresáři,
v repu nejsou.

- **Vzhled:** stejné výšky stránek a polohy nadpisů jako v Expo (kromě radaru, viz níže); liší se 0,2–1,5 % pixelů, nejspíš
  vykreslení písma a převzorkování obrázků (po pixelech jsem to neprocházel).
- **HTML bez JavaScriptu:** `og:` tagy události, skutečný 404 s `noindex`, události v seznamu a kalendáři, články ve zprávách.
- **Filtry v URL** u seznamu, kalendáře i zpráv (chip, hledání, „Zrušit filtry“, reload s URL, přepínač seznam/kalendář nese filtry);
  rychlé psaní do hledání neztrácí znaky; postupné načítání dnů; po návratu z detailu zůstanou načtené dny i scroll
  (odkazem i tlačítkem Zpět v prohlížeči).
- **Cachovaná stránka z „včerejška“** (hodiny prohlížeče posunuté o den): po načtení správné „Dnes“, včerejší události pryč,
  tečka čerstvosti zčervená, žádná chyba hydratace; u zpráv se stáří řídí hodinami prohlížeče.
- **Počasí:** hodiny 12→24, přehrávání radaru, odkazy, legenda podle šířky, výpadek Open-Meteo a „Zkusit znovu“.
- **Heslová brána** (produkční build, testovací heslo): bez cookie 307 na `/prihlaseni` s `noindex` pro každou stránku včetně stránky
  události a včetně předrenderovaných; chybné heslo = hláška a žádná cookie, správné = návrat na původní adresu s dotazem; cookie je
  `httpOnly`/`Lax`/30 dní a není to heslo; vymyšlená cookie neprojde; přesměrování mimo web (`//evil`, `https://evil`, `/\evil`) se
  zablokuje; po zahřátí cache stejná adresa bez cookie pořád přesměruje; bez `WEBSITE_PASSWORD` je zamčeno vše; se `SITE_ACCESS=public`
  se nic neptá; statické soubory a `robots.txt` zůstávají otevřené. Celý web po přihlášení bez chyby v konzoli.
- **Výpadek databáze** u stránky události: HTTP 500, chyba se necachuje, `retry()` po zotavení načte data.
- **Prahy šířky:** výška stránek a polohy nadpisů se srovnaly s Expo o jeden pixel pod i nad každým odvozeným prahem (451/452,
  519/520, 575/576, 591/592, 639/640, 671/672, 767/768, 935/936) a na dalších šířkách od 360 do 1024 px (seznam, kalendář, zprávy,
  počasí, událost). Skoky výšky nastávají v obou aplikacích při stejné šířce.
- **Stavy mimo výchozí zobrazení** (390 a 1280 px, výšky shodné): filtry v URL u seznamu, kalendáře i zpráv, otevřený Zpravodaj
  s A4 obálkami, otevřené dlouhodobé akce, „Dalších 12 hodin“, hledání bez výsledků, vybraný den v kalendáři.
- **Přehrávač ranního přehledu** (s namockovaným dnešním `latest.json`): tlačítka mají shodné rozměry a titulek na 390, 519, 520 a
  1280 px (přepnutí na „Ranní přehled“ přesně na 520), shodný přepis, přehrání a pauza, zvuk přežije přepnutí Akce → Zprávy.
- **Výstrahy ČHMÚ a výhled deště** (mock souboru výstrah: platná výstraha + předběžné varování, zastaralý soubor, chybějící
  soubor; mock srážek v odpovědi Open-Meteo): shodné výšky bloků a shodný text.
- **Regrese stránky události** po všech změnách (lightbox, `.ics`, odkazy, zpět, související termíny): beze změny, stejné rozdíly pixelů.
- **Celý web projitý** (záložky, přepínač, filtry, události tam a zpět): žádná chyba ani 404 v konzoli. `yarn dev` bez varování
  na všech trasách. Kořenový `app/error.tsx` zkoušen při simulovaném výpadku databáze ve vývojovém režimu (HTTP 500, po zotavení
  „Zkusit znovu“ načte seznam bez přenačtení stránky).
- **Velikost JS** před událostí `load` (gzip): seznam a kalendář 269 kB, zprávy 257 kB, počasí 234 kB, událost 153 kB.
  Celá Expo appka: 877 kB (čerstvý export, jeden balíček pro všechny stránky; po načtení se v Next dotáhne ještě prefetch dalších tras).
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
9. **`router.canGoBack()` v prohlížeči není.** `NavTracker` (30 řádků) počítá stránky navštívené v appce. Slabé místo: přímé
   otevření a pak „Další termíny“ (`replace`) napočítá 2 a tlačítko by vedlo ven z webu.
10. **Sdílený kód mimo adresář vyžaduje `turbopack.root` na kořen repa**, takže bundler sleduje celé repo (včetně `ios/`).
    Skutečná migrace by měla `lib/` vyčlenit do balíčku (workspace) a rozdělit `events.ts` (dotazy bez hooků + hooky) a
    soubory míchající popisky s React Native (`eventCategory`, `targetAudience`, `listPosition`, `weatherIcon`, `newsCategoryIcon`).
11. **Logika, která v Expo žije uvnitř obrazovek, se musela zkopírovat** (`groupByDay`, výpočet měsíce a dne v kalendáři do
    `web/lib/listModel.ts` a `calendarModel.ts`); pro skutečné sdílení by ji bylo potřeba vytáhnout do `lib/`.
12. **Výchozí chování React Native se liší od HTML:** `View` je sloupcový flex (každý `div` s `flex-row`/`items-center`/`gap-*` musí
    mít `flex`), `Text` nemá sémantiku, `numberOfLines` je `line-clamp`. Past: `span` v `span` ve flexu dostane řádek se zděděnou
    výškou (štítek „Dnes“ byl o 2 px vyšší), proto jeden prvek s `leading-*`.
13. **Každé `onLayout` se stalo CSS:** container queries pro počty sloupců (prahy odvozené z vnitřní šířky, protože `onLayout`
    vrací šířku včetně okrajů a odsazení) a radar jako box s poměrem stran a vrstvami v procentech. Expo radar je kvůli tomu o 1–2 px
    širší než jeho karta (neodečítá 2 px okraje); Next vychází o tolik nižší. Je to neškodné.
14. **`EventCard` je klientská komponenta** kvůli zapamatování scrollu před odchodem ze seznamu (`onOpen`); celý seznam tak jde i do
    klientského JS. HTML `/` má 258 kB (45 kB gzip), protože události jdou v datech stránky a navíc v kopii bez filtrů.
15. **`next dev` zapisuje do složky `AGENTS.md`** s pokyny pro AI agenty. V `next.config.ts` je vypnuté (`agentRules` a
    `experimental.agentUpgrade`).
16. **Štítek se v Expo nezalamuje, v HTML ano.** Když se štítek („Krimi a nehody“) nevejde do úzkého sloupce karty, React Native ho
    nechá přetéct do odsazení, kdežto HTML zalomí popisek na druhý řádek (+16 px na kartě). Řeší `whitespace-nowrap`. Projevilo se
    jen na 672 px u zpráv; sweep přes šířky takové věci chytá, dva snímky 390 a 1280 ne.
17. **Hluboký odkaz na filtr bliká.** `/?kategorie=kino` nebo `/kalendar?mesic=…` ukáže nejdřív HTML bez filtrů a po načtení se přepne
    na filtrovanou verzi (Expo do té doby ukazuje spinner).
18. **Build potřebuje dosažitelný Supabase a obě proměnné.** `/`, `/kalendar` a `/zpravy` se předrenderují při buildu (a `env:` se vkládá
    při buildu), takže build bez databáze selže.
19. Drobná zlepšení oproti Expo: odkazy jsou skutečné `<a>` (funguje prostřední tlačítko a „kopírovat adresu“), lightbox je nativní
    `<dialog>` a na kartu v seznamu se dá přejít i klávesnicí se zapamatováním scrollu.

## Neověřeno a nepřepsáno

- Vše běželo jen v Chromiu. Safari, Firefox a skutečný telefon ne. Lightbox: zavření kliknutím na pozadí a dotyková gesta ne.
- Přehrávání briefingu proběhlo s vyrobeným tichým souborem (WAV pod názvem `.mp3`), ne se skutečným MP3 od ElevenLabs.
- Výstrahy a výhled deště jsou ověřené jen přes mock (skutečná výstraha dnes neplatí).
- Čtečka obrazovky a klávesnice jen v lightboxu (Esc, fokus).
- **Náhledy odkazů nefungují, dokud je web za heslem** (rozhodnuto: web je soukromý). `og:` tagy jsou připravené a v HTML se objeví,
  jakmile se nastaví `SITE_ACCESS=public`. Vzhled stránky 404 je dnes výchozí stránka Next.
- Brána je zkoušená lokálně (produkční build, Playwright), ne na Vercelu; chování `proxy` před cachí CDN na Vercelu jsem neověřil, jen
  podle dokumentace Next, že běží před vykreslením.
- Zastaralý slug se vykreslí pod starou adresou; lepší by bylo přesměrování (301) a `canonical`.
- Nasazení (Vercel), CI brána (typecheck, test, build) pro `web/`, `sitemap`/`robots`, regresní sada Playwright v repu.
- Počasí v HTML: server posílá jen stav načítání (viz výše).

## Čas a odhad zbytku

Naměřeno podle hodin na stroji (jen práce agenta, bez vašeho čtení a rozhodování): událost 15:39 → 16:02 (první verze
15:49), základ + seznam (začátek mezi 16:02 a 16:08) → 16:20, kalendář 16:24, zprávy 16:29, počasí 16:33. Tedy asi **55 minut od prvního souboru po
celý přepsaný web**, včetně ověřování a oprav (`retry`, ISR, `PAGE_SIZE`, štítek „Dnes“); dalších asi 25 minut zabralo
dodatečné ověřování (prahy šířek, přehrávač, stavy, výstrahy) a oprava štítků. Přepsáno 3 475 řádků UI (Expo: 4 115,
z toho `SiteLock` 104 a `PageScrollView` s `WebHead` 149 se do DOM nepřenáší) plus 180 řádků pomocných modulů.

Zbývá to, co je „produkce“, ne přepis: rozhodnutí o hesle a náhledech, `SiteLock` podle něj, vyčlenění `lib/` do balíčku,
nasazení a CI, Safari/Firefox/telefon, stránka 404, `sitemap`. Můj tip je **půl až jeden pracovní den práce agenta plus vaše
kontrola** (kontrola vizuálu a rozhodnutí tvoří většinu), ale je to tip, ne měření.
