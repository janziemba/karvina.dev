# Kam v Karvině

Agregátor kulturních akcí v Karviné. Expo Router app (web + mobilní) s daty uloženými v InstantDB. Scraping všech zdrojů (včetně Facebooku) běží v GitHub Actions.

## Architektura

```
GitHub Actions (cron) → npm run scrape → scrape 9 zdrojů → dedup → upsert do InstantDB
                                                                         ↑
Expo app (web / iOS / Android) ← useQuery ← InstantDB ──────────────────┘
```

## Vývoj

Vyžaduje Node.js 20+.

```bash
npm install
cp .env.example .env  # doplň INSTANT_APP_ID, INSTANT_APP_ADMIN_TOKEN
npx expo start --web
```

## Proměnné prostředí

| Proměnná | Kde se používá | Popis |
|---|---|---|
| `INSTANT_APP_ID` | Scrape script (server) | InstantDB app UUID |
| `EXPO_PUBLIC_INSTANT_APP_ID` | Klient (RN) | Stejné UUID, prefixem `EXPO_PUBLIC_` dostupné v klientu |
| `INSTANT_APP_ADMIN_TOKEN` | Scrape script (server) | Admin token pro zápis do InstantDB |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Scrape script (server) | Gemini API klíč pro klasifikaci a deduplikaci |

## Scrape

```bash
# Lokálně:
npm run scrape

# Vyžaduje INSTANT_APP_ID, INSTANT_APP_ADMIN_TOKEN, GOOGLE_GENERATIVE_AI_API_KEY
# Pro Facebook scraping je potřeba mít nainstalovaný Playwright Chromium:
npx playwright install --with-deps chromium
```

Na produkci scraping běží automaticky přes GitHub Actions workflow (`.github/workflows/scrape.yml`), denně v 12:00 pražského času. Lze spustit i manuálně přes GitHub UI (workflow_dispatch).

## Zdroje dat

MěDK, Kina Karviná, RKKA (knihovna), LiveSport (MFK Karviná, HCB Karviná, JKH GKS Jastrzębie), GoOut (Karviná), Hard Cafe, Facebook (Lodičky Dokořán, Hasiči, knihovna, město, SVC Juventus, Valíme se, Rodinná Porodnice, TJ Jäkl, Inspira eventy, Hard Cafe, OPF SU + discovery Karviná). Parsování v `server/sources/`.

## InstantDB schema

Definice v `instant.schema.ts`. Po změnách pushněte:

```bash
npx instant-cli push schema --yes
npx instant-cli push perms --yes
```
