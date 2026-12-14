# Karviná 3D (`/3d`)

Projekt na rozcestníku karvina.dev (viz `../../README.md`). Složka obsahuje: `project.ts` (karta na rozcestníku a pravidla pro
`next.config.ts`), `update.mjs` (zkopíruje novou verzi projektu do `public/3d`), `make-lite.mjs` (zmenšené fasády pro telefony do
`public/3d-lite`) a tento popis. Samotné soubory webu **musí** ležet v `public/3d` (Next servíruje soubory jen z `public/`), ne tady.

3D model a hra Karviné je statická stránka (Three.js, bez Reactu) v `public/3d`, na adrese `/3d`. Do Nextu se nezapojuje, web ho jen servíruje: `next.config.ts` z registru projektů (`../../projects.ts`) vezme přepis `/3d` na `/3d/index.html` a pravidla z `project.ts` v této složce (cache, zmenšené fasády pro telefony). Je veřejné (za heslem je jen stránka Zprávy).

- **Aktualizace:** po nové verzi projektu (`Karvina-3D/vytvor-web.py` vytvoří `~/Downloads/Karvina-3D-web`) spustit ve `web/`
  `node app/3d/update.mjs` (případně s cestou ke složce jako argumentem), **potom `node app/3d/make-lite.mjs`** (zmenšené
  fasády pro telefony, viz níže), pak commit a push. Skript zkopíruje jen změněné
  soubory, smaže ty, které ve zdroji už nejsou, vynechá `.htaccess`, `_headers` a `NAHRAT-NA-WEB.txt` a do `index.html` vloží
  `<base href="/3d/">`. Bez něj by relativní cesty stránky (`js/…`, `data/…`) na `/3d` bez lomítka mířily do kořene webu.
- **Cache:** stránka, skripty a data se ověřují při každé návštěvě (při beze změny jen 304), aby se po aktualizaci nemíchaly nové
  skripty se starými daty; postavy (`humans/`, 240 MB, nemění se) se drží týden.
- **Velikost:** asi 270 MB ve 216 souborech, největší soubor má 10 MB (GitHub odmítá nad 100 MB). Návštěvník na počítači stáhne
  postupně až asi 280 MB, na telefonu asi 140 MB. Hobby má 100 GB Fast Data Transfer za měsíc a po překročení Vercel pozastaví
  celý účet, tedy i ostatní stránky. `/3d` je **veřejné**, takže to hrozí: asi 360 návštěv na počítači za měsíc stačí na celý limit. Před větším provozem postavy zmenšit nebo je
  dát na jiný hosting.
- **iPhone a další telefony:** stránka načte všech 50 fotografií fasád (`tex/facade`, 2048 px široké, až 4520 px vysoké) jako
  nekomprimované textury s mipmapami, dohromady asi 0,9 GB paměti GPU. Safari na iPhonu takovou kartu ukončí bez jakékoli chyby
  (hláška „Při opakovaném načítání došlo k potížím“; paměť sdílí CPU a GPU a limit Apple nezveřejňuje). Telefonům (User-Agent s
  `iPhone|iPod|Android|Mobile`) proto `project.ts` (přes `next.config.ts`) na adrese `/3d/tex/facade/…` podstrčí kopie široké nejvýš 1024 px z
  `public/3d-lite/` (vyrábí je `make-lite.mjs` přes `sharp`; kód stránky zůstává beze změny a nic v něm na velikosti
  obrázku nezávisí). Měřeno v emulaci telefonu (Chromium, odhad z volání WebGL): odhad texturní paměti 2,24–2,36 GB → 1,73 GB.
  **Neověřeno na skutečném iPhonu.** iPad, který žádá o verzi pro počítač, dostane plné soubory. Dál se dá snížit šířku
  (`MAX_WIDTH` v `make-lite.mjs`), poslat telefonům menší `humans/index.json` (postavy jsou KTX2/ASTC, asi 0,3 GB) nebo zmenšit základ scény
  přímo v projektu Karvina-3D; to je změna v jejich kódu.
- **Živé autobusy z ODIS** a skutečný pohled Google tu nejsou (stránka je zapíná jen na `localhost`).
- Ověřeno produkčním buildem (`next build` + `next start`, Playwright), bez cookie (`/3d` je veřejné): stránka i hra se načtou, typy souborů
  (i `.wasm`) a hlavičky cache sedí, `/3d/` přesměruje na `/3d`, telefon dostane zmenšené fasády. Na Vercelu neověřeno.

## Data města Karviné (kontejnery, parkování, osvětlení, uzavírky)

Stránka čte data z veřejného mapového portálu města (gis.karvina.cz). **Podmínky jejich dalšího použití nejsou vyřešené**: portál u vrstev
žádnou licenci neuvádí. Dokud město písemně nepotvrdí, že je smí reprodukovat třetí strana (portál má formulář „Žádost o výdej dat“), **tato data
nezveřejňovat** (nemergovat do `main`, nenasazovat). Proto jsou v samostatných souborech `data/city/*` a ne v datech z OpenStreetMapu (ODbL), a stránka
uvádí zdroj (O modelu → „mapový portál Statutárního města Karviná“).

- **`gis-city.mjs`** (`node app/3d/gis-city.mjs [--src …] [--out …] [--refresh] [--force] [--dry]`) stáhne tři vrstvy a zapíše do
  `<Karvina-3D>/data/city/`: `containers.json` (251 kontejnerových stání, 1 575 nádob podle druhu z poznámky města), `parking.json` (parkovací místa v plochách,
  ve kterých model žádná neměl; 720 ploch, asi 6 160 míst) a `lamps.json` (5 657 stožárů i s výškou). Odpovědi cachuje 12 hodin v tmp (město nezatěžovat
  opakovaným stahováním), neúplnou odpověď (timeout, špatný JSON, příliš málo prvků) nepřijme a výrazně menší výsledek proti stávajícímu souboru odmítne (`--force`).
  Postup: `node app/3d/gis-city.mjs` → `python3 vytvor-web.py` (v `Karvina-3D`) → `node app/3d/update.mjs` → commit. Obnova stačí třeba jednou za čtvrt roku.
- **Změny v kódu stránky se dělají ve zdrojové složce `~/Downloads/Karvina-3D/js`**, ne v `public/3d` (to přepíše `update.mjs`). Nové jsou `js/citydata.js` (načte
  `data/city/*` a sloučí je s daty modelu; chybějící soubor = chování jako dřív), `js/containermarks.js` (tečky na stáních, chip „Kontejnery“) a `js/closures.js`
  (uzavírky). Hák je v `main.js`, drobné úpravy v `city.js` (`buildLamps` s výškou a druhem lampy), `furniture.js` (skutečné kontejnery místo odhadnutých
  řad u paneláků, tam kde město stání eviduje) a `sim.js` (zavřená ulice je pro auta 60× dražší a nespawnuje se na ní).
- **Sloučení:** stávající (generované) lampy do 40 m od skutečného stožáru se zahodí, ostatní zůstávají (státní silnice a soukromé areály město neeviduje);
  parkovací místa se jen přidají (plochy, kde model už stání měl, se nemění); kontejnery u domů do 55 m od skutečného stání se neodhadují.
- **Uzavírky:** `live/closures/route.ts` (`GET /3d/live/closures`) vrací z NDIC (ŘSD, podle portálu města) uzavírky a omezení v Karviné: začátek a konec (ISO UTC; město
  je píše pražským časem), titulek, důvod, objížďku a geometrii. Odpověď drží 10 minut v paměti a pro CDN `s-maxage=600`; když město neodpoví, vrátí
  poslední dobrou, jinak `{ ok: false, closures: [] }` a stránka uzavírky prostě nemá. Nic se nespouští při buildu. Stránka kreslí pruhy a zábrany, popisek, seznam
  v rohu a bere uzavírku podle **simulovaného času** (časovým posuvem jde vidět, co bylo nebo bude uzavřeno). Při `yarn dev`/serve.py (bez Nextu) žádné uzavírky nejsou.
- **Certifikát:** server portálu posílá jen svůj certifikát, bez zprostředkující CA („Alpiro RSA DV SSL CA 2“, Sectigo). Prohlížeče a curl si ji dohledají, Node ne
  (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`). `city-https.mjs` proto ke čtení z gis.karvina.cz přidá tuto veřejnou CA (platí do 2035-03-26), **ověřování zůstává zapnuté**.
  Až město změní poskytovatele certifikátu, spojení selže (skript hlásí chybu, uzavírky se nezobrazí); pak CA v `city-https.mjs` vyměnit.
- **Neověřeno:** na Vercelu (route a hlavičky; `/3d/live/` je z pravidla `no-cache` vyňato v `project.ts`), na skutečném telefonu (parkování zhruba zdvojnásobilo počet
  stání, 6 827 → asi 13 000), objížďky autobusů a zácpy po zavření ulice (otestováno jen směrování mezi koncovými uzly zavřených úseků).
