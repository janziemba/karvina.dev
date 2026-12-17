# Karviná 3D (`/3d`)

Projekt na rozcestníku karvina.dev (viz `../../../README.md`). Složka obsahuje: `project.ts` (karta na rozcestníku a pravidla pro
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
žádnou licenci neuvádí a město nepotvrdilo, že je smí reprodukovat třetí strana (portál má formulář „Žádost o výdej dat“). Majitel projektu je 2026-12-14 přesto
zveřejnil (`main`); písemné svolení města je stále potřeba získat. Proto jsou v samostatných souborech `data/city/*` a ne v datech z OpenStreetMapu (ODbL), a stránka
uvádí zdroj (O modelu → „mapový portál Statutárního města Karviná“).

- **`gis-city.mjs`** (`node app/3d/gis-city.mjs [--src …] [--out …] [--refresh] [--force] [--dry]`) stáhne tři vrstvy a zapíše do
  `<Karvina-3D>/data/city/`: `containers.json` (251 kontejnerových stání, 1 575 nádob podle druhu z poznámky města), `parking.json` (parkovací místa v plochách,
  ve kterých model žádná neměl; 720 ploch, asi 6 160 míst) a `lamps.json` (5 657 stožárů i s výškou) a `signs.json` (4 161 dopravních značek na 3 143 sloupcích). Odpovědi cachuje 12 hodin v tmp (město nezatěžovat
  opakovaným stahováním), neúplnou odpověď (timeout, špatný JSON, příliš málo prvků) nepřijme a výrazně menší výsledek proti stávajícímu souboru odmítne (`--force`).
  Postup: `node app/3d/gis-city.mjs` → `python3 vytvor-web.py` (v `Karvina-3D`) → `node app/3d/update.mjs` → commit. Obnova stačí třeba jednou za čtvrt roku.
- **Změny v kódu stránky se dělají ve zdrojové složce `~/Downloads/Karvina-3D/js`**, ne v `public/3d` (to přepíše `update.mjs`). Zdrojová složka není v gitu a aktualizace tarem (viz její NOTES.md) by úpravy potichu zahodila: **`karvina-3d-source.patch`** je rozdíl všech úprav (2026-12-14; 2026-12-17: sníh, bez seznamů a popisků uzavírek) proti původním `js/` a `index.html` (`cd ~/Downloads/Karvina-3D && git apply -p1 <cesta>/karvina-3d-source.patch` je znovu použije na čistou složku; nové moduly jsou v něm celé). Po další změně v `Karvina-3D` patch obnovit. Nové jsou `js/citydata.js` (načte
  `data/city/*` a sloučí je s daty modelu; chybějící soubor = chování jako dřív), `js/containermarks.js` (tečky na stáních, chip „Kontejnery“) a `js/closures.js`
  (uzavírky). Hák je v `main.js`, drobné úpravy v `city.js` (`buildLamps` s výškou a druhem lampy), `furniture.js` (skutečné kontejnery místo odhadnutých
  řad u paneláků, tam kde město stání eviduje) a `sim.js` (zavřená ulice je pro auta 60× dražší a nespawnuje se na ní).
- **Sloučení:** stávající (generované) lampy do 40 m od skutečného stožáru se zahodí, ostatní zůstávají (státní silnice a soukromé areály město neeviduje);
  parkovací místa se jen přidají (plochy, kde model už stání měl, se nemění); kontejnery u domů do 55 m od skutečného stání se neodhadují.
- **Uzavírky:** `live/closures/route.ts` (`GET /3d/live/closures`) vrací z NDIC (ŘSD, podle portálu města) uzavírky a omezení v Karviné: začátek a konec (ISO UTC; město
  je píše pražským časem), titulek, důvod, objížďku a geometrii. Odpověď drží 10 minut v paměti a pro CDN `s-maxage=600`; když město neodpoví, vrátí
  poslední dobrou, jinak `{ ok: false, closures: [] }` a stránka uzavírky prostě nemá. Nic se nespouští při buildu. Stránka kreslí pruhy a zábrany (**žádný popisek nad ulicí a žádný seznam v rohu**: nic nemá poletovat nad mapou; stejně tak tu není seznam spojů „Jízdní řád“ vlevo dole, zůstaly jen volitelné popisky vozidel) a bere uzavírku podle **simulovaného času** (časovým posuvem jde vidět, co bylo nebo bude uzavřeno). Při `yarn dev`/serve.py (bez Nextu) žádné uzavírky nejsou.
- **Certifikát:** server portálu posílá jen svůj certifikát, bez zprostředkující CA („Alpiro RSA DV SSL CA 2“, Sectigo). Prohlížeče a curl si ji dohledají, Node ne
  (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`). `city-https.mjs` proto ke čtení z gis.karvina.cz přidá tuto veřejnou CA (platí do 2035-03-26), **ověřování zůstává zapnuté**.
  Až město změní poskytovatele certifikátu, spojení selže (skript hlásí chybu, uzavírky se nezobrazí); pak CA v `city-https.mjs` vyměnit.
- **Neověřeno:** na Vercelu (route a hlavičky; `/3d/live/` je z pravidla `no-cache` vyňato v `project.ts`), na skutečném telefonu (parkování zhruba zdvojnásobilo počet
  stání, 6 827 → asi 13 000), objížďky autobusů a zácpy po zavření ulice (otestováno jen směrování mezi koncovými uzly zavřených úseků).
- **Dopravní značky** (`pk-dzs-z-i` + `pk-dzs-s-i`; `js/signs.js`): 4 161 značek na 3 143 sloupcích (28 „dopravních zařízení“ se nekreslí). Vlastní sloupek má 2 674, 469 značek visí na lampě
  (desky se přichytí na lampu, ne k bodu vedle ní). Desky stojí na sloupku odspodu podle `poradi` a mají zadní stranu ve tvaru desky. **Směr:** `rotace` je úhel proti směru hodin
  a je to směr jízdy, který značka oslovuje (deska hledí proti němu); ověřeno na 1 415 sloupcích podél silnice, z nichž 88 % pak stojí vpravo od oslovené jízdy (pravostranný provoz), 12 % (169)
  stojí vlevo a nechává se tak, jak je v registru. Bez `rotace` (třetina sloupků) hledí podél nejbližší silnice proti jízdě, sloupek vpravo. Naměřeno: 210 sloupků leží v jízdním pruhu
  (podle šířky silnice z grafu), 24 v obrysu budovy (z toho 22 na zdi, ty mají sloupek jako ostatní); stání (10) a nádoby (6) uvnitř budov se zahodily.
  Vzhled je **kreslený v prohlížeči**, ne oficiální obrázky (portál je nezveřejňuje a Wikimedia Commons má SVG jen pro 34 ze 168 označení): tvar a barva podle druhu, piktogram jen tam, kde ho
  potvrzuje název značky v registru (přednost, stop, zákaz vjezdu, zákaz zastavení/stání, rychlost, parkoviště, přechod, jednosměrka, slepá ulice, stezky, směry C 2–4), jinak kód. Rychlost se čte
  z textu (kód v registru je u všech `B20a80`). Dodatkové tabulky (E), směrové tabule (IS) a zóny (IZ) mají skutečný text z GIS (346 různých); na dotykových zařízeních se text vynechává
  (atlas 2048×~720 místo 2048×~1700), rychlosti ho mají vždy. Odhadnuté značky přednosti z `furniture.js` se do 14 m od skutečné P 2/P 4/P 6 nedělají (219 ustoupilo; 992 odhadnutých zůstává tam, kde
  registr žádnou nemá).
- **Opravy otočení a umístění značek** (`js/signfix.js`, volá ho `main.js` před stavbou mobiliáře; mění se jen data v paměti, soubor `signs.json` zůstává): značky mají stát **vpravo od silnice a hledět na řidiče, který jede proti nim po pravé straně**, s výjimkami (levá strana jednosměrky, ostrůvek, zeď, lampa). Pro každý sloupek se hledají silnice do 16 m, jejichž provoz jedoucí k sloupku vidí desku zepředu (do asi 32°) a má sloupek po pravé ruce (u jednosměrky stačí směr). **Deska, která žádnému takovému provozu nehledí do tváře, se otočí o půl kruhu, pokud tím sedí**; deska, která nesedí ani tak (hledí do vedlejší ulice, parkovací značka), se nechá. **Vlastní sloupek, který stojí na vozovce silnice, kterou obsluhuje** (model je o něco širší než skutečná), se přesune na kraj vozovky, 0,7 m za její okraj vpravo od oslovené jízdy; sloupky na lampě nebo na zdi a posun nad 8 m se nedělají. Na 3 143 sloupcích: 2 348 sedělo, **253 se otočilo, 177 přesunulo**, 395 se nechalo (neurčitelné) a 147 nemá silnici do 16 m. Nezávislé přepočítání (nejbližší silnice, jen desky podél silnice) před a po: značky vlevo od oslovené jízdy na dvousměrné silnici 85 → 16, na jednosměrce proti směru 154 → 36, na vozovce 150 → 12. Doba výpočtu 6 ms. Prohlédnuto na dvou místech před a po (otočená značka C 9a hledí k řidiči, stop B 2 stojí u kraje silnice a hledí na řidiče); **ostatní otočené a přesunuté značky jsem neprošel**, a protože se otáčí podle geometrie grafu silnic, ne podle významu značky, může se stát, že se otočí značka, která patří k opačnému provozu (levá strana skutečně existujících ostrůvků, parkovací a směrové značky).
- **Srážky** (`js/lampprops.js`, `js/signs.js`, `sim.js`): řízené auto naráží do kmenů stromů (už dřív; zastaví se jako o zeď), nově i do lamp a značek. **Velká lampa** (ocelový nebo betonový stožár, od 6 m; i každá generovaná bez udané výšky) je pevná
  překážka jako strom (`shared.solid`, poloměr 0,2 m) a auto zastaví. **Malá lampa** (zahradní a parková do 5 m a litinové lucerny ve Fryštátě) a **každá značka na vlastním sloupku** jsou „padací“ (`Props`, druh `pole`): drží proti pomalému tlaku
  (do 2,4 m/s) a při rychlosti se zlomí a spadnou ve směru nárazu; u lampy zhasne světelný kužel. Značky jsou jedna geometrie na čtverec 300 m, takže se sloupek převrací ve vertex shaderu podle malé textury (`uSignFall`, jeden texel na sloupek);
  lampy se přepisují v instancích (`chunkInstanced` si pamatuje, kde která je). Změřeno bezhlavým krokováním simulace (auto 11 m/s přímo na překážku): značky 4 z 5 spadly (pátá cesta byla zablokovaná), malé lampy 3 z 3, velké lampy 3 z 3 auto zastavily
  (13,5 → 0,4 m/s), stromy u silnice 3 z 3 (12,6–14 → 0,3–0,6 m/s). Neřeší se: značky na lampě (nepadají spolu s ní), kolize ostatních aut a chodců s nimi, zvuk a poškození auta navíc k tomu, co už `blow` dělá, a to, že spadlý sloupek zůstane ležet
  (po načtení stránky stojí zase všechno).
- **Lavičky, zastávky a pistole** (`furniture.js`, `sim.js`, `ragdoll.js`, `gta.js`): **lavička** je `Props` druhu `small` (hmotnost 70, poloměr 0,8 m): auto ji odsune a při silném nárazu převrátí (změřeno na pokusné lavičce uprostřed silnice: 3 z 3 převrácené, odsunuté o 3–5 m;
  skutečné lavičky stojí u zdí, kde se auto zastaví o budovu dřív). **Autobusová zastávka se sklem** je tři kruhy (dlouhý rám): náraz od 2,4 m/s **rozbije sklo** (skleněné panely zmizí přes atribut `iBroken` ve shaderu, střepy z `fx.debris` a zvuk
  `sirens.glass`), rám drží do asi 7,5 m/s a pak se celá zastávka převrátí po směru nárazu (změřeno: při ~7 m/s sklo praskne a rám auto zastaví, při ~11 m/s i spadne). **Sloupek zastávky bez přístřešku** padá jako značka. Zastávky ani lavičky se po načtení stránky
  samy nespraví. **Pistole:** zásah dřív volal `knock(…, 1.6)`, což je 6,3 m/s, nad hranicí 4,5 m/s, takže se spustil ragdoll „srážka autem“ (nohy zametené, tělo vyhozené) a postava odletěla. Nový druh `shot` předá tělu jen 1,2 m/s, hrudník o málo dozadu,
  nohy skoro nic a nic nezvedne: postava se zhroutí na místě (změřeno: posun 0,02–0,18 m místo 0,8–1 m za stejnou dobu).

## Sníh podle skutečného počasí

Sníh na mapě (padající i ležící) se v automatickém režimu ukáže **jen tehdy, když ho skutečné počasí v Karviné hlásí**; z ročního období se už nehádá.

- **`js/realweather.js`** se při startu (a pak každých 20 minut) zeptá Open-Meteo přímo z prohlížeče, stejně jako stránka `/pocasi` (bez klíče, CORS otevřený): hodinové `snowfall`, `snow_depth` a `weather_code`
  pro Karvinou, 2 dny zpět a 7 dní dopředu. **Sněží**, když je kód sněhový (71–77, 85, 86) nebo v hodině napadlo něco (`snowfall` > 0); od kódu 75/86 nebo 1,5 cm/h je to „Husté sněžení“.
  **Sníh leží** podle `snow_depth` (od půl centimetru tenká vrstva, kolem 14 cm zavřená). Pro simulovaný čas se bere nejbližší hodina hlášení.
- **Co znamená „bez sněhu“:** chybí hlášení (ještě se nenačetlo, požadavek selhal, odpověď je starší než 3 hodiny) nebo je simulovaný čas mimo rozsah hlášení (dál než 2 dny zpět a 7 dopředu): sníh není.
  Klimatický odhad (`climateWeather` dřív občas vybral „sníh“, `climateSnowCover` z toho spočítal pokrývku) už sníh nedělá: vybrané „sněžení“ se mění na „zataženo“. `climateSnowCover` zůstává v `env.js` jen pro lokální `real.js`.
- **Ruční volby zůstávají:** chip počasí „Sněžení“ a posuvník Sníh (tlačítko „Sníh automaticky“ se vrací k hlášení). Popisek vedle posuvníku ukazuje, co hlášení říká („sněží“, „sníh leží, nesněží“, „bez sněhu“, „bez dat“).
- **Teplota** (`temperatureAt`) zůstává modelová; strop pokrývky při simulovaných 4 °C a víc se zrušil (jinak by skutečný sníh za mírné simulované odpoledne zmizel).
- **Zdroj:** Open-Meteo.com, CC BY 4.0, jen nekomerční použití (uvedeno v „O modelu“); návštěvník tak posílá dotaz na api.open-meteo.com ze svého prohlížeče (jeho IP adresa jde tomu službě). Stejný limit a licence jako u `/pocasi`.
- **Ověřeno** bezhlavým Chromiem s Open-Meteo nahrazeným testovací odpovědí (sněží, nic, sníh jen zítra v poledne, jen ležící, selhání, ruční chip) a jednou se skutečnou službou; vykreslování je tam tak pomalé (~2 s na snímek), že se ověřuje směr změny po pár snímcích, ne konečná bělost.
  **Neověřeno** na Vercelu a na skutečném telefonu.

## Chodci a kruhové objezdy

Chodci nechodí přes kruhový objezd. V datech jsou stezky, které vedou středním ostrůvkem nebo přímo přes jízdní pás okruhu, a chodci po nich šli. `js/roundabout.js` před stavbou grafu chodníků vyřadí každou stezku,
která má bod uvnitř okruhu (osa jednosměrného okruhu: ostrůvek a vnitřní půlka vozovky); přechody na ramenech mimo okruh a chodník kolem dokola zůstávají. Okruhy najde `roundaboutRings()` v `sim.js`
(stejný kód, který dřív jen sloužil k tomu, aby se křižovatka s kruhovým objezdem nedostala semafory). Naměřeno: 10 okruhů nalezeno, ale jen **9 s kruhovostí ≥ 0,8** (4π·plocha/obvod²: 0,97–0,99; desátý u Olše s 0,61 je sousední objezd s objížďkou a přeskakuje se), vyřazeno 66 z 7 020 stezek; na zbylé síti (635 076 vzorků po metru) není uvnitř okruhu ani jeden bod a síť se nerozpadla (4 komponenty před i po, hlavní 5 243 → 5 216 uzlů).
**Neřeší se:** chodec, který se dostane na okruh jinak než po stezce (hra: hráč chodí kudy chce), a stezky těsně u okruhu, které se vyřadily i s přechodem, pokud ten sám zasahuje dovnitř (u nejmenších okruhů).

## Lavičky v řadách

Data mají u každé lavičky náhodný směr (z 63 laviček jich 30 stálo zády k nejbližší cestě, ze 32 blízkých dvojic mělo stejnou osu jen 4). `js/benchrows.js` je před stavbou mobiliáře (a dřív než si je vybere dav pro sezení, hra a srážky)
**natočí podél nejbližší cesty nebo ulice sedákem k ní** a lavičky stojící u téže cesty na téže straně do 14 m od sebe **postaví do řady**: společná vzdálenost od cesty (medián, aspoň půl šířky cesty + 0,9 m), rozestup aspoň 2,3 m
(posun podél cesty nejvýš 2 m, kolmo nejvýš 3 m, nikdy dovnitř budovy). Měřeno na datech: 62 z 63 laviček má nejbližší cestu, všech 62 je s ní rovnoběžných a hledí k ní (dřív 32 : 30), blízké dvojice mají stejnou osu 27 z 32 (dřív 4),
posunuto bylo 29 laviček nejvýš o 0,72 m, 12 řad. Odpadkové koše u laviček jdou za nimi. **Neřeší se:** lavičky u cesty, kterou data nemají, a to, jestli by lavička v parku měla hledět spíš na vodu nebo na výhled než na cestu.

## Auta jedou vpravo (vícepruhové silnice)

Na jednosměrné ulici se dvěma a více pruhy (jedna vozovka dělené silnice) jela auta skoro všechna v **levém** pruhu (měřeno: 0 % z 1 534 vzorků vpravo; pruh se při spawnu losoval, ale auta vjížděla z jednopruhových ulic s `lane = 0` a drželi si ho).
Teď platí (`laneChoice`, `exitLane`, `turnAt` v `sim.js`): **auto jede vpravo**; **odbočující doleva** se řadí do levého pruhu, hned při vjezdu, když je ulice krátká (do 120 m) nebo hustá, jinak se přeřadí v posledních 90 m, vždy o jeden pruh a jen do mezery;
**odbočující doprava** do pravého; **při hustém provozu** (pravý pruh zabírá aspoň pětinu délky ulice, nebo stojí fronta na jejím začátku) **jezdí rovně oběma pruhy**, nejdřív tím prázdnějším. Volba je jedna na auto a ulici (`c.lc`), aby se shodoval odhad pruhu pro zámky křižovatek s tím, co auto skutečně udělá.
Autobusy jízdního řádu jezdí vpravo jako dřív.
Měřeno bezhlavým krokováním simulace (6 míst, 420 kroků po 0,1 s): při hustotě 0,35 je 87–90 % vzorků vpravo (dřív 0–20 %), 100 % aut jedoucích rovně k blízké křižovatce je vpravo a odbočující doleva (27 ze 27) vlevo; při 1,0 jede oběma pruhy ~15–20 % aut.
Průjezdnost se nezhoršila nad šum mezi běhy (podíl stojících aut při 1,5: nové 27–33 % proti starým 15–31 %, rozdíl v důvodech stání nepatrný). **Neřeší se:** objíždění stojícího autobusu přeřazením do levého pruhu, návrat vpravo po předjetí.

## Autobusy neblokují křižovatku

Dva důvody, proč autobus zůstal stát napříč křižovatkou (obě v `sim.js` a `transit.js`):

- **Pravidlo „nevjíždět do křižovatky, kterou nelze uvolnit“ nepočítalo s délkou vozidla.** Auto, které by zastavilo s předkem těsně za výjezdem, čekalo před čárou jen pokud je důvodem pevná překážka (světlo, chodci, stojící těleso) a mělo na to rezervu 1 m; 12 m dlouhý autobus tak měl zadek uvnitř. Rezerva teď roste s délkou (`+ (len − 4,5) m`, vlastní zastávka autobusu si ponechává starou).
  Nově navíc **dlouhé vozidlo (nad 7 m)** čeká před čárou, když by za křižovatkou za stojícím (nebo pomalým) předjíždějícím nemělo místo pro celé tělo; po 25 s čekání jede dál (`c.boxHold`, `c.boxGo`), aby nevznikl deadlock.
- **Zastávky těsně za křižovatkou** (`transit.js`, `plan()`): zastávka se mapovala třeba 3 m za výjezd a autobus při výstupu a nástupu stál zadkem v křižovatce. Zastávka za uzlem s aspoň třemi ulicemi se posune aspoň 16 m od začátku ulice (zastávky před křižovatkou už se odsouvaly o 13 m dozadu).

Měřeno bezhlavým krokováním provozu s autobusy podle jízdního řádu (14 míst, hustota 2,5, zpomalení jako při sněžení, 3 000 kroků po 0,1 s): vzorků autobusu stojícího v jádru křižovatky (do 4,5 m od uzlu) **starý kód 16 z 794 stojících, nový 2 z 641**; souvislé stání přes 6 s se nevyskytlo ani u jednoho,
takže přesnou situaci (autobus napříč křižovatkou a za ním fronta) jsem **nereprodukoval**, jen její příčiny a jejich zmenšení. **Neřeší se:** autobus, který vjede do křižovatky, dokud je předjíždějící ještě v pohybu a pak před ním zastaví (to pravidlo už nezachytí, stojí-li uvnitř).

## Paměť na iPhonu (starší telefon, pád po načtení)

Kamarádovi na starším iPhonu stránka po dokončení načítání spadla (Safari kartu zabije, když přesáhne svůj limit paměti). Změřeno v Chromiu emulujícím iPhone (dotyk, 2×, UA iPhonu, každé volání WebGL sečteno; `usedJSHeapSize`, vzorkovací profil haldy, součet typed arrays):
**textury ~520 MB** (z toho fasády 284 MB při 1024 px), **vertexové buffery 140–180 MB**, **CPU kopie statické geometrie 308 MB** (stejná data jako v bufferech, v typed arrays), živá halda ~160 MB (z toho `treeGrid` 51 MB). Dohromady přes 1 GB, a špičku při načítání ještě zvedá nesebraný odpad.
Dvě změny (obě jen pro telefony):

- **Fasády pro iPhone a iPod 512 px** (`public/3d-lite-512`, `node app/3d/make-lite.mjs --width 512 --out 3d-lite-512`; pravidlo v `project.ts` je před obecným pro telefony): 74 MB GPU paměti místo 297 MB (měřeno: textury 524 → 306 MB). Android a ostatní telefony mají dál 1024 px.
- **CPU kopie statické geometrie se po nahrání na GPU zahodí** (`releaseCpuCopies` v `main.js`, jen `touchDevice()`): atributy obyčejných meshů s `StaticDrawUsage` od 16 KB (609 atributů); budovy zůstávají celé (klepnutí je vybírá a fotografie fasád se na ně umísťují paprskem až po načtení), instancované a dynamické se nesahá. Obálka (bounding sphere/box) se spočítá předem,
  jinak by ji three dopočítal z už zahozených pozic (chyba `Cannot read properties of null`, nalezena právě tak). Uvolní se, až se mesh poprvé vykreslí. Ztracený kontext WebGL se tu neobnoví.
- Ověřeno: kouřový test emulovaného telefonu (pohledy orbit, let, chůze, auto, klepnutí, menu hry, přiblížení) bez jediné chyby. **Neověřeno na skutečném iPhonu**: emulace Chromia nemá limit paměti iOS ani jeho kompresi, takže „spadne to nebo ne“ potvrdí až skutečný telefon. Starší než iOS 15 (Safari bez WebGL2) stránka nespustí vůbec.
- **Dál by šlo:** budovy a domy (68 MB) po zrušení paprsků, `treeGrid` (51 MB) jako jedno pole, menší výběr avatarů, nižší kvalita terénní textury (3062×2226, 17 MB).

## Auto prorazí plot

Plot (`details.js` `buildFences`: 26 080 panelů, z toho 22 018 drátěná síť, 1 687 laťkový, 1 116 nízké zábradlí, 1 259 zeď) býval jen k vidění, auto jím projelo. Teď jsou panely věci simulace (`js/fenceprops.js`, `Props` jako u lamp a zastávek): panel jsou tři kruhy (průměr 0,9 m, rozestup 0,95 m), které se rozbijí spolu.
Pomalý náraz auto zastaví (panel „drží“), tvrdší panel **povalí ve směru nárazu** (leží na zemi, auto přes něj jede), auto přitom ztratí část rychlosti, lítají úlomky a zazní náraz. Prahová rychlost nárazu podle typu: laťkový 3,2 m/s, zábradlí 2,6, síť (2,1 m) 5,0, kovová klec kolem hřiště (nad 3 m) 6,5. **Zeď** (cihlová, betonová) se neláme: řada pevných bodů jako kmen stromu (`shared.solid`).
Protože je panelů 26 080 (74 000 kruhů), vzniknou jejich objekty líně: jen v okolí (buňky 48 m) auta, které hráč řídí (pohled Jízda autem nebo hra v autě); auta provozu plot nerozbijí.
Měřeno bezhlavým krokováním simulace na 20 rovných volných místech pro každou kombinaci (auto 9–14 m před plotem, plyn držen): **laťkový** (2 a 9 m/s) a **zábradlí** (6 m/s): 100 % se rozbije a auto projede; **síť**: při 3 m/s 100 % drží (auto zastaví), při 7 a 11 m/s se 100 % rozbije (projede 80–90 %, ostatním dojde rozjezd); **klec**: při 4 m/s drží, při 12 m/s se rozbije; **zeď** při 10 m/s drží v 95 % jízd. (První sady testů dávaly nesmysly kvůli tomu, jak jsem v testu autu nastavoval polohu a výšku; vliv poznat podle toho, že auto za 1 krok „přeskočilo“ zeď nebo ujelo 2 m.)
**Neověřeno / chybí:** pohled na povalený plot (snímky z headless prohlížeče se nepřiblížily; kontroluje se jen matice panelu: ležící `upright` 0,05), pád dalších panelů vedle (každý se láme zvlášť), chodci plot nepoznají, rozbitý plot zůstane rozbitý do znovunačtení stránky, zvuk je jen náraz.

## Auto projede keřem

`treeGrid` v `sim.js` bral jako překážku (kmen, poloměr 0,32 m) každý strom nad 3,5 m, **i keř** (typ 2 v `nature.json`): z 7 773 keřů jich je 5 187 vyšších než 3,5 m (medián 3,7 m), takže auto v keři uvízlo jako ve stromě. Keře se z mřížky vynechají. Změřeno krokováním (auto 8 m/s, 8 m před překážkou, ze 4 směrů): **keře** auto propustí (17 z 19 jízd přes keř; 2 jízdy na jednom místě se zastavily dřív, než k němu dojely, příčina nezjišťována),
**stromy** ho zastaví (19 z 19 jízd, u kmene, rychlost 0). Jízda keřem nic nezpomalí ani nepoškodí (ani nemění zvuk).

## Úvodní menu: Mapa nebo Hra

Po načtení stránka místo dřívějšího přeletu ukáže **úvodní menu** (`#startMenu`, `showStartMenu()` v `main.js`) nad pomalu se otáčejícím pohledem na Masarykovo náměstí:

- **Mapa** (`chooseMap`): pohled `orbit` se středem na Masarykově náměstí, sever nahoře, 430 m, náklon 1,0 rad. Ovládání už bylo jako v mapách a zůstalo: tažením se posouvá po zemi (bod pod kurzorem zůstává pod ním), kolečko přibližuje ke kurzoru, pravé tlačítko nebo Ctrl otáčí a naklání, dva prsty přibližují a otáčejí, dvojklik přiblíží.
  Vidíte tam všechno, co ve městě běží (auta, chodci, autobusy, počasí).
- **Hra** (`chooseGame`): otevře startovní obrazovku hry (`gta.js`: **Pěšky / V autě / V letadle** a minimapa, kde začnete; výchozí pin `game.setStart(0, 0)` je Masarykovo náměstí). Konec hry (Esc → Konec) vrací do úvodního menu.
- **Nastavení** otevře stávající panel (počasí, provoz, čas, kvalita…) nad menu; tlačítko ☰ vlevo nahoře vrací z mapy i ze hry do menu. `?mode=map` nebo `?mode=game` v adrese menu přeskočí.
- Ostatní pohledy (let, chůze, auto, letadlo, vlak, ptáci) zůstaly, jen jsou v panelu pod rozbalovátkem „Další pohledy“ a na klávesách 1–6.
Ověřeno bezhlavým prohlížečem: start, Nastavení, Mapa (cíl 0/0, 430 m, sever nahoře), zpět, Hra (menu hry, pin 0/0), zpět; bez chyb. **Neověřeno** na dotykovém zařízení (tlačítka jsou velká, rozložení se pod 560 px zalomí do jednoho sloupce) a pravé tlačítko myši na Macu (Ctrl + tažení).

## Lidé oblečení podle počasí

Blízké postavy jsou avatary z Rocketboxu (`humans.js`) s oblečením napevno; ve sněhu chodili v tričku, v horku v bundě. Z obrázku každého z 38 avatarů jsem je roztřídil (`LIGHT`, `WARM` v `humans.js`): **lehké** (krátký rukáv, bez rukávů, kraťasy; 10: Male_Adult_01, 09, 11, 16, Female_Adult_03, 08, 12, 13, 17, Male_Child_02),
**teplé** (bunda, mikina, kabát; 12: Male_Adult_03, 04, 05, 07, 10, 12, 17, 18, 20, Female_Adult_04, 07, 09), zbytek (dlouhý rukáv, košile, svetr, sako, oblek) je dobrý za každého počasí.
`humans.setWeather(teplota, sníh)` (voláno z hlavní smyčky) určí třídu: **lehké oblečení** se vybírá jen od 16 °C (a bez sněhu), **teplé** jen pod 20 °C (s hysterezí ±1 °C); pod 6 °C nebo ve sněhu navíc mají teplé avatary 2,5× větší váhu (dospělých v bundě je 58 % místo 38 %). Posádky (hasiči, policie) a malé fondy se nemění; posádky (hasiči, policie) a malé fondy se nemění.
**Teplota je skutečná:** `realweather.js` si teď bere i `temperature_2m` z Open-Meteo a oblékání (avatary i proceduralní postavy, `temp` do `peds.update`) jede podle ní, bez hlášení podle modelu. Postava, která už není oblečená pro počasí, se **převlékne, až je od kamery dál než 55 m** (nebo kamera nad 150 m), aby se nepřevlékala před očima; blízká si oblečení nechá.
Změřeno na 1 600 postavách: sníh nebo 3 °C: 0 lehkých, 29 % teplých; 10 °C: 0 lehkých; 18 °C: všechny; 25 °C: 0 teplých. **Neověřeno:** jak vypadá přechod v živé scéně (pop na hranici 55 m), třídění je od oka (košile s dlouhým rukávem v horku jsou dovoleny), děti mají jen 3 avatary (v zimě 1 chlapec a 1 dívka).

## Lidé nosí tašky, batohy a krabice

Realistické postavy (`humans.js`) neměly nic v rukou. Teď někteří nosí **batoh** (dospělí muži 16 %, ženy 8 %, děti 30 % jako školní), **kabelku** (ženy 26 %), **nákupní tašku** (muži 9 %, ženy 10 %) a **krabici** (1,5 % mužů); co kdo nese je dané číslem postavy (`carryOf`), takže se to nemění.
Předměty jsou čtyři instancované meshe (`this.carry`) a jedou na kostech: v kostní textuře je pro každý snímek každého klipu matice 3×4 na kost, která převádí bod klidové pózy tam, kde ho má animace; předmět se kreslí jako **model × matice kosti × jeho místo v klidové póze**. Batoh sedí na `Spine2` (houpe se s trupem),
krabice na `Spine1` před břichem, kabelka na `Spine` u boku, nákupní taška visí z ruky (kost `L Hand` nebo `R Hand`, směr paže z kostry), takže se houpe s rukou. Matice dvou sousedních snímků se prolíná jako shader. Jen postavy do 220 m od kamery (i nízké detaily, dřív jen do 32 m, proto v mapě nikdo nic nenosil) při chůzi, stání, běhu a venčení psa, ne při sezení, na kole, v deštníku nebo při telefonování; vlastní postava hráče (`Male_Adult_06`) nic nenese. Měřeno z mapy v 110 m: podle pravidla má něco nést 37 ze 101 postav, kreslí se ty do dosahu kamery.
Ověřeno na snímcích (chůze zepředu, ze strany, zezadu): batohy na zádech, tašky v ruce, krabice před tělem. **Neověřeno / chybí:** u krabice se ruce nedrží a paže chodí kolem ní (animace pro nesení dvěma rukama v balíčku není), tašky jsou jednoduché kvádry v jedné barvě, daleké postavy nic nenosí, pád ragdollu věc nezahodí.
Při tom jsem opravil svou vlastní chybu: první verze vložila volání do `ragDraw`, kde by při ragdollu spadlo na neexistující proměnné; je v `draw`.

## 99 % obyvatel jsou běloši

Podle majitele projektu je v Karviné 99 % bělochů (číslo jsem proti sčítání lidu neověřoval). Avatary jiného vzhledu (z Rocketboxu: východoasijské, blízkovýchodní, černošské; seznam `RARE` v `humans.js`, 13 avatarů dospělých a dětí) měly váhu 0,1, tedy asi 5,5 % postav; nyní `RARE_W = 0,017`.
Změřeno na 24 000 vylosovaných postavách (muži, ženy, chlapci, dívky po 6 000): **0,8 % z nich je jiného vzhledu** (muži 1,02 %, ženy 0,55 %, chlapci 1,63 % (jediný z dvou chlapeckých avatarů), dívky 0). Seznam `RARE` je soud podle vzhledu avatarů; hasiči (`Fire_Male_02`) mají vlastní fond a tohle se jich netýká.

## České záchranné vozy

Podle fotek od majitele projektu (sanitka ZZS na VW T6, hasičská cisterna CAS, policejní Škoda Kodiaq) a Vyhlášky 296/2012 Sb. (příloha, část II) jsou vozy v `vehicles.js` přebarvené:

- **Sanitka (`ambulance`):** sírově žlutá karoserie, na bocích **dvouřadá zelenožlutá šachovnice** (díl 24 ve shaderu, políčka 0,28 × 0,245 m), **červený nápis ZDRAVOTNICKÁ ZÁCHRANNÁ SLUŽBA** po obou stranách nákladového prostoru (čtení zepředu dozadu na pravém boku a naopak na levém), **modrá Star of Life** za kabinou, **červené AMBULANCE** na zadních dveřích a na pásu nad čelním sklem, na zadních dveřích dole **červenožluté šrafování 45°**, modrá a červená světelná rampa na střeše. (Vyhláška říká zelený nápis, fotka má červený; jsou tam podle fotky.)
- **Hasičské auto (`firetruck`):** jasně červené (#c2201a), **bílý vodorovný pruh** po bocích kabiny i nástavby (díl 22), šedé rolety, modrá lišta, **HASIČI bílým písmem** pod horním okrajem čelního skla. Barvy a bílý pruh odpovídají popisu HZS (`zásahový automobil je jasně červený, bílý vodorovný pruh`, z výsledku vyhledávání; stránku `hzscr.gov.cz` jsem nepřečetl, vrátila 503).
- **Jak se to dělá:** barva a nápisy se kreslí ve fragment shaderu podle **značky** na dílu (`S.tag` 0,1 sanitka, 0,2 hasiči; `S.glassTag` 1,2 sklo hasičského auta), která se při stavbě geometrie dá všem plochám s dílem 0 (resp. 1), takže se nic jiného nezmění. Texty a hvězda jsou v druhé textuře `uDecTex` (1024×512, čtyři řádky).
- **Policejní auto zůstalo** (bylo už dobré podle majitele). Hasičské auto je zatím staré (parametrické); u sanitky viz níž.
- **Tělo sanitky je z Blenderu** (`web/app/3d/blender/ambulance.py`, `js/ambulance-body.js`). Dřívější sanitka byla plynulý „loft“ dodávky (kapota, šikmé čelní sklo až ke střeše, nápis AMBULANCE na kapotě); podle fotky má VW T6 s hranatou skříní **svislý pás nad čelním sklem** s nápisem, na něm světelnou rampu, černý nárazník s mřížkou, boční okno ve skříni a zadní světla. To se parametrickým lofem dělalo špatně, proto se tělo postavilo v Blenderu: profil kabiny a skříně vytažený do šířky a zaoblený, kapsy pro oblouky kol vyříznuté booleanem, čelní a boční sklo, světlomety, zrcátka, linie dveří, rampa, zadní světla a nárazník jsou samostatné díly s čísly dílů shaderu. Skript se spouští `Blender --background --python web/app/3d/blender/ambulance.py -- <složka>`, zapíše `ambulance-body.js` (int16/int8/uint8/uint16 v base64, 77 KB) a náhledy; ten se zkopíruje do `~/Downloads/Karvina-3D/js/` (stejný postup jako u ostatních změn). V Blenderu se modeluje v souřadnicích stránky (x doleva od vozidla, y nahoru, z dopředu, počátek uprostřed rozvoru); `buildCar` v `vehicles.js` přidá jeho vrcholy do stejného pole jako dřív loft (`S.meshBody`), kola kreslí dál `wheel()` (otáčejí se), vzdálenější verze (lod 1) zůstává stará procedurální. Šachovnice a nápisy dál kreslí shader podle polohy; část 24 (šachovnice) dostaly boční plochy v pásu y 0,51–1,00, takže ji oblouky kol správně přerušují.
  - **Změřeno:** blízká verze má 5 094 vrcholů a 5 418 trojúhelníků (dřív 9 080 a 5 836, v obou jsou kola), vzdálená beze změny (1 264 / 692). Chyba po cestě: čelní a boční sklo bylo zpočátku neviditelné, protože nově vytvořená plocha v Blenderu nemá normálu, dokud se nespočítá; orientace plošek se teď kontroluje proti normálám.
  - **Vzdálená verze (lod 1)** zůstala stará procedurální (šikmé sklo až ke střeše, bez pásu nad sklem). Nevadí: `actors.js` kreslí vzdálenou verzi jen u dovezených aut (`data/cars.*`) a u zaparkovaných, sanitka nemá `noPark` ani `imported`, takže jezdí vždy blízkou (Blenderovou) verzí.
  - **Světelná rampa:** modrá polovina bliká střídavě podle dílu 7 jako dřív, červená polovina (díl 16 nad 2,4 m) teď bliká v protifázi (nový řádek v `emissive` shaderu).
  - **Ověřeno:** točna v galerii modelů (šest pohledů), živá scéna ve dne z 8, 30 a 45 m (hasičské auto vedle sanitky, záchranáři vystoupili, bez viditelného blikání skel) a v noci z 7 m (světlomety svítí, modrá rampa viditelná), konzole bez chyb. **Neověřeno:** na skutečném telefonu, po nehodě (deformace, shader ji počítá podle polohy a mělo by fungovat), se sněhem na střeše, červená půlka rampy za tmy (změna přišla až po posledním nočním snímku, který ji ukazuje jen nepatrně) a zadní dveře zblízka v živé scéně. Podle fotky je sanitka blíž než dřív, ale není to model konkrétního typu: proporce kabiny a skříně jsem odhadl z jedné fotky zepředu, zadní část a spodek ne podle předlohy. **Pořád jinak než na fotce:** tělo je jeden vytažený profil stejné šířky, skutečná skříň přečnívá nad užší kabinou; čelo je plochá černá maska, kde fotka má žlutou kapotu se šípy a hvězdou; šachovnice je nízký pás, ne čtverce uprostřed skříně.
  - **Oprava dřívějšího tvrzení:** že byly vozy „z kvádrů“, nebylo správně; byly to hladké lofty a fotka se od nich lišila tvarem čela, ne hranatostí.

## Mapa: parkoviště, stromy na silnici a přistání na střeše (2026-12-17)

- **Parkoviště mají pevný povrch** (`js/parkpads.js`): z 12 981 parkovacích míst (model i městský registr) stálo 5 448 na půdě, kterou data o využití území nepovažují za pevnou (kódy 5, 6, 21, 22, 24 jsou zpevněné plochy a parkoviště; ostatní, hlavně „obytná“ 0, jsou trávník), nebo mimo jakoukoli plochu. Pod každé takové místo se položí **asfaltový obdélník 5,1 × 2,8 m**, plochá vrstva země jako čáry stání (300m čtverce do 380 m, `farParts`), a je i v masce trávy (`buildGrass`), aby jím neprorůstala. Barva #4a4a4c s jemným šumem, ve sněhu bílá. **Ověřeno:** čísla (kolik míst a kde) a snímky s pady přebarvenými na růžovo: ležely přesně na místech stání na trávě nebo dlažbě. **Neověřeno:** že každé parkoviště, které vidíte na trávě, spadá do těchto 5 448 (pár míst mohlo vzniknout jinak); u části parkovišť se starý a nový snímek na pohled nelišily, protože tam už pod místy něco tmavého bylo.
- **Stromy ne na silnici** (`js/roadtrees.js`, před stavbou stromů): ze 390 558 stromů jich 1 067 stálo uvnitř vozovky modelu silnice (zaměření o metr dva vedle, model o něco širší než skutečná silnice). **1 064 se přesunulo** těsně za okraj vozovky (o 1,3 m dál, na stranu, kde stál), **3 se odstranila** (i to místo je na vozovce). Mosty se nepočítají. Přesun je jednorázový na seznamu stromů, vidí ho i kolize (`treeGrid`) i zvěř. **Ověřeno:** čísla, jeden snímek místa se stromy u silnice bez stromu na vozovce. Přesunutý strom může stát na chodníku nebo u plotu.
- **Přistání s padákem na budovu** (`controls.js`, `gta.js`, `main.js`, `actors.js`): dříve se hráč po dopadu na střechu přenesl na zem vedle domu. Teď na střeše **zůstane**: `walk.roof` je výška, ve které stojí; chodí po střeše (dokud je povrch zhruba ve stejné výšce, schod do 0,35 m), vyšší zeď nebo střecha ho zastaví, nižší povrch nebo zem je krok do prázdna a **padá** (gravitace, bez zranění). Povrch střechy dává `roofAt` měřených střech (ne hřeben, `controls.supportAt`), jinak výška budovy. Kamera i postava jsou ve výšce střechy (`actors.js`), třetí osoba míří kolem střechy podle `supportAt` (první verze brala hřeben a kamera se schovala dovnitř střechy; opraveno, ověřeno snímkem postavy na střeše). **Ověřeno** bezhlavým testem: seskok nad budovou skončil na střeše (stav `walk`, výška 4–5 m, kamera 7 m), pád z hrany do země trval plynule. **Neověřeno:** na dlouhých šikmých střechách (postava může sklouznout), střelba ze střechy, na telefonu, a zranění z pádu se nepočítá.

## Policie, hasiči a záchranáři vypadají česky, sanitka jezdí k nehodám a požárům

Podle fotek od majitele projektu (policisté Policie ČR a městská policie, hasiči HZS v tmavém obleku s žlutozelenými reflexními pruhy a přilbou, záchranář v červeném). **Použité jsou realistické modely z Rocketboxu**, ne procedurální figury (ty jsem na chvíli nasadil a na výzvu majitele vrátil):

- **Policisté:** jediný policejní avatar `Police_Male_01` (modrá košile a kalhoty, služební opasek, čepice). Shader z něj dělá **tři druhy českých policistů**, podle fotek majitele: modrá látka se pozná podle převahy modré a sytosti (kůže je červenooranžová, takže zůstává) a podle výšky na těle v klidové póze (`vHP`, pas 1,0 m, ramena 1,45 m, čepice od 1,69 m) se rozlišuje, co je bunda nebo vesta a co kalhoty:
  - **styl 2, dopravní policie (45 %):** **limetková reflexní bunda** s dvěma stříbrnými pásy kolem trupu a pásy na rukávech, tmavé kalhoty a tmavá čepice (fotka policejního auta Kodiaq s dvěma policisty v reflexních bundách; **bílou čepici z té fotky jsem na přání majitele odstranil**);
  - **styl 1, hlídka (35 %):** téměř černá tmavě modrá uniforma s **černou nosnou vestou** (nášivky na hrudi jako jemné světlejší obdélníky; fotka zásahové jednotky na mostě);
  - **styl 4, městská policie (20 %):** tmavě modrá košile a kalhoty a **limetková vesta se stříbrnými vodorovnými i svislými pásy** (fotka dvou strážníků).
  Přiřazení je pro každého policistu pevné (`hash(p.i)` v `avatarOf`). **Nápis POLICIE na zádech** mají oba styly státní policie (bílý na černé vestě, tmavý na limetkové bundě; písmo se kreslí do plátna `policeTex()` a shader ho klade na záda mezi lopatky podle polohy v klidové póze), městská policie ho nemá. **Co ne:** žádná čísla ani nášivky, žádná šachovnice na čepici městské policie, jeden obličej a postava pro všechny (jen jeden policejní avatar, žena a muž jsou stejná postava), černá vesta nemá kapsy ze skutečné předlohy. Prohlédnuto zepředu a zezadu u všech tří stylů; ve hře za pohybu a na telefonu ne.
- **Každý policista a záchranář má svůj obličej:** policisté a záchranáři už nejsou jedna postava. Jsou to **obyčejné postavy města** (19 mužů a 16 žen z Rocketboxu, bez `Male_Adult_18`, kterému visí kapuce přes límec; muži ještě s původním policejním avatarem `Police_Male_01`, který má opasek a pouzdro), jimž shader **přemaluje oblečení na uniformu**: styl `+10` v `iAnim.w` (11 hlídka, 12 dopravní policie, 14 městská policie, 13 záchranář). Uniformou je celá **dlaždice těla** v atlasu (`uAtlasX` sloupců; hlava a vlasy mají vlastní dlaždice) od kotníků po spodek krku, mimo ruce (podle polohy v klidové póze, vše přepočtené na výšku postavy `uHH`); vlasy navrchu hlavy se přemalují na tmavou čepici (dlaždice vlasů nad 1,69 m, kůže čela zůstane), boty jsou černé, kolem pasu je opasek; záchranář je červený s limetkovými rameny a pruhy na kalhotách. Ženy mají často tmavou sukni, což u městské policie sedí. Každý policista si **osobu i uniformu drží** (`hash(p.i)` v `avatarOf`; posádky se kvůli počasí nepřevlékají) a nevybírají se, dokud nejsou načtené všechny avatary (do té doby procedurální postava, jako u všech). Nosí se bez tašek a batohů. Střídá se i **tvar hlavy, odstín kůže a barva vlasů** podle zlomku `iAnim.w` (šířka ±8 %, výška ±5 %, hloubka ±5 %; kůže ±13 %; vlasy černé, tmavě hnědé, hnědé, světle hnědé, blond, zrzavé, šedé; vlasy se přemalovávají podle dlaždice vlasů, ne podle barvy). Prohlédnuto: všech 20 mužů a 16 žen v uniformě zepředu (zvětšené hlavy mužů), šest policistů z původního avataru, živá scéna s policisty z `crew.take` (hlídka s POLICIE na zádech, dopravní policie, žena v sukni). **Neověřeno:** na telefonu (některé avatary tam nejsou, pak se vybírá z načtených), záda všech 36 postav, ragdoll v uniformě, a že hlavy s extrémním tvarem nebo dlouhé vlasy (cop-čepice přes hřbet účesu) vypadají dobře u všech; městská policie u sukně nemá nic navíc. **Co chybí:** civilní model nemá pouzdro, pistoli ani krátkou vysílačku (jen opasek), čepice je přemalovaný účes, ne samostatná čepice s kšiltem; kapucí se vyhýbám jen jednou (`CREW_NOT`).
- **Hasiči:** jen `Fire_Male_07`, tmavý oblek se žlutými reflexními pruhy na trupu, pažích a lýtkách a žlutá přilba s maskou (to je vzhled českých sborů na fotce). Žlutý americký oblek `Fire_Male_02` se pro posádky nepoužívá (na telefonech se načítá jen on, tam hasiči zůstávají procedurální postavy).
- **Záchranáři** (nový typ posádky `medic`, `medic2`): tentýž avatar policisty přebarvený na **červenou** (styl 3). **Omezení:** pro záchranáře není vlastní model (chybí zdroje a nástroje k pečení avatarů), takže jsou všichni stejná postava a mají červenou čepici; reflexní žlutozelené panely z fotky nemají.
- **Sanitka k nehodě nebo požáru** (`crew.js`: `accident`, `ambStep`, `dispatchAmb`, `stepMedic`): k **každému požáru** (auto, letadlo, budova; sanitka vyjede 14–28 s po vzniku) a k **těžké nehodě auta** (poškození aspoň 1,5 ze 4 stran, `gta.js` `burn`) přijede s sirénou sanitka (`ambulance`), zastaví u silnice, **vystoupí dva záchranáři**, dojdou k místu (6–8 m od požáru, 2,8 m od vraku), stojí 20–45 s a vrátí se, nastoupí a sanitka odjede (6 s po návratu).
  Pojistky: nejdéle 5 min cesty a 2,5 min u místa. Změřeno bezhlavým krokováním: požár (sanitka zastavila 11 m od ohně, záchranáři se vrátili, odjezd v čase 83 s) a samostatná nehoda (odjezd v čase 102 s); dřívější běh, kdy sanitka stála 109 m od ohně a po návratu záchranářů neodjela, měl nejspíš příčinu ve sdíleném stavu sanitky a hasičského vozu (oba si přepisovaly stejné pomocné proměnné); sanitka má teď vlastní stav (`inc.A`). Po opravě čtyři běhy na různých ulicích (sanitka zastavila 19–23 m od ohně, odjezd v časech 87–170 s) a jeden opakovaný (34 m, odjezd 115 s); **v jednom z pěti běhů sanitka k ohni za 5 minut nedojela** a pojistka ji uvolnila (příčinu jsem u toho běhu nezjišťoval, při opakování na stejné ulici dojela). Zbývá to ověřit v živé hře, ne jen v bezhlavém krokování.
- **Neověřeno / chybí:** vzhled v živé scéně (jen fotky avatarů vedle sebe), nehody provozu bez zásahu hráče (AI auta se samy nebourají, sanitku tedy v mapě uvidíte hlavně u požárů budov a při havárii hráče), záchranáři nic neošetřují (jen stojí otočení k místu), policejní auto nebylo měněno.
