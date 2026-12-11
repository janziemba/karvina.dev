# Pilot: stránka události v Next.js

Zkouška, jak by vypadal přepis webu z Expo na Next.js. Přepsaná je jediná stránka, `/udalost/[slug]`, včetně souvisejících
termínů. Seznam, kalendář, zprávy a počasí se nepřepisovaly. `app/page.tsx` je jen nouzový rozcestník, aby se do stránek
událostí dalo proklikat a zase se vrátit.

**Pilot obchází zámek na heslo (`SiteLock`) a nesmí se nasazovat.** Je to zkouška na větvi, ne součást nasazení.
Kořenový `yarn typecheck`, `yarn test` i `eas-deploy.yml` ho ignorují (`web` je v `exclude` kořenového `tsconfig.json`).

## Spuštění

```sh
cd web
yarn install
# .env.local: jen dvě veřejné hodnoty z kořenového .env (Next kořenový .env nečte, tajné klíče sem nepatří)
grep '^EXPO_PUBLIC_SUPABASE' ../.env > .env.local
yarn build && yarn start -p 3100    # nebo `yarn dev`
```

Příklad: <http://localhost:3100/udalost/hexe-magicky-svet-cc156f7e> (slug se mění s daty, vezměte libovolný z rozcestníku).

## Co se sdílí s Expo appkou

Kód z `../lib` se importuje přímo (`@lib/*`): `events` (dotazy do Supabase), `formatting`, `ics`, `venueAddress`, `theme`,
`types`, `eventCategory`, `targetAudience`. Dvě poslední importují ikony z `lucide-react-native`; web je dostane z
`lucide-react` přes alias v `next.config.ts` a `tsconfig.json` (stejné názvy i props), takže soubory zůstaly beze změny.
Ve `../` se nezměnilo nic kromě `tsconfig.json` (`exclude`) a `.gitignore` (`.next/`, `web/next-env.d.ts`, `*.tsbuildinfo`).

## Co pilot ověřil

- `og:title`, `og:description` a `og:image` jsou v syrovém HTML (`curl`), tedy náhledy sdílených odkazů fungují.
- Neexistující událost vrací **HTTP 404** s `noindex`. Zastaralý slug se starým názvem a platným id se najde (stejně jako v Expo).
- Stránky se cachují 5 minut (`x-nextjs-cache: MISS` 230 ms, potom `HIT` 1,5 ms).
- Vzhled: stejné výšky stránek jako v Expo na 390 i 1280 px, liší se jen 0,2–0,4 % pixelů, rozptýlených po celé stránce (nejspíš vykreslení písma z jiných souborů Figtree; po pixelech jsem to neprocházel).
- Chování: lightbox (Esc, návrat fokusu, zámek scrollu, zoom dvojklikem), stažení `.ics` se správným časem, skutečné odkazy
  `<a target="_blank" rel="noopener">`, „Zpět na seznam“ (historie i přímé otevření), obnovení scrollu seznamu.
- Server v `TZ=Pacific/Auckland` vykreslí stejná data jako v Praze (`úterý 15. 12. · 20:00`).
- Plakáty: portrétní (poměr 0,56), velmi široký (2,52) i landscape mají stejně velký rám a stejnou výšku stránky jako v Expo
  (ořez poměru stran funguje); portrétní plakát se na 1280 px liší v 1 % pixelů, protože se velký obrázek (1080×1920) při
  zmenšení převzorkuje jinak. Selhání načtení obrázku: stejná výška stránky jako v Expo, ikona kategorie jako náhrada.
- Výpadek databáze (simulovaný proxy, která vrací 503): HTTP 500, chyba se necachuje a „Zkusit znovu“ po zotavení načte
  událost bez přenačtení stránky.
- `yarn dev`: bez varování a chyb v konzoli (včetně hydratace) na seznamu, dvou událostech a při otevření/zavření lightboxu.
- Klíče Supabase nejsou v klientském balíčku. JS stránky: 146 kB gzip. Pro orientaci celá Expo appka: 877 kB gzip (z buildu
  `dist/` ze 20. 10. 2026, tedy starého), ale to je celý web najednou, takže to není srovnání jedna ku jedné.

## Záludnosti, na které jsme narazili

1. **`revalidate` samo nestačí.** Na dynamické trase nedělá nic, dokud stránka nemá `generateStaticParams` (stačí `return []`).
   Bez něj měly všechny odpovědi `Cache-Control: no-store` a každá návštěva volala Supabase.
2. **`loading.tsx` by z 404 udělal 200.** Po zahájení streamování už stavový kód nejde změnit. Segment události ho proto nemá,
   takže při přechodu na stránku není skeleton, prohlížeč počká na server (~0,1–0,2 s).
3. **404 se cachuje 5 minut** (i neexistující slugy, každý dostane vlastní záznam v cache). Událost, která se objeví do 5 minut
   po dotazu na její adresu, se do té doby zobrazí jako 404. Před nasazením rozmyslet.
4. **Funkce se nedají předat z serverové komponenty do klientské.** Ikony se tedy nepředávají jako komponenty, `Poster` bere
   hotový prvek `fallback`.
5. **`router.canGoBack()` v prohlížeči není.** `history.length` počítá i weby, odkud návštěvník přišel. `NavTracker` počítá
   stránky navštívené v appce (30 řádků). Slabé místo: přímé otevření + „Další termíny“ (`replace`) napočítá 2 a tlačítko
   by pak vedlo ven z webu. Vzácné, ale existuje.
6. **Sdílený kód mimo adresář vyžaduje `turbopack.root` na kořen repa**, takže bundler sleduje celé repo (včetně `ios/` a
   kořenového `node_modules`). Sdílený `lib/events.ts` navíc bere `@tanstack/react-query` a `@supabase/supabase-js` z kořenového
   `node_modules`, takže by na CI/Vercelu musel být nainstalovaný i kořen. Skutečná migrace by měla `lib/` vyčlenit do balíčku
   (workspace) a rozdělit `events.ts` na dotazy bez hooků a hooky. Stejně tak `eventCategory.ts`, `targetAudience.ts` a
   `listPosition.ts` míchají popisky s React Native importy.
7. **Výchozí chování React Native se liší od HTML**: `View` je sloupcový flex (každý `div` s `flex-row`/`items-center`/`gap-*` musí
   mít `flex`), `Text` nemá sémantiku (musí se vybrat `h1`/`h2`/`p`/`span`), `numberOfLines` je `line-clamp`,
   `onLayout` (TileGrid) je container query, `useWindowDimensions` (Poster) jsou CSS proměnné a `md:`.
8. **Font**: Expo má pro každou tloušťku zvláštní rodinu. Třídy `font-sans-medium/semibold/bold` zůstaly (`@utility`
   v `globals.css`), ale míří na jednu Figtree se správnou tloušťkou.
9. **`reset()` v `error.tsx` data nenačte znovu**, jen znovu vykreslí chybový výstup. Pro „Zkusit znovu“ je správné `retry()`
   (Next 16.5; zjištěno z dokumentace a ověřeno simulovaným výpadkem, první verze pilotu používala `reset`).
10. **`next dev` zapisuje do složky `AGENTS.md`** s pokyny pro AI agenty (dva bloky: `agentRules` a `agentUpgrade`). V
   `next.config.ts` je obojí vypnuté, aby pilot nezanechával soubory, které nikdo nenapsal.
11. **Dvě drobná zlepšení oproti Expo**: odkazy jsou skutečné `<a>` (funguje prostřední tlačítko a „kopírovat adresu“) a
   lightbox je nativní `<dialog>` (fokus a Esc zdarma).

## Neověřeno

- Vše běželo jen v Chromiu (Playwright). Safari, Firefox a skutečný telefon ne.
- Lightbox: zkoušeno Esc, tlačítko zavřít, dvojklik a návrat fokusu, vše na desktopu. Zavření kliknutím na pozadí a dotykové
  gesto (dvojité klepnutí, pinch) ne, `touch-manipulation` a nativní pinch jsou jen předpoklad.
- Čtečka obrazovky a klávesnice (kromě Esc a fokusu v lightboxu).

## Nepřepsáno / otevřené

- `SiteLock` (viz výše). **Náhledy odkazů a heslo se přetahují:** zámek na serveru (middleware) by znamenal, že crawler
  (Facebook, Messenger, iMessage) stránku neuvidí, takže bez og tagů zůstane to, kvůli čemu se Next přepisuje. Rozhodnutí je
  na vás: veřejné stránky událostí s heslem jen na ostatních částech, nebo vše pod heslem a bez náhledů.
- Zastaralý slug se vykreslí pod starou adresou. Lepší by byl přesměrování (301) na kanonickou, a `canonical` v metadatech.
- Seznam s postupně načítanými dny (`lib/listPosition.ts` ukládá, co už bylo načteno) se bude muset přepsat i v Next.
- Další části (seznam + filtry v URL, kalendář, zprávy, počasí s dotazy z prohlížeče, přehrávač briefingu) nejsou vůbec
  zkoušené.

## Odhad zbytku

Naměřeno: od prvního souboru po první commit to trvalo asi 10 minut a s ověřováním a opravami, které z něj vyplynuly
(`retry`, `AGENTS.md`, ISR), asi 25 minut práce agenta. Přepsáno bylo 913 řádků Expo kódu (stránka + `Poster`, `Badge`,
`EventCard`, `TileGrid`, `WebHead`, `PageScrollView`) na 941 řádků Next kódu, tedy zhruba 1:1. UI má celkem asi 4,1 tis.
řádků, zbývá kolem 3,2 tis.

Lineární přepočet vychází na asi hodinu a půl práce agenta. **Tak to nebude**: tahle stránka byla ze všech nejvhodnější pro
server (čtení dat podle adresy, žádný stav). Seznam s filtry v URL a postupným načítáním dnů, kalendář, počasí s dotazy z
prohlížeče a přehrávač briefingu jsou práce se stavem v klientovi a vyžadují rozhodnutí (kdo drží stav filtrů, co se cachuje,
jak se chová zámek). Můj tip je **půl až jeden pracovní den práce agenta plus vaše kontrola a rozhodnutí**, ale je to tip,
ne měření: vychází z jedné stránky, která byla navíc nejlehčí.
