# Kam v Karvině

Agregátor kulturních a sportovních akcí v Karviné. Expo Router aplikace (web + iOS + Android) čte data ze Supabase; sběr dat ze všech zdrojů (včetně Facebooku) běží jako naplánovaná úloha v GitHub Actions.

## Architektura

```
GitHub Actions (cron) → yarn scrape ─┬─ 7 zdrojů (HTML, JSON-LD, Playwright)
                                        ├─ Jev (OpenRouter Decisions API) → kategorie + cílová skupina
                                        ├─ chat model (OpenRouter)        → úprava titulků/popisků, deduplikace
                                        └─ ČSFD / i-divadlo               → hodnocení
                                              │ upsert + mazání (secret key)
                                              ▼
Expo app (web / iOS / Android) ── čtení (publishable key, RLS) ── Supabase Postgres: tabulka `events`
```

- **Zprávy:** druhá záložka webu (`/zpravy`). Každou hodinu (workflow [`scrape-news.yml`](.github/workflows/scrape-news.yml)) se stáhnou RSS kanály Karvinského a havířovského deníku, ČT24, iROZHLAS.cz, iDNES.cz, regionální televize Polar a webu města Karviné ([`server/news/sources.ts`](server/news/sources.ts)) a uloží do tabulky `public.news`. Ukládá se jen titulek, perex a odkaz na původní článek; záznamy starší než 90 dní se mažou. Každý nový článek dostane téma (Jev, při nejistotě klíčová slova) a rozsah: `karvina`, nebo `okoli` (Havířov, Orlová…) – web ukazuje okolí jen na požádání (přepínač „Včetně okolí“).
- **Databáze:** Supabase, tabulky `public.events` a `public.news` (schéma v [`supabase/migrations/`](supabase/migrations)). Čtení je veřejné přes Row Level Security, zapisovat může jen scraper (secret key).
- **Kategorizace:** model [Jev](https://openrouter.ai/typesafe/jev-1.13) (`typesafe/jev-1.13`) přes OpenRouter Decisions API. Jev není chat model – vrací vybranou možnost a jistotu, je řádově levnější a rychlejší než LLM. Kategorie *kino* a *sport* se u zdrojů, které produkují jen je, nehádají.
- **Úprava textů a deduplikace:** `anthropic/claude-haiku-5.5` přes OpenRouter (bez „reasoning“, ~1 cent za celý běh). Model lze změnit proměnnou `OPENROUTER_MODEL`.

## Vývoj

Vyžaduje Node.js 22+.

```bash
yarn install
cp .env.example .env     # doplň hodnoty (viz níže)
yarn expo start --web
```

| Příkaz | Co dělá |
|---|---|
| `yarn web` / `ios` / `android` | spustí aplikaci |
| `yarn typecheck` | kontrola typů (`tsc --noEmit`) |
| `npm test` | jednotkové testy (`node:test`, bez sítě) |
| `yarn scrape` | plný sběr dat a zápis do Supabase |
| `yarn scrape:news` | sběr zpráv z RSS a zápis do Supabase (`yarn scrape:news:dry` jen vypíše) |
| `yarn scrape:dry` | totéž bez přístupu do databáze; `-- --out=rows.json` uloží řádky, `-- --only=medk,rkka` omezí zdroje |

## Proměnné prostředí

| Proměnná | Kde | Popis |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | aplikace | URL projektu (veřejná) |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | aplikace | `sb_publishable_…` (veřejný, jen čtení díky RLS) |
| `SUPABASE_URL` | scraper | URL projektu |
| `SUPABASE_SECRET_KEY` | scraper | `sb_secret_…` – **tajný**, obchází RLS. Dashboard → Project Settings → API Keys |
| `OPENROUTER_API_KEY` | scraper | klíč z <https://openrouter.ai/keys> |
| `OPENROUTER_MODEL` | scraper, volitelné | chat model (výchozí `anthropic/claude-haiku-5.5`) |
| `OPENROUTER_REASONING_EFFORT` | scraper, volitelné | `none` (výchozí) \| `minimal` \| `low` \| `medium` \| `high` \| `default` |
| `JEV_MODEL` | scraper, volitelné | výchozí `typesafe/jev-1.13`; `~typesafe/jev-latest` sleduje nová vydání |

Bez `OPENROUTER_API_KEY` scraper běží dál, jen bez AI kroků (kategorie podle klíčových slov, bez úprav textů).

## Scrape

```bash
yarn scrape
```

Pro Facebook a kina je potřeba Playwright Chromium (`yarn playwright install --with-deps chromium`; lokálně se použije i složka `.playwright-browsers`).

Na produkci běží scrape denně kolem poledne přes workflow [`scrape.yml`](.github/workflows/scrape.yml), jde ho spustit i ručně (workflow_dispatch). Potřebuje GitHub **secrets** `SUPABASE_SECRET_KEY`, `OPENROUTER_API_KEY` a `SUPABASE_URL` (secret nebo variable).

### Heslo k webu

Aplikace se po otevření ptá na heslo `WEBSITE_PASSWORD` ([`components/SiteLock.tsx`](components/SiteLock.tsx)); dokud není zadané, nevykreslí se nic a nenačtou se žádná data. Z hesla vyrobí hash (PBKDF2-SHA256) při sestavení [`app.config.ts`](app.config.ts), do balíčku se dostane jen ten hash, prohlížeč si po úspěšném zadání pamatuje odemčení v `localStorage`. Bez nastaveného hesla zůstane aplikace zamčená. Lokálně stačí `.env` (po změně hesla spusťte `npx expo start --clear`), pro nasazení je potřeba GitHub secret `WEBSITE_PASSWORD`.

**Je to zámek rozhraní, ne ochrana přístupu.** Hash i kód kontroly jsou ve veřejném JS balíčku, takže kdo je přečte, může kontrolu obejít, a krátké heslo se z hashe dá dopočítat. Data v Supabase (`events`, `news`) zůstávají čitelná každému, kdo zná publishable klíč.

### Ochrana dat

Scraper nikdy nemaže naslepo. Uložené akce zdroje se ponechají, pokud zdroj selhal, nevrátil nic, nebo vrátil méně než 30 % toho, co už známe. Při selhání všech zdrojů se databáze vůbec nemění. Hotové akce se mažou vždy.

### Obrázky z Facebooku

Stránka události na Facebooku ukazuje pod událostí i náhledy *jiných* událostí („Navrhované události“) a ty mohou být větší než malý plakát. Proto se nebere „největší obrázek na stránce“: plakát je jen fotka, která není odkazem na jinou událost a není pod návrhy. Když ho nejde určit, použije se náhled z přehledu události, a když ani ten není, akce zůstane bez obrázku. Rozhoduje `pickEventImage` v `server/sources/facebook.ts`, hlídají ho testy.

Odkazy na fotky z Facebooku jsou podepsané a po několika dnech přestanou fungovat (parametr `oe` v URL), takže se musí scrapovat pravidelně.

## Zdroje dat

MěDK, Kina Karviná, RKKA (knihovna), LiveSport (MFK Karviná, HCB Karviná, JKH GKS Jastrzębie), GoOut (Karviná), Hard Cafe a Facebook (Lodičky Dokořán, Hasiči, knihovna, město, SVC Juventus, Valíme se, Rodinná Porodnice, TJ Jäkl, Inspira eventy, OPF SU + discovery Karviná). Parsování je v `server/sources/`.

## Supabase

Schéma je verzované v `supabase/migrations/`. Po změně schématu přegenerujte typy:

```bash
npx supabase gen types typescript --project-id <ref> > lib/database.types.ts
```

## Nasazení webu

Push do `main` spustí [`eas-deploy.yml`](.github/workflows/eas-deploy.yml): kontrola typů, testy, `expo export --platform web` a `eas deploy`. Workflow vyžaduje GitHub **variables** `EXPO_PUBLIC_SUPABASE_URL` a `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (hodnoty se vkládají do webového balíčku při buildu) a secret `EXPO_TOKEN`.
