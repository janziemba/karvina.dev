# Svoz odpadu (`/odpad`)

Návštěvník zadá ulici v Karviné (políčko s našeptávačem), stránka mu ukáže, kdy se u něj v roce 2027 sváží jaký odpad, a tlačítko
**Přidat do kalendáře** mu dá soubor `.ics` s událostmi („každé úterý popelnice“, „bioodpad: 12. 1., 9. 2., …, pak každé úterý“).
Veřejné, bez hesla, žádná databáze: všechno jsou data v repozitáři.

```
app/odpad/
  page.tsx, layout.tsx          stránka a patička
  _components/                  StreetCombobox (políčko s návrhy), OdpadFinder (výběr, seznam druhů odpadu, tlačítko)
  kalendar.ics/route.ts         GET /odpad/kalendar.ics?ulice=<id>&sluzby=bio,sklo-rd&pripomenout=1 → soubor pro kalendář
  _data/harmonogram.ts          RUČNÍ PŘEPIS tří dokumentů TS Karviná (termíny, ulice po trasách, stanoviště)
  _data/ulice-ruian.json        ulice × městská část z RÚIAN (vyrábí update-streets.mjs)
  _lib/                         dates, ulice (spojení dokumentů s registrem), hledani, sluzby (co platí pro ulici), ics
  _lib/odpad.test.ts            testy přepisu a kalendáře
  update-streets.mjs            stáhne seznam ulic z RÚIAN
  project.ts                    karta na rozcestníku
```

## Odkud jsou data

Tři dokumenty z tsk.cz (prosinec 2026): `Terminy_pro_svoz_BRKO_2027.doc` (bioodpad), `LETAK_PRO_MMK_2027.docx` (leták: kontejnery,
pytle, sklo, kusový a nebezpečný odpad) a `RD_120_l_Terminy_v_roce_2027.docx` (120 l popelnice od rodinných domů). Adresy jsou v
`_data/harmonogram.ts` (`SOURCES`). Přepis je **ruční**: Word tabulky se strojově rozpadají, hlavně ten starý `.doc`, jehož tabulky jsem
si ověřil na obrázku z Quick Look. `_lib/odpad.test.ts` hlídá, že každé datum padne na den v týdnu, který dokument uvádí, že čtrnáctidenní
plastové pytle jsou přesně řada po 14 dnech a že každá ulice z dokumentů se spojí s ulicí z registru.

**Až TS vydá nový harmonogram:** upravit `_data/harmonogram.ts` (termíny, seznamy ulic), `YEAR`, text „2027“ v `page.tsx`, `layout.tsx`, `ics.ts` (PRODID, `PUBLISHED`),
spustit testy. Seznam ulic: `node app/odpad/update-streets.mjs` (z `web/`).

## Jak se z ulice stane kalendář

- **Registr dává ulici a část města, dokumenty dávají termíny.** Většina Karviňáků bydlí na sídlištích, jejichž ulice v harmonogramech
  pro rodinné domy nejsou; pro ně platí kontejnery podle městské části z letáku. Proto je v nabídce každá ulice z RÚIAN (244 ulic × částí) a k nim celé části města.
- **Stejná ulice ve více částech** (Mickiewiczova, Žižkova, Rudé armády, Bohumínská, Svatopluka Čecha, Olšiny, Poutní…) je v nabídce
  zvlášť pro každou část; dokumenty tam dávají jiné dny. Úseky v poznámkách („jen úsek za Motelem“) se zobrazí, ale podle čísla domu se nerozlišuje.
- **Každý dokument se spojuje zvlášť**: Sv. Čecha je v RD úterý, v bio čtvrtek; Slovenská v RD středa, v bio čtvrtek; Jedlová úterý a středa.
  Ulice, která je jen v jednom dokumentu (Pokrok jen bio, K Lípě jen popelnice), dostane jen to, co o ní dokument říká.
- **Názvy se liší** mezi dokumenty a registrem (Sv./Svatopluka Čecha, ČSA/Čsl. armády, J.Š. Baara…): převod je v `ALIASES`, test hlídá, aby nic nezůstalo
  nespárované (jen `Na Punčovci`, kterou registr nezná, a pět malých ulic, které se do nabídky přidaly z dokumentů).
- **Události:** celodenní, „volný čas“ (neblokují), stálé UID (`<ulice>-<služba>-<první den>@karvina.dev`), takže opakované stažení by mělo události přepsat, ne zdvojit (u Apple Kalendáře a Google Kalendáře se to nezkoušelo).
  Pravidelná řada (každé úterý, každé druhé pondělí…) je jedna událost s `RRULE`, seznam dat jsou jednotlivé události (import `RDATE` bývá nespolehlivý).
  Volitelná upomínka je `VALARM` -6 h před půlnocí dne svozu, tedy 18:00 den předem. Řádky se skládají po 75 bajtech, ne znacích (čeština).

## Co dokumenty neříkají (a stránka to říká také)

- **„Liché / sudé čtvrtky“ u zelených zvonů** na sklo: leták nepíše, jestli jde o liché týdny, nebo o 1., 3. … čtvrtek v měsíci. Zvony proto jsou jen
  text, ne události.
- **Doly** nejsou v letáku u skla, plastů a papíru; **Louky** a **Doly** nejsou u papírových kontejnerů; Doly nemají stanoviště nebezpečného odpadu.
  Stránka to u nich napíše místo prázdného kalendáře. Stanoviště `Zátiší` v Loukách je v letáku „zrušeno“, události ho nezahrnují.
- **Čtvrteční černé pytle** (poznámka na konci RD dokumentu) se u části ulic kryjí s popelnicí (Samoty), u jiných ne (Fryštátská má popelnici v úterý).
  Dokument nevysvětluje, co platí pro dům s popelnicí, proto je to zvláštní, předvolně nezaškrtnutá položka.
- **Svátky:** dokument o bioodpadu říká, že se jede normálně, vyjma Velikonočního pondělí (29. 3. → neděle 28. 3.); ostatní dokumenty o svátcích mlčí.
- Jedlé oleje (jen „co druhý měsíc, nebo podle zaplnění“) a sběrný dvůr (otevírací doba) nejsou události.
- Vlastnictví dokumentů: zdroj se uvádí na stránce; stránka není oficiální.

## Co je ověřené a co ne

Testy (`yarn test` v kořeni repozitáře, spouští i `web/app/odpad/_lib/odpad.test.ts`) a prohlížeč na desktopu. **Neověřeno:** že telefon nabídne „Přidat vše“ ze souboru
`text/calendar` ve všech prohlížečích; Google Kalendář zpravidla ignoruje upomínky ze souboru (nastaví si vlastní výchozí).
