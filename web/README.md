# karvina.dev: rozcestník a projekty

Web na adrese karvina.dev: úvodní stránka (`/`) je **rozcestník**, ze kterého se jde do jednotlivých projektů. Je to jedna aplikace v
Next.js 16 (Vercel, Root Directory `web`); každý projekt má v ní svou složku. Web je veřejný, za heslem je jen projekt Zprávy (viz „Heslo“).

| Projekt | Adresa | Složka | Co to je |
| --- | --- | --- | --- |
| Kam v Karviné | `/kam` | `app/kam/` | akce: seznam, kalendář a stránka události; stránky napsané v Next ([README](app/kam/README.md)) |
| Zprávy z Karviné | `/zpravy` | `app/zpravy/` | zprávy z místních zdrojů a ranní přehled, **za heslem** ([README](app/zpravy/README.md)) |
| Počasí v Karviné | `/pocasi` | `app/pocasi/` | počasí, radar, ovzduší a výstrahy ([README](app/pocasi/README.md)) |
| Karviná 3D | `/3d` | `app/3d/` + `public/3d/` | hotový statický web, 3D mapa a hra ([README](app/3d/README.md)) |
| Svoz odpadu | `/odpad` | `app/odpad/` | ulice → kalendář (.ics) svozů odpadu na rok 2027 podle harmonogramů TS Karviná ([README](app/odpad/README.md)) |

## Jak je to uspořádané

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
registr, a to, co používá víc projektů, v `app/_components/` (hlavička `PageHeader`, `Badge`, `Poster`, `TileGrid`, `FilterControls`, `Providers`,
`PageError`, `SiteFooter`). Projekt `app/<slug>/` smí mít vlastní `layout.tsx` (zprávy a počasí mají svůj s react-query, akce s počítadlem stránek; na
rozcestníku ani ve 3D se tak nenačítají), vlastní `_components/` a `_lib/` (složky s podtržítkem Next nepovažuje za adresy) a vlastní README.

## Jak přidat projekt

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
6. `yarn typecheck && yarn build`, spustit a projít rozcestník i projekt (viz „Spuštění“).

Statický projekt je odkaz `<a>` (celé načtení stránky), projekt v Next je `Link`; to rozhodne `kind`.

## Spuštění

```sh
cd web
yarn install
# .env.local: jen dvě veřejné hodnoty z kořenového .env (Next kořenový .env nečte, tajné klíče sem nepatří)
grep '^EXPO_PUBLIC_SUPABASE' ../.env > .env.local   # (předpona EXPO_PUBLIC_ zůstala z doby Expo aplikace, viz ../README.md)
echo 'WEBSITE_PASSWORD=zvolte-heslo' >> .env.local   # bez něj je web zamčený a nedá se přihlásit
# (pro vývoj bez hesla místo toho: echo 'DISABLE_PASSWORD_GATE=1' >> .env.local)
yarn build && yarn start -p 3100    # nebo `yarn dev`
```

Adresy: `http://localhost:3100/` (rozcestník), `/kam`, `/zpravy`, `/pocasi`, `/3d`. Heslo se zadává na `/prihlaseni`.

## Heslo

Web je veřejný. **Za heslem je jen projekt Zprávy (`/zpravy`)**: její zdroje (deníky, ČTK, HN a další) povolují jen
osobní a nekomerční použití. Veřejné je všechno ostatní: rozcestník, akce (`/kam`), počasí, svoz odpadu a `/3d`.

- **Které adresy jsou chráněné** se určuje v manifestech projektů, v poli `passwordPaths` (`app/zpravy/project.ts`). Porovnává se začátek
  adresy, takže `/zpravy` kryje i `/zpravy.rsc` a podobné zápisy. `needsPassword()` v `lib/siteGate.ts` adresu
  nejdřív přečte stejně jako Next (dekóduje `%79`, sloučí `//` a `..`, ignoruje velikost písmen) a v pochybnosti říká „ano“.
- Hlídá to `proxy.ts` (dříve `middleware`) na serveru, **dřív než se vykreslí stránka nebo se vrátí cachovaná kopie**: bez cookie
  nedostane návštěvník nic, ani HTML, ani data, ani náhled odkazu. Ostatní adresy projdou bez zásahu.
- Přihlašovací stránka `/prihlaseni` (server action), po přihlášení návrat na původní adresu i s dotazem. Cookie `kvk_gate` je
  `httpOnly`, `SameSite=Lax`, 30 dní a obsahuje HMAC hesla, ne heslo. Změna `WEBSITE_PASSWORD` odhlásí všechny.
- **`WEBSITE_PASSWORD`** (běhová proměnná, nesmí být `NEXT_PUBLIC_*` ani v `env:`) je heslo. Bez ní je chráněná stránka zamčená úplně
  (nezamyká se „na otevřeno“) a zbytek webu běží. `DISABLE_PASSWORD_GATE=1` bránu vypne i pro chráněné stránky (jen pro vývoj bez hesla; web je veřejný i bez něj, proto to jméno; starý `SITE_ACCESS=public` už nic nedělá); čte se
  za běhu, ale `robots.txt` se skládá při buildu, takže po přepnutí je potřeba nové nasazení.
- **Vyhledávače:** veřejné stránky se smí indexovat (`robots.txt`: `Allow: /`). Chráněná stránka a přihlášení mají `Disallow` v `robots.txt`,
  hlavičku `X-Robots-Tag: noindex, nofollow` a `noindex` v metadatech. Odkazy na veřejné stránky mají náhled (`og:` tagy jsou v HTML).
- **Ranní přehled** (přehrávač v hlavičce) se skládá ze zpráv, a proto je jen na stránce Zprávy. Na ostatních stránkách se nezobrazuje a
  při odchodu ze Zpráv se přehrávání zastaví (`stopPlayback` v `../lib/briefingPlayer.ts`).
- **Čeho se brána netýká:** chrání stránku, ne data. Tabulka `news` i soubor `latest.json` s textem přehledu jsou v Supabase čitelné veřejným
  klíčem (ten je v balíčku záměrně, stejně jako u akcí), takže kdo ví, kam se dívat, je přečte i bez hesla. Skutečné omezení by chtělo
  zpřísnit RLS a číst zprávy ze serveru po kontrole cookie. **Chybí omezení počtu pokusů**: server action jen zdržuje chybné pokusy o
  0,4 s; sdílené počítadlo v serverless prostředí není. Jedno sdílené heslo, žádní jednotliví uživatelé.
- **Karta „Zprávy z Karviné“** na rozcestníku je vidět i nepřihlášenému (je na ní štítek „Za heslem“); vede na přihlášení a po něm na zprávy.
- Na Vercelu **Hobby neexistuje Password Protection** ([placené rozšíření Pro](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/password-protection)),
  proto je brána v aplikaci.
- Přesměrování starých adres (`next.config.ts` → `redirects`) běží **před** bránou, takže prozradí jen to, že `/karvinok/zpravy` se dnes jmenuje
  `/zpravy`; potom už platí brána.

## Nasazení na Vercel (Hobby) a doména karvina.dev

Vercel MCP v tomhle prostředí nebyl k dispozici, kroky jsou proto ručně. Postup:

1. **Projekt:** Import z GitHubu, **Root Directory `web`**, Framework Preset Next.js, Node 22 (z `engines`), volba „Include source files
   outside of the Root Directory“ zapnutá (u nových projektů je výchozí; `web/` čte `../lib`). Install a build příkazy nechat výchozí.
2. **Proměnné** (Production i Preview): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (potřebuje už build) a
   `WEBSITE_PASSWORD` (stejné heslo jako dosud). `DISABLE_PASSWORD_GATE` nenastavovat.
3. **Region funkcí** nastavit blízko Supabase projektu (server volá databázi při každém sestavení a obnovení cache).
4. **Ověřit na adrese `*.vercel.app`:** `/zpravy` bez cookie vrací 307 na `/prihlaseni` (to je jediné, na čem teď ochrana zpráv stojí, a
   že `proxy` běží před cache CDN, jsem na Vercelu neověřil), po přihlášení se zprávy zobrazí; ostatní stránky se otevřou bez hesla.
5. **Doména:** v projektu přidat `karvina.dev`, u registrátora nastavit záznamy přesně podle hodnot, které Vercel u domény ukáže (A pro
   apex, CNAME pro `www`), odstranit staré AAAA, u Cloudflare vypnout proxy. `.dev` je (podle mých znalostí) jen HTTPS, takže chyba v DNS
   vypadá jako web, který se nenačítá.
6. **Scrapery** v GitHub Actions nechat běžet (na hostingu webu nezávisí). Workflow `eas-deploy.yml`, který nasazoval starý Expo web, je smazaný;
   starý web na kamvkarvine.expo.app zůstává dostupný, dokud se neodstraní projekt na Expo straně.
7. **Čeho si všimnout:** Vercel sám nespouští `yarn test` ani typecheck kořene; nechte GitHub Actions jako povinnou kontrolu na `main`.
   Build potřebuje dosažitelný Supabase. Hobby je jen pro nekomerční použití ([Terms](https://vercel.com/legal/terms)).
8. **Adresy po rozdělení na projekty:** Karviňok byl dřív na kořeni (`/`, `/zpravy`, `/kalendar`, `/pocasi`, `/udalost/…`), potom na `/karvinok/…`.
   Od 2026-12-14 je rozdělený na tři projekty: akce na `/kam`, zprávy na `/zpravy`, počasí na `/pocasi`. Staré adresy přesměrují jedním skokem
   (307, ne trvalé, s dotazem): `/karvinok` → `/kam`, `/karvinok/kalendar` → `/kam/kalendar`, `/karvinok/udalost/…` → `/kam/udalost/…`,
   `/karvinok/zpravy` → `/zpravy`, `/karvinok/pocasi` → `/pocasi`, a z kořene `/kalendar` a `/udalost/…`; `/` bez dotazu je rozcestník,
   `/` s filtrem (`?kategorie=…`, `?hledat=…`, `?cilovka=…`, `?datum=…`) míří na `/kam` s týmž dotazem. (Dřívější přesměrování `/zpravy` a
   `/pocasi` na `/karvinok/…` jsou zrušená: dnes jsou to skutečné stránky.) Ověřeno produkčním buildem (`next build` + `next start`), na Vercelu ne.
