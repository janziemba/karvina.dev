# karvina.dev: rozcestník a projekty

Web na adrese karvina.dev: úvodní stránka (`/`) je **rozcestník**, ze kterého se jde do jednotlivých projektů. Je to jedna aplikace v
Next.js 16 (Vercel, Root Directory `web`) za jedním heslem; každý projekt má v ní svou složku.

| Projekt | Adresa | Složka | Co to je |
| --- | --- | --- | --- |
| Karviňok (Kam v Karviné) | `/karvinok` | `app/karvinok/` | akce, zprávy a počasí; stránky napsané v Next ([README](app/karvinok/README.md)) |
| Karviná 3D | `/3d` | `app/3d/` + `public/3d/` | hotový statický web, 3D mapa a hra ([README](app/3d/README.md)) |

## Jak je to uspořádané

```
web/
  app/
    page.tsx              rozcestník: karta pro každý projekt z projects.ts
    layout.tsx            společný základ (písmo, barvy, „přeskočit na obsah“); nic z projektů
    prihlaseni/           přihlášení (společné pro celý web)
    _components/          to, co používá rozcestník (ProjectCard)
    karvinok/             projekt: stránky + _components + _lib + project.ts + README.md
    3d/                   projekt: project.ts + skripty + README.md (soubory webu jsou v public/3d)
  public/3d, public/3d-lite   soubory statického projektu (Next servíruje jen public/)
  projects.ts             seznam projektů (pořadí karet); jediný soubor, který se při přidání projektu upravuje mimo jeho složku
  lib/project.ts          typ `Project`; lib/siteGate.ts  heslová brána
  proxy.ts                heslová brána na serveru (platí pro všechno, i pro /3d)
  next.config.ts          z projects.ts skládá přepisy, hlavičky a přesměrování
```

Pravidlo: **věc patří do složky projektu, pokud ji nepotřebuje nikdo jiný.** Společné jsou jen brána, kořenový layout, rozcestník a
registr. Projekt `app/<slug>/` smí mít vlastní `layout.tsx` (Karviňok má svůj: react-query a počítadlo stránek se tak nenačítají na
rozcestníku ani ve 3D), vlastní `_components/` a `_lib/` (složky s podtržítkem Next nepovažuje za adresy) a vlastní README.

## Jak přidat projekt

1. **Složka `app/<slug>/`**; `<slug>` je adresa (`karvina.dev/<slug>`).
   - *Stránky v Next:* `app/<slug>/page.tsx` a další. Odkazy uvnitř projektu stavět z jednoho místa (viz `app/karvinok/_lib/paths.ts`),
     ať se předpona nikde neopisuje.
   - *Hotový statický web:* soubory dát do `public/<slug>/` (s `index.html`; jestli používá relativní cesty, přidat do `index.html`
     `<base href="/<slug>/">`, viz `app/3d/update.mjs`). Adresa `/<slug>` se na `index.html` přepíše sama.
2. **`app/<slug>/project.ts`** podle `app/karvinok/project.ts` nebo `app/3d/project.ts`: `slug`, `kind` (`'app'` nebo `'static'`), `name`,
   `description`, `tags`, `icon`. Volitelně `redirects`, u statického webu `headers` a `rewritesBeforeFiles` (cache, soubory pro telefony).
   Soubor smí importovat jen **relativními** cestami (žádné `@/…`) a bez Reactu, protože ho čte `next.config.ts` mimo bundler.
3. **Řádek v `projects.ts`**: `import novy from './app/<slug>/project'` a přidat ho do pole `PROJECTS` (pořadí = pořadí karet).
4. **Ikona karty** je jedna z `ProjectIcon` v `lib/project.ts`; chcete-li novou, přidejte jméno tam a obrázek (z `lucide-react`) do `ICONS` v
   `app/_components/ProjectCard.tsx`.
5. Brána (`proxy.ts`) platí pro nový projekt hned; nic dalšího se nenastavuje.
6. `yarn typecheck && yarn build`, spustit a projít rozcestník i projekt (viz „Spuštění“).

Statický projekt je odkaz `<a>` (celé načtení stránky), projekt v Next je `Link`; to rozhodne `kind`.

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

Adresy: `http://localhost:3100/` (rozcestník), `/karvinok`, `/3d`. Heslo se zadává na `/prihlaseni`.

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
- Brána platí pro **všechno**: rozcestník, Karviňok i `/3d` (`proxy.ts` hlídá každou adresu kromě `/_next/static`, `/_next/image`,
  `favicon.ico` a `robots.txt`). Po přihlášení vás web vrátí na adresu, kam jste mířili, nebo na rozcestník.
- Přesměrování starých adres (`next.config.ts` → `redirects`) běží **před** bránou, takže prozradí jen to, že `/zpravy` se jmenuje
  `/karvinok/zpravy`; potom už platí brána.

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
8. **Adresy po rozdělení na projekty:** Karviňok byl dřív na kořeni (`/`, `/zpravy`, `/kalendar`, `/pocasi`, `/udalost/…`). Staré adresy
   přesměrují (307, ne trvalé, s dotazem) na `/karvinok/…`; `/` bez dotazu je rozcestník, `/` s filtrem (`?kategorie=…`, `?hledat=…`, `?cilovka=…`,
   `?datum=…`) míří na `/karvinok` s týmž dotazem. Ověřeno produkčním buildem (`next build` + `next start`), na Vercelu ne.
