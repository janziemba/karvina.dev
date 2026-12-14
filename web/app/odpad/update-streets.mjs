// Stáhne seznam karvinských ulic i s městskou částí z RÚIAN (ČÚZK) a uloží ho do _data/ulice-ruian.json.
//
//   node app/odpad/update-streets.mjs        (spouští se z web/; potřebuje internet, žádné balíčky)
//
// Proč: harmonogramy TS Karviná jmenují jen ulice rodinných domů, ale většina Karviňáků bydlí na sídlištích, jejichž
// ulice v žádném seznamu nejsou. Pro ně stačí znát městskou část (kontejnery se vyvážejí po částech), a tu dává RÚIAN:
// každý adresní bod má ulici a část obce. Výsledek je v repozitáři, stránka za běhu nic nestahuje. Data jsou otevřená
// (ČÚZK, CC BY 4.0), zdroj se uvádí na stránce.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SERVICE = 'https://ags.cuzk.cz/arcgis/rest/services/RUIAN/Vyhledavaci_sluzba_nad_daty_RUIAN/MapServer';
const OUT = fileURLToPath(new URL('./_data/ulice-ruian.json', import.meta.url));

// RÚIAN píše část obce do adresy ("Mickiewiczova 394/58, Hranice, 73301 Karviná"); klíč = jak ji píše RÚIAN.
const PART_IDS = {
  'Fryštát': 'frystat',
  'Doly': 'doly',
  'Lázně Darkov': 'darkov',
  'Nové Město': 'nove-mesto',
  'Mizerov': 'mizerov',
  'Hranice': 'hranice',
  'Ráj': 'raj',
  'Staré Město': 'stare-mesto',
  'Louky': 'louky',
};

async function query(layer, params) {
  const url = `${SERVICE}/${layer}/query?${new URLSearchParams({ returnGeometry: 'false', f: 'json', ...params })}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${layer}: HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`${layer}: ${JSON.stringify(json.error)}`);
  return json;
}

// 1) všechny adresní body obce Karviná (adresa končí "… Karviná"), po 2000
const addresses = [];
for (let offset = 0; ; offset += 2000) {
  const json = await query(1, {
    where: "adresa LIKE '%Karviná'",
    outFields: 'adresa,ulice',
    orderByFields: 'objectid',
    resultOffset: String(offset),
    resultRecordCount: '2000',
  });
  addresses.push(...json.features.map((f) => f.attributes));
  if (!json.exceededTransferLimit) break;
}

// 2) úřední názvy ulic podle kódu (adresa je skládá s číslem a "č.ev.", kód je spolehlivější)
const codes = [...new Set(addresses.map((a) => a.ulice).filter(Boolean))];
const names = new Map();
for (let i = 0; i < codes.length; i += 100) {
  const json = await query(4, { where: `kod IN (${codes.slice(i, i + 100).join(',')})`, outFields: 'kod,nazev' });
  for (const f of json.features) names.set(f.attributes.kod, f.attributes.nazev);
}

// 3) ulice × část obce, s počtem adresních bodů (řadí nabídku: delší úsek je pravděpodobnější)
const counts = new Map();
let withoutStreet = 0;
for (const a of addresses) {
  const segments = a.adresa.split(',').map((s) => s.trim());
  const partName = segments.at(-2);
  const part = PART_IDS[partName];
  if (!a.ulice) {
    withoutStreet += 1;
    continue;
  }
  if (!part) throw new Error(`Neznámá část obce "${partName}" v adrese "${a.adresa}"`);
  const name = names.get(a.ulice);
  if (!name) throw new Error(`Ulice s kódem ${a.ulice} nemá název`);
  const key = `${name}\t${part}`;
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

const streets = [...counts]
  .map(([key, n]) => ({ name: key.split('\t')[0], part: key.split('\t')[1], addresses: n }))
  .sort((a, b) => a.name.localeCompare(b.name, 'cs') || a.part.localeCompare(b.part));

writeFileSync(
  OUT,
  JSON.stringify(
    {
      source: 'RÚIAN, ČÚZK (CC BY 4.0), vyhledávací služba nad daty RÚIAN',
      downloaded: new Date().toISOString().slice(0, 10),
      addressPoints: addresses.length,
      addressPointsWithoutStreet: withoutStreet,
      streets,
    },
    null,
    1,
  ) + '\n',
);
console.log(`${streets.length} ulic × částí z ${addresses.length} adresních bodů (${withoutStreet} bez ulice) → ${OUT}`);
