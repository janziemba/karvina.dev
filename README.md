# karvina.dev

Weby a nástroje, které lidem v Karviné usnadňují život: kam dnes večer, jaké bude počasí, kdy se sváží popelnice nebo co se děje ve městě. Běží na **[karvina.dev](https://karvina.dev)**; první a nejstarší projekt se jmenuje **Kam v Karviné** (agregátor kulturních a sportovních akcí). Kód je veřejný na [github.com/janziemba/karvina.dev](https://github.com/janziemba/karvina.dev).

## Cíl projektu

**Zlepšit život v Karviné pomocí vibecodingu.**

- **Co z toho mají Karvinští:** drobné, užitečné věci na jednom místě, česky, jen o Karviné, bez reklam a bez algoritmického feedu. Místo obcházení webů divadla, kina, knihovny, klubů a Facebooku jedno místo, kde je všechno.
- **Vibecoding:** projekt vzniká tak, že se zadání popíše běžnou řečí AI programovacímu asistentovi, ten napíše kód a člověk výsledek řídí, kontroluje a zkouší. Nápad na užitečnou věc pro město proto nevyžaduje tým programátorů. Stačí vědět, co lidem v Karviné chybí.
- **Open source:** kód je veřejný a **přispět může každý**: nápadem, nahlášenou chybou, opravou dat, novým zdrojem akcí, nebo i celým novým projektem. Programovat umět nemusíte, a pokud ano, můžete to dělat stejným způsobem jako projekt sám, tedy s AI asistentem.

## Jak přispět

1. **Nápad, chyba nebo chybějící akce:** založte [issue](https://github.com/janziemba/karvina.dev/issues) (nebo začněte v [Discussions](https://github.com/janziemba/karvina.dev/discussions)). U chyby napište, na jaké stránce a co jste čekali; u chybějící akce nebo špatně zařazené akce dejte odkaz na zdroj.
2. **Nový zdroj akcí nebo zpráv:** zdroj akcí je jeden soubor v `server/sources/` zapojený v `server/aggregate.ts` (příklad: `server/sources/hardcafe.ts` a test `tests/hardcafe.test.ts`), zdroje zpráv jsou v `server/news/sources.ts`.
3. **Nový projekt pro Karvinou:** složka `web/app/<slug>/` a jeden řádek v `web/projects.ts`, viz [Jak přidat projekt](#jak-přidat-projekt). Dobrý příklad malého samostatného projektu je [Svoz odpadu](web/app/odpad/README.md).
4. **Změna kódu:** fork → větev → pull request na `main`. AI asistent smí kód psát, ale za výsledek odpovídáte vy: spusťte ho, projděte stránku v prohlížeči a před odesláním pustěte kontroly níže.

**Kontroly před pull requestem** (žádný workflow je dnes za vás nespouští):

```sh
yarn typecheck && yarn test                       # kořen: scrapery, sdílený kód, testy
cd web && yarn typecheck && yarn build            # web
```

**Zásady, které projekt drží** (podrobně v [`PRODUCT.md`](PRODUCT.md), vzhled v [`DESIGN.md`](DESIGN.md)):

- Česky, jen Karviná, bez reklam.
- Nic nevymýšlet: údaje mají zdroj a vždy se k němu dá dojít (odkaz na původního pořadatele, deník, úřad).
- Nikdy neskrývat, že data mohou být stará; „nepodařilo se ověřit“ není „je to v pořádku“.
- Pozor na licence cizích dat, viz [Data třetích stran](#data-třetích-stran-a-jejich-podmínky).
- Do repozitáře nepatří tajné klíče: `.env` je v `.gitignore`, vzor je `.env.example`.

## Projekty na karvina.dev

Úvodní stránka (`/`) je **rozcestník**, ze kterého se jde do jednotlivých projektů. Web je jedna aplikace v Next.js 16 ve složce [`web/`](web/) (Vercel, Root Directory `web`); každý projekt má v ní svou složku. Je veřejný, za heslem je jen projekt Zprávy (viz [Heslo](#heslo)).

| Projekt | Adresa | Složka (v `web/`) | Co to je |
| --- | --- | --- | --- |
| Kam v Karviné | `/kam` | `app/kam/` | akce: seznam, kalendář a stránka události; stránky napsané v Next ([README](web/app/kam/README.md)) |
| Zprávy z Karviné | `/zpravy` | `app/zpravy/` | zprávy z místních zdrojů a ranní přehled, **za heslem** ([README](web/app/zpravy/README.md)) |
| Počasí v Karviné | `/pocasi` | `app/pocasi/` | počasí, radar, ovzduší a výstrahy ([README](web/app/pocasi/README.md)) |
| Karviná 3D | `/3d` | `app/3d/` + `public/3d/` | hotový statický web, 3D mapa a hra ([README](web/app/3d/README.md)) |
| Svoz odpadu | `/odpad` | `app/odpad/` | ulice → kalendář (.ics) svozů odpadu na rok 2027 podle harmonogramů TS Karviná ([README](web/app/odpad/README.md)) |

## Architektura

```
GitHub Actions (cron)
 ├─ yarn scrape (denně)     ─┬─ 8 zdrojů akcí (HTML, JSON-LD, Playwright)
 │                           ├─ Jev (OpenRouter Decisions API) → kategorie + cílová skupina
 │                           ├─ chat model (OpenRouter)        → úprava titulků/popisků, deduplikace
 │                           └─ ČSFD / i-divadlo               → hodnocení
 ├─ yarn scrape:news + scrape:weather (každou hodinu) → RSS zprávy, Karvinský zpravodaj, výstrahy ČHMÚ
 └─ yarn briefing (ráno)    → text (chat model) + řeč (ElevenLabs přes OpenRouter) → ranní přehled
       │ upsert + mazání (secret key)
       ▼
Supabase: tabulky `events` a `news`, Storage `zpravodaj`, `weather`, `briefing`
       │ čtení (publishable key, RLS)
       ▼
Web (Next.js, web/)  ◄── prohlížeč čte přímo Open-Meteo a snímky radaru ČHMÚ
(Svoz odpadu a 3D nepotřebují databázi: data jsou v repozitáři)
```

Kde co leží v repozitáři:

```
.github/workflows/    plánované úlohy: scrape.yml, scrape-news.yml (+ výstrahy ČHMÚ), briefing.yml, rkka-probe.yml (dočasná diagnostika)
scripts/              vstupy příkazů yarn scrape, scrape:news, scrape:weather, briefing
server/               scrapery a zpracování dat: sources/ (akce), news/, weather/, briefing/, lib/ (AI, deduplikace, Supabase…)
lib/                  kód sdílený webem a scrapery (typy, formátování, ics, react-query hooky pro zprávy a počasí)
supabase/migrations/  schéma databáze
tests/                jednotkové testy (node:test, bez sítě)
web/                  web (Next.js), viz „Web“ níže
PRODUCT.md, DESIGN.md co a pro koho projekt dělá, jak vypadá
```

### Akce

Sběr běží denně kolem poledne (workflow [`scrape.yml`](.github/workflows/scrape.yml)); zdroje a ochranu dat popisuje [Sběr dat](#sběr-dat).

- **Kategorizace:** model [Jev](https://openrouter.ai/typesafe/jev-1.13) (`typesafe/jev-1.13`) přes OpenRouter Decisions API. Jev není chat model – vrací vybranou možnost a jistotu, je řádově levnější a rychlejší než LLM. Kategorie *kino* a *sport* se u zdrojů, které produkují jen je, nehádají.
- **Úprava textů a deduplikace:** `anthropic/claude-haiku-5.5` přes OpenRouter (bez „reasoning“, ~1 cent za celý běh). Model lze změnit proměnnou `OPENROUTER_MODEL`.
- **Databáze:** Supabase, tabulky `public.events` a `public.news` (schéma v [`supabase/migrations/`](supabase/migrations)). Čtení je veřejné přes Row Level Security, zapisovat může jen scraper (secret key).

### Zprávy

Stránka webu (`/zpravy`, za heslem). Každou hodinu (workflow [`scrape-news.yml`](.github/workflows/scrape-news.yml)) se stáhnou RSS kanály Karvinského a havířovského deníku, ČT24, iROZHLAS.cz, iDNES.cz, České noviny, Hospodářské noviny, Deník N a Lidovky.cz (tyto čtyři jen zprávy o Karviné), regionální televize Polar a webu města Karviné ([`server/news/sources.ts`](server/news/sources.ts)) a uloží do tabulky `public.news`. Ukládá se jen titulek, perex a odkaz na původní článek; záznamy starší než 90 dní se mažou. Stejný běh stáhne ze stránky města i nejnovějších šest čísel Karvinského zpravodaje ([`server/news/zpravodaj.ts`](server/news/zpravodaj.ts)): ukládají se do téže tabulky se `source = 'zpravodaj'`, nemažou se a web je ukazuje v rozbalovací sekci nad zprávami (ne mezi články). Jejich `url` vede na PDF: karvina.cz ho posílá jako přílohu, kterou prohlížeč jen stáhne, proto scraper každé nové číslo zkopíruje do veřejného bucketu Supabase Storage `zpravodaj` ([`server/news/zpravodajPdf.ts`](server/news/zpravodajPdf.ts); bucket se při prvním běhu vytvoří sám) a `url` ukáže na kopii, která se v prohlížeči otevře přímo. Když se kopie nepovede, zůstane odkaz na PDF města. Do stejného bucketu se ukládá i obrázek první strany každého čísla (JPEG, 600 px na šířku; [`server/news/zpravodajCover.ts`](server/news/zpravodajCover.ts), pdf.js a `@napi-rs/canvas`), který karta používá jako titulku; když se ho nepodaří vyrobit, zůstane malý obrázek z webu města a scrape zprávám neuškodí. Stejně se z první strany přečtou tři titulky z obálky (každý sloupec pod fotografií; bez čísel stran a rubrik) a uloží se vedle PDF jako malý JSON; ze souboru je pak bere `summary` a karta je ukazuje pod názvem čísla. Soubor (i prázdný seznam `[]`) říká dalším během, že se obálka už četla, takže se PDF nestahuje znovu každou hodinu. Každý nový článek dostane téma (Jev, při nejistotě klíčová slova) a rozsah: `karvina`, nebo `okoli` (Havířov, Orlová…) – web ukazuje okolí jen na požádání (přepínač „Včetně okolí“).

### Počasí

Stránka webu (`/pocasi`): počasí teď, déšť v příštích dvou hodinách, předpověď po hodinách a na týden, kvalita ovzduší, výstrahy ČHMÚ a radar srážek. Prohlížeč si předpověď (včetně 15minutového výhledu srážek) a kvalitu ovzduší bere přímo z [Open-Meteo](https://open-meteo.com/) (bez klíče, CORS povolený; polohu a model určuje [`lib/weather.ts`](lib/weather.ts), pro Karvinou je to model DWD ICON). Open-Meteo je zdarma **jen pro nekomerční použití** a licence CC BY 4.0 vyžaduje viditelný odkaz („Počasí: Open-Meteo.com“ pod stránkou); jakmile by web dostal reklamu nebo předplatné, je potřeba placený plán. Výstrahy ČHMÚ nejdou číst z prohlížeče (otevřená data bez CORS, soubor má 1,5 MB), proto je každou hodinu jako další krok workflow [`scrape-news.yml`](.github/workflows/scrape-news.yml) stáhne `yarn scrape:weather` ([`server/weather/alerts.ts`](server/weather/alerts.ts)): vezme nejnovější snímek `alert_cap_50_*.xml`, vybere výstrahy a výhledy, jejichž oblast obsahuje obec s rozšířenou působností Karviná (kód CISORP `8111`), a zapíše je jako jeden veřejný soubor `alerts.json` do bucketu Supabase Storage `weather` (vytvoří se při prvním běhu, bez migrace). Selhaný běh soubor nepřepíše a stránka při souboru starším než 3 hodiny, chybějícím nebo nečitelném napíše, že výstrahy neumí ověřit, nikdy „žádná výstraha“. Radar srážek jsou snímky ČHMÚ (`pseudocappi2km`, PNG po 5 minutách, EPSG:3857) načítané přímo `<img>`em; názvy snímků se počítají z hodin v UTC ([`lib/radar.ts`](lib/radar.ts)). Údaje ČHMÚ je potřeba uvádět jako zdroj; jejich přesná licence na opendata.chmi.cz nebyla ověřena, takže před veřejným spuštěním zkontrolujte podmínky.

### Ranní přehled

Tlačítko „Ranní přehled“ na stránce Zprávy (vedle nadpisu; na ostatních stránkách ho není) přehraje 1–2 minuty dlouhé rádiové vysílání, které se každé ráno kolem 6:00 vyrobí samo (workflow [`briefing.yml`](.github/workflows/briefing.yml), `yarn briefing`, kód v [`server/briefing/`](server/briefing/)). Skript vezme z databáze dnešní akce (`events`) a zprávy z Karviné ze včerejška a dneška (`news`, bez okolí a bez zpravodaje), předpověď na dnešek si stáhne z Open-Meteo (předpověď se nikde neukládá, proto ne z databáze) a výstrahy ČHMÚ přečte ze Storage (`weather/alerts.json`; je-li starší než 3 hodiny, o výstrahách se v nahrávce neříká nic). Z toho napíše text `anthropic/claude-sonnet-5.5` (česky, vstřícně, s datem na začátku a přáním „Krásný den v Karviné!“ na konci; čísla a časy slovy, jen fakta z podkladů; po napsání ho ještě jednou projde jazykový korektor, jehož úpravu přijme jen když text dál splňuje všechny kontroly) a přečte ho `elevenlabs/eleven-v4-turbo` přes OpenRouter (hlas `jessica`). MP3 a `latest.json` (datum, název souboru, délka a text nahrávky) se zapíšou do veřejného bucketu Supabase Storage `briefing` (vytvoří se při prvním běhu, bez migrace), soubory starší než 14 dní se mažou. Web nabídne tlačítko jen když je v `latest.json` dnešní datum podle pražského času, jinak nic; vedle tlačítka je „Přepis“ s textem nahrávky. Zvuk hraje jedna instance ([`lib/briefingPlayer.ts`](lib/briefingPlayer.ts)); při odchodu ze stránky Zprávy se přehrávání zastaví (`stopPlayback`). GitHub cron běží v UTC, proto se workflow spouští ve 4:20, 5:20 i 6:20 UTC a skript sám pozná, jestli je v Praze už 6:00 a jestli dnešní přehled neexistuje (další spuštění v ten den jsou pak jen kontrola, a zároveň oprava, když se první nepovedlo). Jedna nahrávka stojí asi 4–5 centů (naměřeno 2026-10-19: text i s korekturou ~2 centy, řeč ~2,5 centu při 20 USD za milion znaků). Ruční spuštění (workflow_dispatch) vyrobí novou nahrávku vždy.

## Vývoj

Vyžaduje Node.js 22+ a yarn. Kořen (scrapery, sdílený kód, testy) a `web/` mají každý svůj `yarn install`.

### Rychlý start bez klíčů

K přispění nepotřebujete žádná tajemství. Tohle funguje hned:

```bash
yarn install
yarn typecheck
yarn test                                  # jednotkové testy (node:test, bez sítě)
yarn scrape:dry -- --only=medk             # stáhne akce z jednoho zdroje a vypíše je, bez databáze
```

Bez `OPENROUTER_API_KEY` scraper běží dál, jen bez AI kroků (kategorie podle klíčových slov, bez úprav textů). Svoz odpadu (`/odpad`) databázi nepotřebuje vůbec, 3D (`/3d`) je statický web. Stránky s akcemi a zprávami čtou ze Supabase, takže pro ně potřebujete vlastní projekt (viz [Spuštění webu](#spuštění)).

### Příkazy

| Příkaz | Co dělá |
|---|---|
| `yarn typecheck` | kontrola typů kořene (`tsc --noEmit`) |
| `yarn test` | jednotkové testy (`node:test`, bez sítě) |
| `yarn scrape` | plný sběr dat a zápis do Supabase |
| `yarn scrape:dry` | totéž bez přístupu do databáze; `-- --out=rows.json` uloží řádky, `-- --only=medk,rkka` omezí zdroje |
| `yarn scrape:news` | sběr zpráv z RSS a zápis do Supabase (`yarn scrape:news:dry` jen vypíše) |
| `yarn scrape:weather` | stáhne výstrahy ČHMÚ pro Karvinou a zapíše je do Storage (`yarn scrape:weather:dry` jen vypíše) |
| `yarn briefing` | vyrobí a zveřejní dnešní ranní přehled, ale ne před 6:00 pražského času a ne podruhé v jeden den (`-- --force` obojí přeskočí) |
| `yarn briefing:dry` | jen napíše a vypíše text přehledu, bez řeči a bez zápisu; `-- --audio=přehled.mp3` ho navíc přečte a uloží zvuk (~3 centy) |
| `cd web && yarn dev` | spustí web (Next.js) |
| `cd web && yarn build` / `yarn start -p 3100` | produkční sestavení a jeho spuštění |
| `cd web && yarn typecheck` | kontrola typů webu (ten má vlastní `tsconfig`) |

### Proměnné prostředí

Zkopírujte `.env.example` do `.env` a doplňte hodnoty.

| Proměnná | Kde | Popis |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | web | URL projektu (veřejná) |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | web | `sb_publishable_…` (veřejný, jen čtení díky RLS) |
| `SUPABASE_URL` | scraper | URL projektu |
| `SUPABASE_SECRET_KEY` | scraper | `sb_secret_…` – **tajný**, obchází RLS. Dashboard → Project Settings → API Keys |
| `OPENROUTER_API_KEY` | scraper | klíč z <https://openrouter.ai/keys> |
| `OPENROUTER_MODEL` | scraper, volitelné | chat model (výchozí `anthropic/claude-haiku-5.5`) |
| `OPENROUTER_REASONING_EFFORT` | scraper, volitelné | `none` (výchozí) \| `minimal` \| `low` \| `medium` \| `high` \| `default` |
| `JEV_MODEL` | scraper, volitelné | výchozí `typesafe/jev-1.13`; `~typesafe/jev-latest` sleduje nová vydání |
| `BRIEFING_MODEL` | ranní přehled, volitelné | model, který píše text (výchozí `anthropic/claude-sonnet-5.5`) |
| `BRIEFING_TTS_MODEL` | ranní přehled, volitelné | model, který text přečte (výchozí `elevenlabs/eleven-v4-turbo`) |
| `BRIEFING_VOICE` | ranní přehled, volitelné | hlas modelu (výchozí `jessica`; dále např. `sarah`, `george`, `chris`) |
| `WEBSITE_PASSWORD` | web (za běhu), volitelné | heslo ke stránce Zprávy; lokálně v `web/.env.local`, na Vercelu v nastavení projektu, **ne** v kořenovém `.env`. Nesmí být `NEXT_PUBLIC_*` ani v `env:` |
| `DISABLE_PASSWORD_GATE` | web, jen vývoj | `1` vypne heslovou bránu i pro chráněné stránky (viz [Heslo](#heslo)) |

Předpona `EXPO_PUBLIC_` zůstala z doby Expo aplikace: používá ji web (`web/next.config.ts`), sdílený kód v `lib/` i scrapery a je nastavená na Vercelu a v GitHubu. Přejmenovat ji (třeba na `NEXT_PUBLIC_`) je potřeba na všech těch místech najednou.

## Web

Cesty v oddílech „Jak je to uspořádané“ a „Jak přidat projekt“ jsou relativní k `web/`.

### Jak je to uspořádané

```
web/
  app/
    page.tsx              rozcestník: karta pro každý projekt z projects.ts
    layout.tsx            společný základ (písmo, barvy, „přeskočit na obsah“); nic z projektů
    prihlaseni/           přihlášení k chráněným stránkám
    _components/          to, co používá víc míst: ProjectCard, SiteFooter, PageHeader (hlavička projektů), Badge, Poster, TileGrid, FilterControls, Providers, PageError
    kam/                  projekt: stránky + _components + _lib + project.ts + README.md
    zpravy/               projekt (za heslem): stránka + _components + _lib + project.ts + README.md
    pocasi/               projekt: stránka + _components + project.ts + README.md
    3d/                   projekt: project.ts + skripty + README.md (soubory webu jsou v public/3d)
    odpad/                projekt: stránka, _data (přepsané harmonogramy, ulice z RÚIAN), _lib, route kalendar.ics, README.md
  public/3d, public/3d-lite   soubory statického projektu (Next servíruje jen public/)
  projects.ts             seznam projektů (pořadí karet); jediný soubor, který se při přidání projektu upravuje mimo jeho složku
  lib/project.ts          typ `Project`; lib/siteGate.ts  heslová brána (které adresy chrání a jak se poznají)
  proxy.ts                heslová brána na serveru (jen pro adresy z `passwordPaths`; ostatní nechá projít)
  next.config.ts          z projects.ts skládá přepisy, hlavičky a přesměrování
```

Pravidlo: **věc patří do složky projektu, pokud ji nepotřebuje nikdo jiný.** Společné jsou brána, kořenový layout, rozcestník a
registr, a to, co používá víc projektů, v `web/app/_components/` (hlavička `PageHeader`, `Badge`, `Poster`, `TileGrid`, `FilterControls`, `Providers`,
`PageError`, `SiteFooter`). Projekt `web/app/<slug>/` smí mít vlastní `layout.tsx` (zprávy a počasí mají svůj s react-query, akce s počítadlem stránek; na
rozcestníku ani ve 3D se tak nenačítají), vlastní `_components/` a `_lib/` (složky s podtržítkem Next nepovažuje za adresy) a vlastní README.
Kód sdílený se scrapery je v `lib/` v kořeni repozitáře (ne ve `web/lib/`).

### Jak přidat projekt

1. **Složka `app/<slug>/`**; `<slug>` je adresa (`karvina.dev/<slug>`).
   - *Stránky v Next:* `app/<slug>/page.tsx` a další. Odkazy uvnitř projektu stavět z jednoho místa (viz `app/kam/_lib/paths.ts`),
     ať se předpona nikde neopisuje.
   - *Hotový statický web:* soubory dát do `public/<slug>/` (s `index.html`; jestli používá relativní cesty, přidat do `index.html`
     `<base href="/<slug>/">`, viz `app/3d/update.mjs`). Adresa `/<slug>` se na `index.html` přepíše sama.
2. **`app/<slug>/project.ts`** podle `app/kam/project.ts` nebo `app/3d/project.ts` (`app/zpravy/project.ts` má i `passwordPaths`): `slug`, `kind` (`'app'` nebo `'static'`), `name`,
   `description`, `tags`, `icon`. Volitelně `passwordPaths` (adresy za heslem), `redirects`, u statického webu `headers` a `rewritesBeforeFiles` (cache, soubory pro telefony).
   Soubor smí importovat jen **relativními** cestami (žádné `@/…`) a bez Reactu, protože ho čte `next.config.ts` mimo bundler.
3. **Řádek v `projects.ts`**: `import novy from './app/<slug>/project'` a přidat ho do pole `PROJECTS` (pořadí = pořadí karet).
4. **Ikona karty** je jedna z `ProjectIcon` v `lib/project.ts`; chcete-li novou, přidejte jméno tam a obrázek (z `lucide-react`) do `ICONS` v
   `app/_components/ProjectCard.tsx`.
5. Nový projekt je **veřejný**, dokud v `project.ts` nevyjmenujete `passwordPaths`; brána (`proxy.ts`) si je z manifestu vezme sama.
6. `yarn typecheck && yarn build`, spustit a projít rozcestník i projekt (viz [Spuštění](#spuštění)).

Statický projekt je odkaz `<a>` (celé načtení stránky), projekt v Next je `Link`; to rozhodne `kind`.

### Spuštění

```sh
yarn install                                          # v kořeni: scrapery, testy, kontrola typů
cp .env.example .env                                  # doplňte hodnoty (viz „Proměnné prostředí“)
cd web
yarn install
# .env.local: jen dvě veřejné hodnoty z kořenového .env (Next kořenový .env nečte, tajné klíče sem nepatří)
grep '^EXPO_PUBLIC_SUPABASE' ../.env > .env.local     # (předpona EXPO_PUBLIC_ zůstala z doby Expo aplikace)
echo 'WEBSITE_PASSWORD=zvolte-heslo' >> .env.local    # bez něj je stránka Zprávy zamčená a nedá se přihlásit
# (pro vývoj bez hesla místo toho: echo 'DISABLE_PASSWORD_GATE=1' >> .env.local)
yarn build && yarn start -p 3100                      # nebo `yarn dev`
```

Adresy: `http://localhost:3100/` (rozcestník), `/kam`, `/zpravy`, `/pocasi`, `/3d`, `/odpad`. Heslo se zadává na `/prihlaseni`.

**Databáze pro vývoj:** akce a zprávy se čtou ze Supabase. Vlastní (bezplatný) projekt vytvoříte tak, že proti němu spustíte SQL z [`supabase/migrations/`](supabase/migrations) (v pořadí podle názvů souborů), doplníte hodnoty do `.env` a jednou spustíte `yarn scrape` (potřebuje `SUPABASE_SECRET_KEY`; Facebook a kina potřebují Playwright Chromium: `yarn playwright install --with-deps chromium`, lokálně se použije i složka `.playwright-browsers`) a `yarn scrape:news`. Buckety Storage (`zpravodaj`, `weather`, `briefing`) se vytvoří při prvním běhu příslušného skriptu.

### Heslo

Web je veřejný. **Za heslem je jen projekt Zprávy (`/zpravy`)**: její zdroje (deníky, ČTK, HN a další) povolují jen
osobní a nekomerční použití. Veřejné je všechno ostatní: rozcestník, akce (`/kam`), počasí, svoz odpadu a `/3d`.

- **Které adresy jsou chráněné** se určuje v manifestech projektů, v poli `passwordPaths` (`web/app/zpravy/project.ts`). Porovnává se začátek
  adresy, takže `/zpravy` kryje i `/zpravy.rsc` a podobné zápisy. `needsPassword()` v `web/lib/siteGate.ts` adresu
  nejdřív přečte stejně jako Next (dekóduje `%79`, sloučí `//` a `..`, ignoruje velikost písmen) a v pochybnosti říká „ano“.
- Hlídá to [`web/proxy.ts`](web/proxy.ts) (dříve `middleware`) na serveru, **dřív než se vykreslí stránka nebo se vrátí cachovaná kopie**: bez cookie
  nedostane návštěvník nic, ani HTML, ani data, ani náhled odkazu (307 na `/prihlaseni`). Ostatní adresy projdou bez zásahu.
- Přihlašovací stránka `/prihlaseni` (server action), po přihlášení návrat na původní adresu i s dotazem. Cookie `kvk_gate` je
  `httpOnly`, `SameSite=Lax`, 30 dní a obsahuje HMAC hesla, ne heslo. Změna `WEBSITE_PASSWORD` odhlásí všechny.
- **`WEBSITE_PASSWORD`** (běhová proměnná, nesmí být `NEXT_PUBLIC_*` ani v `env:`) je heslo; lokálně v `web/.env.local`, na Vercelu v nastavení projektu. Bez ní je chráněná stránka zamčená úplně
  (nezamyká se „na otevřeno“) a zbytek webu běží. `DISABLE_PASSWORD_GATE=1` bránu vypne i pro chráněné stránky (jen pro vývoj bez hesla; web je veřejný i bez něj, proto to jméno; starý `SITE_ACCESS=public` už nic nedělá); čte se
  za běhu, ale `robots.txt` se skládá při buildu, takže po přepnutí je potřeba nové nasazení.
- **Vyhledávače:** veřejné stránky se smí indexovat (`robots.txt`: `Allow: /`). Chráněná stránka a přihlášení mají `Disallow` v `robots.txt`,
  hlavičku `X-Robots-Tag: noindex, nofollow` a `noindex` v metadatech. Odkazy na veřejné stránky mají náhled (`og:` tagy jsou v HTML).
- **Ranní přehled** (přehrávač) se skládá ze zpráv, a proto je jen na stránce Zprávy. Na ostatních stránkách se nezobrazuje a
  při odchodu ze Zpráv se přehrávání zastaví (`stopPlayback` v `lib/briefingPlayer.ts`).
- **Chrání stránku, ne data.** Tabulky `events` a `news` zůstávají čitelné každému, kdo zná publishable klíč Supabase (ten je v balíčku záměrně). Tabulka `news` i soubor `latest.json` s textem přehledu jsou tedy čitelné i bez hesla, kdo ví, kam se dívat. Skutečné omezení by chtělo
  zpřísnit RLS a číst zprávy ze serveru po kontrole cookie. **Chybí omezení počtu pokusů**: server action jen zdržuje chybné pokusy o
  0,4 s; sdílené počítadlo v serverless prostředí není. Jedno sdílené heslo, žádní jednotliví uživatelé.
- **Karta „Zprávy z Karviné“** na rozcestníku je vidět i nepřihlášenému (je na ní štítek „Za heslem“); vede na přihlášení a po něm na zprávy.
- Na Vercelu **Hobby neexistuje Password Protection** ([placené rozšíření Pro](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/password-protection)),
  proto je brána v aplikaci.
- Přesměrování starých adres (`web/next.config.ts` → `redirects`) běží **před** bránou, takže prozradí jen to, že `/karvinok/zpravy` se dnes jmenuje
  `/zpravy`; potom už platí brána.

## Sběr dat

```bash
yarn scrape
```

Pro Facebook a kina je potřeba Playwright Chromium (`yarn playwright install --with-deps chromium`; lokálně se použije i složka `.playwright-browsers`).

Na produkci běží scrape denně kolem poledne přes workflow [`scrape.yml`](.github/workflows/scrape.yml), jde ho spustit i ručně (workflow_dispatch). Potřebuje GitHub **secrets** `SUPABASE_SECRET_KEY`, `OPENROUTER_API_KEY` a `SUPABASE_URL` (secret nebo variable). Zprávy a výstrahy ČHMÚ běží každou hodinu ([`scrape-news.yml`](.github/workflows/scrape-news.yml)), ranní přehled každé ráno ([`briefing.yml`](.github/workflows/briefing.yml)).

### Zdroje dat

MěDK, Kina Karviná, RKKA (knihovna), LiveSport (MFK Karviná, HCB Karviná, JKH GKS Jastrzębie), Hokejbal.cz (domácí zápasy HbK Karviná), GoOut (Karviná), Hard Cafe a Facebook (Lodičky Dokořán, Hasiči, knihovna, město, SVC Juventus, Valíme se, Rodinná Porodnice, TJ Jäkl, Inspira eventy, OPF SU + discovery Karviná). Parsování je v `server/sources/`.

### Ochrana dat

Scraper nikdy nemaže naslepo. Uložené akce zdroje se ponechají, pokud zdroj selhal, nevrátil nic, nebo vrátil méně než 30 % toho, co už známe. Při selhání všech zdrojů se databáze vůbec nemění. Hotové akce se mažou vždy.

### Obrázky z Facebooku

Stránka události na Facebooku ukazuje pod událostí i náhledy *jiných* událostí („Navrhované události“) a ty mohou být větší než malý plakát. Proto se nebere „největší obrázek na stránce“: plakát je jen fotka, která není odkazem na jinou událost a není pod návrhy. Když ho nejde určit, použije se náhled z přehledu události, a když ani ten není, akce zůstane bez obrázku. Rozhoduje `pickEventImage` v `server/sources/facebook.ts`, hlídají ho testy.

Odkazy na fotky z Facebooku jsou podepsané a po několika dnech přestanou fungovat (parametr `oe` v URL), takže se musí scrapovat pravidelně.

## Supabase

Schéma je verzované v `supabase/migrations/`. Po změně schématu přegenerujte typy:

```bash
npx supabase gen types typescript --project-id <ref> > lib/database.types.ts
```

## Nasazení

Web (`web/`) běží na Vercelu (Root Directory `web`, doména karvina.dev) a sestaví se po pushi do `main`. GitHub Actions web nenasazují, jen sbírají data (`scrape.yml`, `scrape-news.yml`, `briefing.yml`). Kontrolu typů a testy (`yarn typecheck`, `yarn test`) dnes nespouští žádný workflow ani Vercel, proto je spouští autor změny lokálně.

Postup nastavení projektu na Vercelu (Hobby), provedený ručně:

1. **Projekt:** Import z GitHubu, **Root Directory `web`**, Framework Preset Next.js, Node 22 (z `engines`), volba „Include source files
   outside of the Root Directory“ zapnutá (u nových projektů je výchozí; `web/` čte `../lib`). Install a build příkazy nechat výchozí.
2. **Proměnné** (Production i Preview): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (potřebuje už build) a
   `WEBSITE_PASSWORD`. `DISABLE_PASSWORD_GATE` nenastavovat.
3. **Region funkcí** nastavit blízko Supabase projektu (server volá databázi při každém sestavení a obnovení cache).
4. **Ověřit na adrese `*.vercel.app`:** `/zpravy` bez cookie vrací 307 na `/prihlaseni` (to je jediné, na čem teď ochrana zpráv stojí; že `proxy` běží před cache CDN, na Vercelu ověřeno nebylo), po přihlášení se zprávy zobrazí; ostatní stránky se otevřou bez hesla.
5. **Doména:** v projektu přidat `karvina.dev`, u registrátora nastavit záznamy přesně podle hodnot, které Vercel u domény ukáže (A pro
   apex, CNAME pro `www`), odstranit staré AAAA, u Cloudflare vypnout proxy. `.dev` je jen HTTPS, takže chyba v DNS
   vypadá jako web, který se nenačítá.
6. **Scrapery** v GitHub Actions nechat běžet (na hostingu webu nezávisí). Workflow `eas-deploy.yml`, který nasazoval starý Expo web, je smazaný;
   starý web na kamvkarvine.expo.app zůstává dostupný, dokud se neodstraní projekt na Expo straně.
7. **Čeho si všimnout:** build potřebuje dosažitelný Supabase. Hobby je jen pro nekomerční použití ([Terms](https://vercel.com/legal/terms)).
8. **Adresy po rozdělení na projekty:** Karviňok byl dřív na kořeni (`/`, `/zpravy`, `/kalendar`, `/pocasi`, `/udalost/…`), potom na `/karvinok/…`.
   Od 2026-12-14 je rozdělený na tři projekty: akce na `/kam`, zprávy na `/zpravy`, počasí na `/pocasi`. Staré adresy přesměrují jedním skokem
   (307, ne trvalé, s dotazem): `/karvinok` → `/kam`, `/karvinok/kalendar` → `/kam/kalendar`, `/karvinok/udalost/…` → `/kam/udalost/…`,
   `/karvinok/zpravy` → `/zpravy`, `/karvinok/pocasi` → `/pocasi`, a z kořene `/kalendar` a `/udalost/…`; `/` bez dotazu je rozcestník,
   `/` s filtrem (`?kategorie=…`, `?hledat=…`, `?cilovka=…`, `?datum=…`) míří na `/kam` s týmž dotazem. (Dřívější přesměrování `/zpravy` a
   `/pocasi` na `/karvinok/…` jsou zrušená: dnes jsou to skutečné stránky.) Ověřeno produkčním buildem (`next build` + `next start`), na Vercelu ne.

## Data třetích stran a jejich podmínky

Kód je veřejný, ale data, která web ukazuje, mají vlastní podmínky:

- **Zprávy:** zdroje (deníky, ČTK, HN a další) povolují jen osobní a nekomerční použití; proto je stránka za heslem a ukládá se jen titulek, perex a odkaz.
- **Open-Meteo** (počasí): zdarma jen pro nekomerční použití, CC BY 4.0 vyžaduje viditelný odkaz.
- **ČHMÚ** (výstrahy, radar): zdroj je nutné uvádět; přesná licence na opendata.chmi.cz nebyla ověřena.
- **Karviná 3D:** podmínky dalšího použití dat z mapového portálu města nejsou vyřešené, viz [`web/app/3d/README.md`](web/app/3d/README.md).
- **Vercel Hobby** je jen pro nekomerční použití; reklama nebo předplatné by znamenaly placený plán Vercelu i Open-Meteo.
- **Akce:** zdroje jsou veřejné weby a stránky na Facebooku (seznam v [Zdroje dat](#zdroje-dat)); web vždy odkazuje na původního pořadatele nebo vstupenky.
