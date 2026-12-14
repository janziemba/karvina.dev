# Kam v Karvině

Agregátor kulturních a sportovních akcí v Karviné. Web (Next.js v [`web/`](web/), nasazený na Vercelu na karvina.dev) čte data ze Supabase; sběr dat ze všech zdrojů (včetně Facebooku) běží jako naplánovaná úloha v GitHub Actions.

## Architektura

```
GitHub Actions (cron) → yarn scrape ─┬─ 7 zdrojů (HTML, JSON-LD, Playwright)
                                        ├─ Jev (OpenRouter Decisions API) → kategorie + cílová skupina
                                        ├─ chat model (OpenRouter)        → úprava titulků/popisků, deduplikace
                                        └─ ČSFD / i-divadlo               → hodnocení
                                              │ upsert + mazání (secret key)
                                              ▼
Web (Next.js, web/) ─────────────── čtení (publishable key, RLS) ── Supabase Postgres: tabulka `events`
```

- **Zprávy:** stránka webu (`/zpravy`, za heslem). Každou hodinu (workflow [`scrape-news.yml`](.github/workflows/scrape-news.yml)) se stáhnou RSS kanály Karvinského a havířovského deníku, ČT24, iROZHLAS.cz, iDNES.cz, České noviny, Hospodářské noviny, Deník N a Lidovky.cz (tyto čtyři jen zprávy o Karviné), regionální televize Polar a webu města Karviné ([`server/news/sources.ts`](server/news/sources.ts)) a uloží do tabulky `public.news`. Ukládá se jen titulek, perex a odkaz na původní článek; záznamy starší než 90 dní se mažou. Stejný běh stáhne ze stránky města i nejnovějších šest čísel Karvinského zpravodaje ([`server/news/zpravodaj.ts`](server/news/zpravodaj.ts)): ukládají se do téže tabulky se `source = 'zpravodaj'`, nemažou se a web je ukazuje v rozbalovací sekci nad zprávami (ne mezi články). Jejich `url` vede na PDF: karvina.cz ho posílá jako přílohu, kterou prohlížeč jen stáhne, proto scraper každé nové číslo zkopíruje do veřejného bucketu Supabase Storage `zpravodaj` ([`server/news/zpravodajPdf.ts`](server/news/zpravodajPdf.ts); bucket se při prvním běhu vytvoří sám) a `url` ukáže na kopii, která se v prohlížeči otevře přímo. Když se kopie nepovede, zůstane odkaz na PDF města. Do stejného bucketu se ukládá i obrázek první strany každého čísla (JPEG, 600 px na šířku; [`server/news/zpravodajCover.ts`](server/news/zpravodajCover.ts), pdf.js a `@napi-rs/canvas`), který karta používá jako titulku; když se ho nepodaří vyrobit, zůstane malý obrázek z webu města a scrape zprávám neuškodí. Stejně se z první strany přečtou tři titulky z obálky (každý sloupec pod fotografií; bez čísel stran a rubrik) a uloží se vedle PDF jako malý JSON; ze souboru je pak bere `summary` a karta je ukazuje pod názvem čísla. Soubor (i prázdný seznam `[]`) říká dalším během, že se obálka už četla, takže se PDF nestahuje znovu každou hodinu. Každý nový článek dostane téma (Jev, při nejistotě klíčová slova) a rozsah: `karvina`, nebo `okoli` (Havířov, Orlová…) – web ukazuje okolí jen na požádání (přepínač „Včetně okolí“).
- **Počasí:** stránka webu (`/pocasi`): počasí teď, déšť v příštích dvou hodinách, předpověď po hodinách a na týden, kvalita ovzduší, výstrahy ČHMÚ a radar srážek. Prohlížeč si předpověď (včetně 15minutového výhledu srážek) a kvalitu ovzduší bere přímo z [Open-Meteo](https://open-meteo.com/) (bez klíče, CORS povolený; polohu a model určuje [`lib/weather.ts`](lib/weather.ts), pro Karvinou je to model DWD ICON). Open-Meteo je zdarma **jen pro nekomerční použití** a licence CC BY 4.0 vyžaduje viditelný odkaz („Počasí: Open-Meteo.com“ pod stránkou); jakmile by web dostal reklamu nebo předplatné, je potřeba placený plán. Výstrahy ČHMÚ nejdou číst z prohlížeče (otevřená data bez CORS, soubor má 1,5 MB), proto je každou hodinu jako další krok workflow [`scrape-news.yml`](.github/workflows/scrape-news.yml) stáhne `yarn scrape:weather` ([`server/weather/alerts.ts`](server/weather/alerts.ts)): vezme nejnovější snímek `alert_cap_50_*.xml`, vybere výstrahy a výhledy, jejichž oblast obsahuje obec s rozšířenou působností Karviná (kód CISORP `8111`), a zapíše je jako jeden veřejný soubor `alerts.json` do bucketu Supabase Storage `weather` (vytvoří se při prvním běhu, bez migrace). Selhaný běh soubor nepřepíše a stránka při souboru starším než 3 hodiny, chybějícím nebo nečitelném napíše, že výstrahy neumí ověřit, nikdy „žádná výstraha“. Radar srážek jsou snímky ČHMÚ (`pseudocappi2km`, PNG po 5 minutách, EPSG:3857) načítané přímo `<img>`em; názvy snímků se počítají z hodin v UTC ([`lib/radar.ts`](lib/radar.ts)). Údaje ČHMÚ je potřeba uvádět jako zdroj; jejich přesná licence na opendata.chmi.cz nebyla ověřena, takže před veřejným spuštěním zkontrolujte podmínky.
- **Ranní přehled:** tlačítko „Ranní přehled“ v hlavičce webu přehraje 1–2 minuty dlouhé rádiové vysílání, které se každé ráno kolem 6:00 vyrobí samo (workflow [`briefing.yml`](.github/workflows/briefing.yml), `yarn briefing`, kód v [`server/briefing/`](server/briefing/)). Skript vezme z databáze dnešní akce (`events`) a zprávy z Karviné ze včerejška a dneška (`news`, bez okolí a bez zpravodaje), předpověď na dnešek si stáhne z Open-Meteo (předpověď se nikde neukládá, proto ne z databáze) a výstrahy ČHMÚ přečte ze Storage (`weather/alerts.json`; je-li starší než 3 hodiny, o výstrahách se v nahrávce neříká nic). Z toho napíše text `anthropic/claude-sonnet-5.5` (česky, vstřícně, s datem na začátku a přáním „Krásný den v Karviné!“ na konci; čísla a časy slovy, jen fakta z podkladů; po napsání ho ještě jednou projde jazykový korektor, jehož úpravu přijme jen když text dál splňuje všechny kontroly) a přečte ho `elevenlabs/eleven-v4-turbo` přes OpenRouter (hlas `jessica`). MP3 a `latest.json` (datum, název souboru, délka a text nahrávky) se zapíšou do veřejného bucketu Supabase Storage `briefing` (vytvoří se při prvním běhu, bez migrace), soubory starší než 14 dní se mažou. Web nabídne tlačítko jen když je v `latest.json` dnešní datum podle pražského času, jinak nic; vedle tlačítka je „Přepis“ s textem nahrávky. Zvuk hraje jedna instance ([`lib/briefingPlayer.ts`](lib/briefingPlayer.ts)), takže se nepřeruší při přepnutí záložky. GitHub cron běží v UTC, proto se workflow spouští ve 4:20, 5:20 i 6:20 UTC a skript sám pozná, jestli je v Praze už 6:00 a jestli dnešní přehled neexistuje (další spuštění v ten den jsou pak jen kontrola, a zároveň oprava, když se první nepovedlo). Jedna nahrávka stojí asi 4–5 centů (naměřeno 2026-10-19: text i s korekturou ~2 centy, řeč ~2,5 centu při 20 USD za milion znaků). Ruční spuštění (workflow_dispatch) vyrobí novou nahrávku vždy.
- **Databáze:** Supabase, tabulky `public.events` a `public.news` (schéma v [`supabase/migrations/`](supabase/migrations)). Čtení je veřejné přes Row Level Security, zapisovat může jen scraper (secret key).
- **Kategorizace:** model [Jev](https://openrouter.ai/typesafe/jev-1.13) (`typesafe/jev-1.13`) přes OpenRouter Decisions API. Jev není chat model – vrací vybranou možnost a jistotu, je řádově levnější a rychlejší než LLM. Kategorie *kino* a *sport* se u zdrojů, které produkují jen je, nehádají.
- **Úprava textů a deduplikace:** `anthropic/claude-haiku-5.5` přes OpenRouter (bez „reasoning“, ~1 cent za celý běh). Model lze změnit proměnnou `OPENROUTER_MODEL`.

## Vývoj

Vyžaduje Node.js 22+.

```bash
yarn install             # scrapery, testy, kontrola typů
cp .env.example .env     # doplň hodnoty (viz níže)
cd web && yarn install && yarn dev   # web, podrobnosti ve web/README.md
```

| Příkaz | Co dělá |
|---|---|
| `cd web && yarn dev` | spustí web (Next.js; podrobnosti, proměnné a nasazení ve [`web/README.md`](web/README.md)) |
| `yarn typecheck` | kontrola typů kořene (`tsc --noEmit`; web má vlastní: `cd web && yarn typecheck`) |
| `npm test` | jednotkové testy (`node:test`, bez sítě) |
| `yarn scrape` | plný sběr dat a zápis do Supabase |
| `yarn scrape:news` | sběr zpráv z RSS a zápis do Supabase (`yarn scrape:news:dry` jen vypíše) |
| `yarn scrape:weather` | stáhne výstrahy ČHMÚ pro Karvinou a zapíše je do Storage (`yarn scrape:weather:dry` jen vypíše) |
| `yarn briefing` | vyrobí a zveřejní dnešní ranní přehled, ale ne před 6:00 pražského času a ne podruhé v jeden den (`-- --force` obojí přeskočí) |
| `yarn briefing:dry` | jen napíše a vypíše text přehledu, bez řeči a bez zápisu; `-- --audio=přehled.mp3` ho navíc přečte a uloží zvuk (~3 centy) |
| `yarn scrape:dry` | totéž bez přístupu do databáze; `-- --out=rows.json` uloží řádky, `-- --only=medk,rkka` omezí zdroje |

## Proměnné prostředí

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

Předpona `EXPO_PUBLIC_` zůstala z doby Expo aplikace: používá ji web (`web/next.config.ts`), sdílený kód v `lib/` i scrapery a je nastavená na Vercelu a v GitHubu. Přejmenovat ji (třeba na `NEXT_PUBLIC_`) je potřeba na všech těch místech najednou.

Bez `OPENROUTER_API_KEY` scraper běží dál, jen bez AI kroků (kategorie podle klíčových slov, bez úprav textů).

## Scrape

```bash
yarn scrape
```

Pro Facebook a kina je potřeba Playwright Chromium (`yarn playwright install --with-deps chromium`; lokálně se použije i složka `.playwright-browsers`).

Na produkci běží scrape denně kolem poledne přes workflow [`scrape.yml`](.github/workflows/scrape.yml), jde ho spustit i ručně (workflow_dispatch). Potřebuje GitHub **secrets** `SUPABASE_SECRET_KEY`, `OPENROUTER_API_KEY` a `SUPABASE_URL` (secret nebo variable).

### Heslo ke zprávám

Za heslem je jen stránka Zprávy (`/zpravy`); zbytek webu je veřejný. Kontrola běží na serveru ([`web/proxy.ts`](web/proxy.ts), logika v [`web/lib/siteGate.ts`](web/lib/siteGate.ts)): bez cookie vrátí 307 na `/prihlaseni` dřív, než se stránka vykreslí nebo vydá z cache. Cookie obsahuje HMAC hesla, ne heslo. Heslo je proměnná `WEBSITE_PASSWORD` (lokálně v `web/.env.local`, na Vercelu v nastavení projektu); bez ní je chráněná stránka zamčená pro všechny. Podrobnosti jsou ve [`web/README.md`](web/README.md).

**Chrání stránku, ne data.** Tabulky `events` a `news` zůstávají čitelné každému, kdo zná publishable klíč Supabase.

### Ochrana dat

Scraper nikdy nemaže naslepo. Uložené akce zdroje se ponechají, pokud zdroj selhal, nevrátil nic, nebo vrátil méně než 30 % toho, co už známe. Při selhání všech zdrojů se databáze vůbec nemění. Hotové akce se mažou vždy.

### Obrázky z Facebooku

Stránka události na Facebooku ukazuje pod událostí i náhledy *jiných* událostí („Navrhované události“) a ty mohou být větší než malý plakát. Proto se nebere „největší obrázek na stránce“: plakát je jen fotka, která není odkazem na jinou událost a není pod návrhy. Když ho nejde určit, použije se náhled z přehledu události, a když ani ten není, akce zůstane bez obrázku. Rozhoduje `pickEventImage` v `server/sources/facebook.ts`, hlídají ho testy.

Odkazy na fotky z Facebooku jsou podepsané a po několika dnech přestanou fungovat (parametr `oe` v URL), takže se musí scrapovat pravidelně.

## Zdroje dat

MěDK, Kina Karviná, RKKA (knihovna), LiveSport (MFK Karviná, HCB Karviná, JKH GKS Jastrzębie), Hokejbal.cz (domácí zápasy HbK Karviná), GoOut (Karviná), Hard Cafe a Facebook (Lodičky Dokořán, Hasiči, knihovna, město, SVC Juventus, Valíme se, Rodinná Porodnice, TJ Jäkl, Inspira eventy, OPF SU + discovery Karviná). Parsování je v `server/sources/`.

## Supabase

Schéma je verzované v `supabase/migrations/`. Po změně schématu přegenerujte typy:

```bash
npx supabase gen types typescript --project-id <ref> > lib/database.types.ts
```

## Nasazení webu

Web (`web/`) běží na Vercelu (Root Directory `web`, doména karvina.dev) a sestaví se po pushi do `main`; postup nastavení projektu, proměnné prostředí a ověření jsou ve [`web/README.md`](web/README.md). GitHub Actions web nenasazují, jen sbírají data (`scrape.yml`, `scrape-news.yml`, `briefing.yml`). Kontrolu typů a testy (`yarn typecheck`, `yarn test`) dnes žádný workflow nespouští.
