# Počasí v Karviné v Next.js: `/pocasi`

Projekt na rozcestníku karvina.dev (viz `../../../README.md`). Počasí v Karviné: aktuální teplota, déšť v příštích dvou hodinách,
předpověď po hodinách i na týden, radar srážek, kvalita ovzduší a výstrahy ČHMÚ. Je veřejné. Dřív to byla stránka Karviňoku
(`/karvinok/pocasi`, ta přesměruje na `/pocasi`); o popisu a ověřování z doby přepisu viz `../kam/README.md`.

- **Data se berou v prohlížeči** (Open-Meteo, výstrahy ČHMÚ ze souboru, který vyrábí scraper, a radar), server pošle jen obal a stav
  načítání. Hooky jsou ve sdíleném `../../../lib` (`weather.ts`, `weatherAlerts.ts`) a potřebují react-query, proto `layout.tsx` obaluje
  stránku `Providers`.
- **Soubory:** `page.tsx` je jen metadata a `WeatherScreen`; části obrazovky (`WeatherNow`, `HourlyForecast`, `DailyForecast`, `RainNowcast`,
  `RainRadar`, `AirQualityCard`, `WeatherAlerts`, `WeatherAttribution`) jsou v `_components/`. Hlavičku dává sdílený `../_components/PageHeader.tsx`
  (tečka čerstvosti podle `WEATHER_FRESH_MS`), chybovou stránku sdílená `../_components/PageError.tsx`.
