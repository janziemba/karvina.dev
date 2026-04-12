# Kam v Karvině

Agregátor kulturních akcí v Karviné. Expo Router app (web + mobilní) s daty uloženými v InstantDB. Scraping zdrojů probíhá přes API route `/api/scrape`, kterou volá cron.

## Architektura

```
cron-job.org → POST /api/scrape → scrape 7 zdrojů → upsert do InstantDB
                                                          ↑
Expo app (web / iOS / Android) ← useQuery ← InstantDB ───┘
```

## Vývoj

Vyžaduje Node.js 20+.

```bash
npm install
cp .env.example .env  # doplň INSTANT_APP_ID, INSTANT_APP_ADMIN_TOKEN, CRON_SECRET
npx expo start --web
```

## Proměnné prostředí

| Proměnná | Kde se používá | Popis |
|---|---|---|
| `INSTANT_APP_ID` | API route (server) | InstantDB app UUID |
| `EXPO_PUBLIC_INSTANT_APP_ID` | Klient (RN) | Stejné UUID, prefixem `EXPO_PUBLIC_` dostupné v klientu |
| `INSTANT_APP_ADMIN_TOKEN` | API route (server) | Admin token pro zápis do InstantDB |
| `CRON_SECRET` | API route (server) | Bearer token pro autorizaci scrape endpointu |

## Scrape

```bash
# Lokálně po exportu:
npx expo export --platform web
npx expo serve --port 3456

# Trigger:
curl -X POST http://localhost:3456/api/scrape \
  -H "Authorization: Bearer $CRON_SECRET"
```

Na produkci nasaďte přes EAS Hosting (`eas deploy --prod`) a nastavte cron-job.org na POST `https://<url>/api/scrape` s hlavičkou `Authorization: Bearer <CRON_SECRET>`.

## Zdroje dat

MěDK, Kina Karviná, Lodičky Dokořán (kalendář města), lodickydokoran.cz, RKKA (knihovna), LiveSport (MFK Karviná, HCB Karviná, JKH GKS Jastrzębie), GoOut (Karviná). Parsování v `server/sources/`.

## InstantDB schema

Definice v `instant.schema.ts`. Po změnách pushněte:

```bash
npx instant-cli push schema --yes
npx instant-cli push perms --yes
```
