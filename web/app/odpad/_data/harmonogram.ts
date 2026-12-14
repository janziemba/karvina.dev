import { dayMonth } from '../_lib/dates';
import type { IsoDate, PartId, Weekday } from '../_lib/types';

/**
 * Harmonogramy svozu odpadu na rok 2027, přepsané ze tří dokumentů TS Karviná (Technické služby Karviná), vydaných v
 * prosinci 2026. Je to ruční přepis, ne automatický převod: dokumenty jsou Word (jeden ve starém binárním .doc), jejich
 * tabulky se strojově rozpadají. Proto je přepis zkontrolovaný testy (`harmonogram.test.ts`): každé datum musí padnout na
 * den v týdnu, který dokument uvádí, dvoutýdenní řady musí sedět na čtrnáct dní a každá ulice musí jít spojit s ulicí
 * z registru. Změní-li TS dokumenty, mění se tenhle soubor.
 */

export const YEAR = 2027;

export const SOURCES = {
  brko: {
    title: 'Termíny svozu bioodpadu 2027',
    url: 'https://www.tsk.cz/wp-content/uploads/2026/12/Terminy_pro_svoz_BRKO_2027.doc',
  },
  letak: {
    title: 'Leták: Plán separace odpadu 2027',
    url: 'https://www.tsk.cz/wp-content/uploads/2026/12/LETAK_PRO_MMK_2027.docx',
  },
  rd120: {
    title: 'Termíny vývozu odpadu ze 120 l nádob od rodinných domů v roce 2027',
    url: 'https://www.tsk.cz/wp-content/uploads/2026/12/RD_120_l_Terminy_v_roce_2027.docx',
  },
} as const;

/** Název, jak ho píše RÚIAN, a jak ho píší dokumenty TS (jiný jen u Lázní Darkov). */
export const PARTS: Record<PartId, string> = {
  frystat: 'Fryštát',
  doly: 'Doly',
  darkov: 'Lázně Darkov',
  'nove-mesto': 'Nové Město',
  mizerov: 'Mizerov',
  hranice: 'Hranice',
  raj: 'Ráj',
  'stare-mesto': 'Staré Město',
  louky: 'Louky',
};

/** Seznam dat z dokumentu: "12.1., 16.2." → ISO dny roku 2027. */
export function dates(list: string): IsoDate[] {
  return list
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => dayMonth(s, YEAR));
}

// ---------------------------------------------------------------------------------------------------------------------
// Ulice v harmonogramech (RD 120 l a bioodpad). Jméno, jak je v dokumentu; `ALIASES` ho převede na název z RÚIAN.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Ulice, případně s omezením na část nebo s poznámkou (celá věta, ukáže se u služby). S `segment` je to úsek ulice, který
 * má jiný den než zbytek: v nabídce je zvlášť, se jménem úseku.
 */
export type StreetToken = string | { name: string; parts?: PartId[]; note?: string; segment?: string };

/**
 * Jedna řádka tabulky: část Karviné a její ulice (`'celé'` = celá část). `parts` jsou části, ve kterých se ulice hledají v
 * registru; většinou jen ta jedna, u bioodpadu "Mizerov (část Hranice)" dvě.
 */
export type StreetGroup = { parts: PartId[]; streets: StreetToken[] | 'celé' };

const s = (name: string, extra: { parts?: PartId[]; note?: string; segment?: string } = {}): StreetToken => ({ name, ...extra });

/** Jak dokumenty píší ulici → jak ji píše registr (na něj se ulice párují). */
export const ALIASES: Record<string, string> = {
  'Sv. Čecha': 'Svatopluka Čecha',
  'ČSA': 'Čsl. armády',
  'park B. Němcové': 'park Boženy Němcové',
  'park B. Smetany': 'park Bedřicha Smetany',
  'Nám. O. Foltýna': 'nám. Ondry Foltýna',
  'J.Š. Baara': 'Jindřicha Šimona Baara',
  'J. Š. Baara': 'Jindřicha Šimona Baara',
  'Jánského': 'Janského',
  // registr: "Brožíkova II" je ulice v Lázních Darkov (v Novém Městě je jiná, "Brožíkova")
  'Brožíkova': 'Brožíkova II',
};

// --- 120 l nádoby od rodinných domů (RD_120_l_Terminy_v_roce_2027.docx): směsný komunální odpad, celý rok jednou týdně ---

export type RdRoute = { weekday: Weekday; groups: StreetGroup[] };

export const RD_ROUTES: RdRoute[] = [
  {
    weekday: 1, // úterý
    groups: [
      {
        parts: ['frystat'],
        streets: [
          'U Tratě', 'Nádražní', 'Ostravská', 'Hornická stezka', 'Alšova', 'Máchova', 'Husova', 'Slámova', 'Mlýnská',
          'Na Bělidle', 'Karola Śliwky', 'Fryštátská', 'Dr. Olszaka', 'Vydmuchov', 'Sadová', 'Akátová', 'Bělidlo',
          'park B. Němcové', 'park B. Smetany', s('Bohumínská', { note: 'Platí jen pro úsek vedle firmy NOTIA.' }), 'Zahradní',
          'Sv. Čecha', 'Polní', 'U Parku',
        ],
      },
      { parts: ['doly'], streets: 'celé' },
      { parts: ['darkov'], streets: ['Lázeňská', 'Lázeňský park', 'Brožíkova', 'U Potoka', 'Lipiny'] },
      {
        parts: ['nove-mesto'],
        streets: [
          'Sametová', 'Luční', 'Cihelní', 'Sv. Čecha', 'Sokolovská', 'Jánského', 'Palackého',
          s('Rudé armády', { note: 'Platí jen pro úsek za Motelem.' }), 'Komenského',
        ],
      },
      {
        parts: ['mizerov'],
        streets: [
          'Tyršova', 'Zahradnická', 'Příční', 'Potoční', 'Studentská', 'tř. Těreškovové',
          s('Žižkova', { note: 'Platí pro úsek u Kosmosu.' }), 'Olšová', 'Kirovova', 'U Studny', 'Centrum',
        ],
      },
    ],
  },
  {
    weekday: 1, // úterý
    groups: [
      {
        parts: ['mizerov'],
        streets: [
          'Mickiewiczova', s('Žižkova', { note: 'Platí pro úsek od kruhového objezdu nahoru.' }), 'Mizerovská', 'Lesní', 'Chodská',
          'J.Š. Baara', 'Družstevní', 'Průkopnická', 'Jasmínová', 'Jiráskova', 'U Vrtu', 'Nad Dubinou', 'K Lípě',
          'Na Pěšině',
        ],
      },
      {
        parts: ['hranice'],
        streets: [
          'Mickiewiczova', 'Žižkova', 'Včelařská', 'Jarní', 'Severní', 'Zimní', 'Krátká', 'Dlouhá', 'Hraničářská',
          'Zalomená', 'Spojka', 'U Vodárny', 'Petrovická', 'Rudé armády', 'Jedlová', 'Modřínová', 'Borová',
          'Nad Cihelnou', 'U Kříže',
        ],
      },
      { parts: ['raj'], streets: ['Mickiewiczova', 'Květná', 'Úzká'] },
      { parts: ['nove-mesto'], streets: ['Za Panelárnou'] },
    ],
  },
  {
    weekday: 2, // středa
    groups: [
      { parts: ['mizerov'], streets: ['Kpt. Jaroše'] },
      { parts: ['hranice'], streets: ['Slovenská', 'ČSA'] },
    ],
  },
  {
    weekday: 3, // čtvrtek
    groups: [
      {
        parts: ['raj'],
        streets: [
          'U Hřiště', 'Rošického', 'Bažantnice', 'Na Stráni', 'Na Parcelách', 'Ořechová', 'Zelená', 'V Zákoutí',
          'Kubiszova', 'Rajecká', 'Šeříková', 'Slepá', 'Slunečnicová', 'Pionýrů', 'Na Výsluní', 'Jabloňová', 'Višňová',
          'Nová', 'Mezi Zahradami', 'U Státní hranice', 'Boční', 'Okrajová', 'Vrbová', 'U Farmy', 'Borovského', 'Tichá',
          'Klidná', 'V Polích', 'Polská', 'Samoty', 'Svážná', 'Za Splavem', 'U Mateřské školy', 'Ciolkovského', 'Jasná',
        ],
      },
    ],
  },
  {
    weekday: 3, // čtvrtek
    groups: [
      { parts: ['raj'], streets: ['Podlesí', 'Lomená'] },
      {
        parts: ['stare-mesto'],
        streets: [
          'Bohumínská', 'Staroměstská', 'Hlíny', 'Olšiny', 'Dětmarovická', 'Myslivecká', 'Nám. O. Foltýna', 'U Řeky',
          'Požárnická', 'Lešetínská', 'Za Vsí', 'Prostřední',
        ],
      },
      { parts: ['louky'], streets: 'celé' },
    ],
  },
];

/**
 * Ulice, kde se ve čtvrtek sváží směsný odpad v černých pytlích nebo ručním výsypem 120 l nádob (poznámka na konci
 * dokumentu RD 120 l). U většiny z nich je čtvrtek i den svozu popelnice, ale ne u všech (Fryštátská, Zámecká,
 * Pivovarská… mají popelnici v úterý), proto je to zvláštní položka a ne oprava dne.
 */
export const THURSDAY_BAGS: StreetToken[] = [
  'Podjedlí', 'U Státní hranice', 'Samoty', 'Svážná', 'V Polích', 'Lomená', s('Olšiny', { parts: ['stare-mesto'] }),
  'U Františky', 'Havlíčkova', 'Na Punčovci', 'Zámecká', 'Fryštátská', 'Hrnčířská', 'Pivovarská', 'Svatováclavská',
  'Svornosti', 'U Olše', 'Poutní',
  s('Včelařská', { note: 'Platí jen pro domy 1930/7f, 1929/7e a 1476/5.' }),
];

// --- Bioodpad (Terminy_pro_svoz_BRKO_2027.doc): hnědé nádoby, termíny podle dne v týdnu ---

/**
 * Termíny jedné trasy: leden až březen po jednotlivých dnech, od konce března do listopadu každý týden, v prosinci jeden
 * den. `weeklyFrom` a `weeklyUntil` jsou první a poslední týdenní den; dokument neuvádí svátky kromě Velikonočního pondělí.
 */
export type BioPlan = {
  weekday: Weekday;
  january: IsoDate[]; // leden a únor
  march: IsoDate[];
  weeklyFrom: IsoDate;
  weeklyUntil: IsoDate;
  december: IsoDate;
  /** Den svozu, který se přesouvá na jiný: původní → náhradní. */
  moved?: Record<IsoDate, { to: IsoDate; note: string }>;
};

export type BioRouteId = 'po' | 'ut' | 'st' | 'ct' | 'pa';

export const BIO_PLANS: Record<BioRouteId, BioPlan> = {
  po: {
    weekday: 0,
    january: dates('11.1., 8.2.'),
    march: dates('1.3., 15.3.'),
    weeklyFrom: dayMonth('29.3.', YEAR),
    weeklyUntil: dayMonth('22.11.', YEAR),
    december: dayMonth('6.12.', YEAR),
    // "na Velikonoční pondělí 29.3. svoz nebude, místo toho svážíme v neděli 28.3."
    moved: {
      [dayMonth('29.3.', YEAR)]: { to: dayMonth('28.3.', YEAR), note: 'Velikonoční pondělí: svoz je výjimečně v neděli' },
    },
  },
  ut: {
    weekday: 1,
    january: dates('12.1., 9.2.'),
    march: dates('2.3., 16.3.'),
    weeklyFrom: dayMonth('30.3.', YEAR),
    weeklyUntil: dayMonth('23.11.', YEAR),
    december: dayMonth('7.12.', YEAR),
  },
  st: {
    weekday: 2,
    january: dates('13.1., 10.2.'),
    march: dates('3.3., 17.3.'),
    weeklyFrom: dayMonth('31.3.', YEAR),
    weeklyUntil: dayMonth('24.11.', YEAR),
    december: dayMonth('8.12.', YEAR),
  },
  ct: {
    weekday: 3,
    january: dates('14.1., 11.2.'),
    march: dates('4.3., 18.3.'),
    weeklyFrom: dayMonth('1.4.', YEAR),
    weeklyUntil: dayMonth('25.11.', YEAR),
    december: dayMonth('9.12.', YEAR),
  },
  pa: {
    weekday: 4,
    january: dates('15.1., 12.2.'),
    march: dates('5.3., 19.3.'),
    weeklyFrom: dayMonth('2.4.', YEAR),
    weeklyUntil: dayMonth('26.11.', YEAR),
    december: dayMonth('10.12.', YEAR),
  },
};

export type BioRoute = { id: BioRouteId; groups: StreetGroup[] };

/**
 * Trasy bioodpadu. Ulice, které se opakují (Mickiewiczova, Žižkova, Rudé armády), jsou po částech: registr jim dává část
 * obce a každá část má v dokumentu svůj den.
 */
const MICKIEWICZOVA_NOTE =
  'Dokument ulici Mickiewiczova dělí na úseky (Mizerov: středa, Hranice: čtvrtek, Ráj: úterý), ale nepíše kde. Řídíme se městskou částí z registru, ověřte si to na tsk.cz.';

export const BIO_ROUTES: BioRoute[] = [
  {
    id: 'po',
    groups: [
      {
        parts: ['raj'],
        streets: [
          'U Hřiště', 'Rošického', 'Bažantnice', 'Na Stráni', 'Na Parcelách', 'Ořechová', 'Zelená', 'V Zákoutí',
          'Kubiszova', 'Rajecká', 'Šeříková', 'Slepá', 'Slunečnicová', 'Pionýrů', 'Na Výsluní', 'Jabloňová',
          'U Státní hranice', 'Boční', 'Okrajová', 'Vrbová', 'Polská', 'Samoty', 'Višňová', 'Za Splavem',
          'U Mateřské školy', 'Ciolkovského', 'Nová', 'Mezi Zahradami', 'Pokrok',
        ],
      },
    ],
  },
  {
    id: 'ut',
    groups: [
      {
        parts: ['frystat'],
        streets: [
          'U Tratě', 'Nádražní', 'Ostravská', 'Hornická stezka', 'Alšova', 'Máchova', 'Husova', 'Slámova', 'Mlýnská',
          'Na Bělidle', 'Karola Śliwky', 'Fryštátská', 'Zámecká', 'Dr. Olszaka', 'Vydmuchov', 'Sadová', 'Akátová',
          'Bělidlo', 'park Boženy Němcové', 'park Bedřicha Smetany', 'Bohumínská', 'U Parku', 'Pivovarská', 'Markova',
          'Svatováclavská', 'Hrnčířská', 'Poštovní',
        ],
      },
      {
        parts: ['raj'],
        streets: [
          'U Farmy', 'Borovského', 'V Polích', 'Svážná', s('Mickiewiczova', { note: 'Platí jen pro úsek po ulici Poutní.' }),
          'Květná', 'Tichá', 'Klidná', 'Úzká', 'Jasná',
        ],
      },
      {
        parts: ['darkov'],
        streets: [
          'Lázeňská', 'Lázeňský park', 'Svornosti', 'Brožíkova', 'U Olše', 'U Potoka', 'Bogoczova', 'Lipiny', 'Nový Dvůr',
        ],
      },
    ],
  },
  {
    id: 'st',
    groups: [
      {
        // v dokumentu "Mizerov (část Hranice)": ulice z obou částí, proto dvě části. Mickiewiczova a Žižkova jsou tady
        // jen v Mizerově, v Hranicích mají čtvrtek (viz níže).
        parts: ['mizerov', 'hranice'],
        streets: [
          s('Mickiewiczova', { parts: ['mizerov'], note: MICKIEWICZOVA_NOTE }),
          s('Žižkova', { parts: ['mizerov'], note: 'Platí pro úsek od kruhového objezdu nahoru a u Kosmosu.' }),
          // jen tenhle úsek je v registru v Hranicích a má středu; zbytek Žižkovy v Hranicích má čtvrtek (viz níže)
          s('Žižkova', {
            parts: ['hranice'],
            segment: 'od č.p. 1887/45 po restauraci u Tesarčíka',
            note: 'Platí pro úsek od č.p. 1887/45 po restauraci u Tesarčíka včetně č.p. 30/31 a 428/29.',
          }),
          'Jedlová', 'Modřínová', 'Borová', 'Mizerovská', 'Lesní', 'Chodská', 'J. Š. Baara', 'Družstevní',
          'Průkopnická', 'Jasmínová', 'Jiráskova', 'U Vrtu', 'Nad Dubinou', 'Tyršova', 'Zahradnická', 'Příční',
          'Potoční', 'Studentská', 'tř. Těreškovové', 'Olšová', 'Kirovova', 'U Studny', 'Centrum', 'Kpt. Jaroše',
        ],
      },
      { parts: ['raj'], streets: ['Poutní'] },
    ],
  },
  {
    id: 'ct',
    groups: [
      {
        parts: ['hranice'],
        streets: [
          s('Mickiewiczova', { note: MICKIEWICZOVA_NOTE }),
          s('Žižkova', {
            note: 'Platí pro úsek od zahrádek až po ulici Zimní. Úsek od č.p. 1887/45 po restauraci u Tesarčíka má bioodpad ve středu: vyberte ho v nabídce ulic.',
          }),
          'Včelařská', 'Jarní',
          'Severní', 'Zimní', 'Krátká', 'Dlouhá', 'Hraničářská', 'Zalomená', 'Spojka', 'U Vodárny', 'Petrovická',
          'Rudé armády', 'Slovenská', 'Čsl. armády', 'Nad Cihelnou', 'U Kříže',
        ],
      },
      { parts: ['frystat'], streets: ['Sv. Čecha', 'Polní', 'Zahradní'] },
      {
        parts: ['nove-mesto'],
        streets: [
          'Za Panelárnou', 'Sametová', 'Luční', 'Cihelní', 'Sv. Čecha', 'Sokolovská', 'Jánského', 'Palackého',
          s('Rudé armády', { note: 'Platí jen pro úsek za Motelem.' }), 'Komenského',
        ],
      },
    ],
  },
  {
    id: 'pa',
    groups: [
      { parts: ['louky'], streets: 'celé' },
      {
        parts: ['stare-mesto'],
        streets: [
          'Bohumínská', 'Staroměstská', 'Hlíny', 'Olšiny', 'Dětmarovická', 'Myslivecká', 'nám. Ondry Foltýna', 'U Řeky',
          'Požárnická', 'Prostřední', 'Lešetínská', 'Za Vsí',
        ],
      },
      { parts: ['raj'], streets: ['Podlesí', 'Lomená'] },
    ],
  },
];

// ---------------------------------------------------------------------------------------------------------------------
// Leták "Plán separace odpadu v roce 2027" (LETAK_PRO_MMK_2027.docx): kontejnery a pytle podle částí Karviné
// ---------------------------------------------------------------------------------------------------------------------

/** Rodinné domy: dvě skupiny částí, každá má své termíny skla, plastových a papírových pytlů. */
export type LeafletGroup = 'A' | 'B';
export const LEAFLET_GROUP: Partial<Record<PartId, LeafletGroup>> = {
  // "Fryštát, Nové Město, Mizerov, Hranice, Louky"
  frystat: 'A',
  'nove-mesto': 'A',
  mizerov: 'A',
  hranice: 'A',
  louky: 'A',
  // "Darkov, Ráj, Staré Město"
  darkov: 'B',
  raj: 'B',
  'stare-mesto': 'B',
  // Doly: leták je u skla, plastů a papíru nezmiňuje
};

/** Zelená 120 l nádoba na sklo od rodinných domů, úterky. */
export const GLASS_120: Record<LeafletGroup, IsoDate[]> = {
  A: dates('12.1., 16.2., 16.3., 20.4., 18.5., 15.6., 20.7., 17.8., 21.9., 19.10., 23.11., 21.12.'),
  B: dates('5.1., 2.2., 2.3., 6.4., 4.5., 1.6., 6.7., 3.8., 7.9., 5.10., 9.11., 7.12.'),
};

/** Žluté pytle na plasty od rodinných domů, středy, jednou za 14 dní. */
export const PLASTIC_BAGS: Record<LeafletGroup, { first: IsoDate; last: IsoDate }> = {
  A: { first: dayMonth('13.1.', YEAR), last: dayMonth('29.12.', YEAR) },
  B: { first: dayMonth('6.1.', YEAR), last: dayMonth('22.12.', YEAR) },
};
/** Termíny z letáku, jak je dokument vyjmenovává; test podle nich ověřuje čtrnáctidenní řadu výše. */
export const PLASTIC_BAGS_LISTED: Record<LeafletGroup, IsoDate[]> = {
  A: dates(
    '13.1., 27.1., 10.2., 24.2., 10.3., 24.3., 7.4., 21.4., 5.5., 19.5., 2.6., 16.6., 30.6., 14.7., 28.7., 11.8., 25.8., 8.9., 22.9., 6.10., 20.10., 3.11., 17.11., 1.12., 15.12., 29.12.',
  ),
  B: dates(
    '6.1., 20.1., 3.2., 17.2., 3.3., 17.3., 31.3., 14.4., 28.4., 12.5., 26.5., 9.6., 23.6., 7.7., 21.7., 4.8., 18.8., 1.9., 15.9., 29.9., 13.10., 27.10., 10.11., 24.11., 8.12., 22.12.',
  ),
};

/** Modré pytle na papír od rodinných domů, čtvrtky. */
export const PAPER_BAGS: Record<LeafletGroup, IsoDate[]> = {
  A: dates('14.1., 18.2., 18.3., 22.4., 20.5., 17.6., 22.7., 19.8., 23.9., 21.10., 25.11., 23.12.'),
  B: dates('7.1., 4.2., 4.3., 8.4., 6.5., 3.6., 8.7., 5.8., 9.9., 7.10., 11.11., 9.12.'),
};

/** Kusový odpad od rodinných domů: Mizerov a Hranice v úterý, ostatní ve čtvrtek (dokument: "v úterky, čtvrtky"). */
export const BULKY: Record<'mizerov-hranice' | 'raj' | 'ostatni', IsoDate[]> = {
  'mizerov-hranice': dates('19.1., 9.2., 9.3., 13.4., 11.5., 8.6., 13.7., 10.8., 14.9., 12.10., 2.11., 14.12.'),
  raj: dates('21.1., 11.2., 11.3., 15.4., 13.5., 10.6., 15.7., 12.8., 16.9., 14.10., 4.11., 16.12.'),
  // Fryštát, Lázně Darkov, Louky, Staré Město, Nové Město, Doly
  ostatni: dates('28.1., 25.2., 25.3., 29.4., 27.5., 24.6., 29.7., 26.8., 30.9., 28.10., 18.11., 30.12.'),
};
export function bulkyGroup(part: PartId): keyof typeof BULKY {
  if (part === 'mizerov' || part === 'hranice') return 'mizerov-hranice';
  if (part === 'raj') return 'raj';
  return 'ostatni';
}

/** Šedé zvony na kovy, úterky; stanoviště jsou v samostatném seznamu na tsk.cz, v letáku jen termíny. */
export const METAL_BINS: IsoDate[] = dates('26.1., 23.2., 23.3., 27.4., 25.5., 22.6., 27.7., 24.8., 28.9., 26.10., 30.11., 28.12.');

/** Mobilní sběr nebezpečného odpadu: čtyři dny, v každé části jedno až šest stanovišť v určené hodiny. */
export const HAZARDOUS_DAYS: IsoDate[] = dates('1.4., 29.6., 31.8., 16.11.');
export type HazardousStop = { part: PartId; place: string; time: string; cancelled?: boolean };
export const HAZARDOUS_STOPS: HazardousStop[] = [
  { part: 'nove-mesto', place: 'Na Vyhlídce (garážová osada za TS Karviná)', time: '6:00–6:20' },
  { part: 'stare-mesto', place: 'nám. O. Foltýna (u azylového domu)', time: '6:25–6:35' },
  { part: 'frystat', place: 'Zahradní u č.p. 724', time: '6:40–6:45' },
  { part: 'nove-mesto', place: 'Sportovní (garážová osada za stadionem KOVONA)', time: '6:50–7:15' },
  { part: 'mizerov', place: 'Žižkova, mezi Olšovou a Potoční', time: '7:20–7:30' },
  { part: 'hranice', place: 'Čsl. armády (parkoviště naproti Rehabilitačnímu ústavu)', time: '7:35–7:45' },
  { part: 'louky', place: 'Zátiší (stanoviště velkoobjemového kontejneru)', time: '7:40–8:00', cancelled: true },
  { part: 'louky', place: 'Kempy I. (při č.p. 71)', time: '8:00–8:20' },
  { part: 'louky', place: 'Kempy II. (stanoviště velkoobjemového kontejneru)', time: '8:25–8:40' },
  { part: 'darkov', place: 'Lázeňská (u bývalého přejezdu ČD)', time: '9:00–9:10' },
  { part: 'raj', place: 'Pokrok (naproti č.p. 1085)', time: '9:20–9:30' },
  { part: 'raj', place: 'Polská (točna BUS)', time: '9:35–9:45' },
  { part: 'raj', place: 'Borovského (točna u prodejny)', time: '9:50–10:00' },
  { part: 'raj', place: 'Mickiewiczova (zastávka MHD Pod Lesem)', time: '10:05–10:15' },
  { part: 'hranice', place: 'Mickiewiczova (u restaurace Tesarčík)', time: '10:20–10:30' },
  { part: 'nove-mesto', place: 'Jánského (u zdravotního střediska)', time: '11:20–11:30' },
  { part: 'frystat', place: 'Fryštátská (u restaurace Orava)', time: '11:35–11:45' },
  { part: 'mizerov', place: 'Centrum (u restaurace Centrum)', time: '11:50–12:00' },
  { part: 'mizerov', place: 'Kpt. Jaroše (naproti MŠ Kpt. Jaroše)', time: '12:05–12:15' },
  { part: 'mizerov', place: 'Na Kopci (spojka k ul. Majakovského)', time: '12:20–12:30' },
  { part: 'mizerov', place: 'Borovského (garážová osada)', time: '12:35–12:45' },
  { part: 'raj', place: 'V Aleji (naproti MŠ V Aleji, č.p. 761)', time: '12:50–13:00' },
  { part: 'raj', place: 'Prameny (parkoviště naproti vchodu ZŠ Prameny)', time: '13:05–13:15' },
];

/** Kontejnery 1100 l na sídlištích: dny podle části. Papír mají jen části, které leták vyjmenovává. */
export const CONTAINER_DAYS = {
  /** Komunální odpad, všechny části; v sobotu vybraná stanoviště. */
  communal: [0, 2, 4] as Weekday[],
  /** Plasty: Fryštát pondělí a čtvrtek, ostatní části pondělí, středa, pátek. */
  plasticFrystat: [0, 3] as Weekday[],
  plasticOthers: [0, 2, 4] as Weekday[],
  /** Papír a nápojové kartony; ve středu navíc vybraná stanoviště. */
  paperRaj: [1, 4] as Weekday[], // Ráj, Staré Město, Nové Město
  paperFrystat: [0, 4] as Weekday[], // Fryštát, Lázně Darkov, Mizerov, Hranice
};
export const PAPER_CONTAINER_PARTS: Partial<Record<PartId, 'ut-pa' | 'po-pa'>> = {
  raj: 'ut-pa',
  'stare-mesto': 'ut-pa',
  'nove-mesto': 'ut-pa',
  frystat: 'po-pa',
  darkov: 'po-pa',
  mizerov: 'po-pa',
  hranice: 'po-pa',
};

/** Zelené zvony na sklo (1550 l) se vyvážejí ve čtvrtek, v "lichých" nebo "sudých"; viz poznámka na stránce. */
export const GLASS_BELL_PARITY: Partial<Record<PartId, 'lichý' | 'sudý'>> = {
  frystat: 'lichý',
  darkov: 'lichý',
  'nove-mesto': 'lichý',
  hranice: 'lichý',
  raj: 'sudý',
  mizerov: 'sudý',
};

/** Rok, ve kterém platí všechny termíny výše. */
export const SCHEDULE_FIRST_DAY: IsoDate = `${YEAR}-01-01`;
export const SCHEDULE_LAST_DAY: IsoDate = `${YEAR}-12-31`;
