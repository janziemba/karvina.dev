import {
  BIO_PLANS,
  BULKY,
  CONTAINER_DAYS,
  GLASS_120,
  GLASS_BELL_PARITY,
  HAZARDOUS_DAYS,
  HAZARDOUS_STOPS,
  LEAFLET_GROUP,
  METAL_BINS,
  PAPER_BAGS,
  PAPER_CONTAINER_PARTS,
  PARTS,
  PLASTIC_BAGS,
  SCHEDULE_FIRST_DAY,
  SCHEDULE_LAST_DAY,
  YEAR,
  bulkyGroup,
  type BioPlan,
} from '../_data/harmonogram';
import {
  WEEKDAY_ACCUSATIVE,
  WEEKDAY_EVERY,
  WEEKDAY_EVERY_OTHER,
  addDays,
  compress,
  czDay,
  expand,
  expandAll,
  firstWeekdayOfYear,
  lastWeekdayOfYear,
  weekdayOf,
  weeklySeries,
} from './dates';
import type { StreetEntry } from './hledani';
import type { IsoDate, Series, SourceId, Weekday } from './types';

export type ServiceId =
  | 'komunal-rd'
  | 'komunal-pytle'
  | 'bio'
  | 'sklo-rd'
  | 'plast-pytle'
  | 'papir-pytle'
  | 'kus'
  | 'nebezpecny'
  | 'kovy'
  | 'komunal-bd'
  | 'plast-bd'
  | 'papir-bd'
  | 'sklo-bd';

/** Where the visitor lives: bins and bags at a family house, or containers at a block of flats. */
export type Housing = 'rd' | 'bd';

export type Service = {
  id: ServiceId;
  /** Name on the page. */
  title: string;
  /** Title of the calendar events: a coloured dot first, so the kind of waste can be told apart at a glance. */
  eventTitle: string;
  color: string;
  /** For whom it is: family houses, blocks of flats, or everybody. */
  housing: Housing | 'all';
  /** `ok` has days; `missing`: the documents say nothing about this street/part; `info`: only text, never in the calendar. */
  status: 'ok' | 'missing' | 'info';
  /** Ticked when the page opens (everything that has to be put out, and the hazardous waste). */
  defaultOn: boolean;
  series: Series[];
  /** The schedule in words: "každé úterý", "12 termínů ročně". */
  when: string;
  /** What to do and what not to put in, for the page and the calendar event. */
  instructions: string;
  /** A remark that is true for this street only ("jen úsek za Motelem"), or why it is missing / info only. */
  note?: string;
  /** More lines for the page's "all dates" box (the stops of the hazardous-waste collection). */
  extra?: string;
  source: SourceId;
};

const OUT_BY_SIX = 'Vystavte ji do 6:00 ráno v den svozu; nevystavenou nádobu vyvezou až při dalším termínu.';
const OUT_DAY_BEFORE = 'Vystavte k nádobě na odpad den předem nebo v den svozu do 6:00 ráno; později vystavené se neodveze.';

const COLOR = {
  komunal: '#3f4a5c',
  bio: '#8a5a2b',
  sklo: '#1f9d55',
  plast: '#d9a400',
  papir: '#2f62ea',
  kus: '#7a5fb0',
  nebezpecny: '#c21d35',
  kovy: '#7b8494',
} as const;

function monthDays(days: IsoDate[]): string {
  return days.map(czDay).join(', ');
}

/** Words for a list of series: single days listed, a repeating run as "každé úterý od 30. 3. do 23. 11.". */
export function describe(series: Series[]): string {
  const parts: string[] = [];
  let singles: IsoDate[] = [];
  const flush = () => {
    if (singles.length) parts.push(singles.map(czDay).join(', '));
    singles = [];
  };
  for (const s of series) {
    if (!s.until) {
      singles.push(s.start);
      continue;
    }
    flush();
    const days = s.days ?? [weekdayOf(s.start)];
    const rule =
      days.length > 1
        ? `každé ${days.slice(0, -1).map((d) => WEEKDAY_ACCUSATIVE[d]).join(', ')} a ${WEEKDAY_ACCUSATIVE[days[days.length - 1]]}`
        : (s.everyWeeks ?? 1) === 2
          ? WEEKDAY_EVERY_OTHER[days[0]]
          : WEEKDAY_EVERY[days[0]];
    const wholeYear = s.start <= addDays(SCHEDULE_FIRST_DAY, 6) && s.until >= addDays(SCHEDULE_LAST_DAY, -7);
    parts.push(wholeYear ? `${rule} celý rok` : `${rule} od ${czDay(s.start)} do ${czDay(s.until)}`);
  }
  flush();
  return parts.join(', pak ');
}

/** The bio-waste year of one route: the dates the document lists, a weekly run in between, and the Easter shift. */
export function bioSeries(plan: BioPlan): Series[] {
  const weekly = expand(weeklySeries(plan.weeklyFrom, plan.weeklyUntil));
  const all = [...plan.january, ...plan.march, ...weekly, plan.december];
  const notes: Record<IsoDate, string> = {};
  const moved = all.map((day) => {
    const shift = plan.moved?.[day];
    if (!shift) return day;
    notes[shift.to] = shift.note;
    return shift.to;
  });
  return compress(moved, notes);
}

function weekly(weekday: Weekday, everyWeeks = 1): Series {
  return weeklySeries(firstWeekdayOfYear(YEAR, weekday), lastWeekdayOfYear(YEAR, weekday), everyWeeks);
}

/** One or more weekdays of the whole year as one repeating event (Monday, Wednesday and Friday, say). */
function weeklyDays(days: Weekday[]): Series {
  const first = days.map((d) => firstWeekdayOfYear(YEAR, d)).sort()[0];
  const last = days.map((d) => lastWeekdayOfYear(YEAR, d)).sort().at(-1) as IsoDate;
  return { start: first, until: last, days };
}

function stopsFor(entry: StreetEntry): { text: string; count: number } | null {
  const stops = HAZARDOUS_STOPS.filter((s) => s.part === entry.part && !s.cancelled);
  if (stops.length === 0) return null;
  return { text: stops.map((s) => `${s.time} ${s.place}`).join('\n'), count: stops.length };
}

/**
 * Everything the three documents say about one street (or part of the city), as a list of services. A service the
 * documents cover has `series`; one they do not cover is `missing` with the reason, so the page never shows an empty
 * calendar without saying why.
 */
export function servicesFor(entry: StreetEntry): Service[] {
  const part = entry.part;
  const partName = PARTS[part];
  const group = LEAFLET_GROUP[part];
  const out: Service[] = [];

  const make = (
    base: Omit<Service, 'series' | 'when' | 'status'> & { series?: Series[]; status?: Service['status']; when?: string },
  ): Service => {
    const series = base.series ?? [];
    return {
      ...base,
      series,
      status: base.status ?? (series.length > 0 ? 'ok' : 'missing'),
      when: base.when ?? describe(series),
    };
  };

  // --- family houses ---------------------------------------------------------------------------------------------

  const notInFamilyList = `Ulice není v harmonogramu pro rodinné domy. Bydlíte-li v rodinném domě, zkontrolujte ji na tsk.cz.`;

  out.push(
    make({
      id: 'komunal-rd',
      title: 'Směsný odpad: popelnice 120 l',
      eventTitle: '⚫ Svoz směsného odpadu (popelnice 120 l)',
      color: COLOR.komunal,
      housing: 'rd',
      defaultOn: true,
      series: entry.rd ? [weekly(entry.rd.weekday)] : [],
      instructions: `Popelnice 120 l u rodinného domu. ${OUT_BY_SIX}`,
      note: entry.rd ? entry.rd.note : notInFamilyList,
      source: 'rd120',
    }),
  );

  out.push(
    make({
      id: 'komunal-pytle',
      title: 'Směsný odpad v černých pytlích: čtvrtek',
      eventTitle: '⚫ Černé pytle / ruční výsyp (čtvrtek)',
      color: COLOR.komunal,
      housing: 'rd',
      defaultOn: false,
      series: entry.bags ? [weekly(3)] : [],
      instructions: 'Směsný odpad v černých pytlích nebo ručně vysypaný z 120 l nádoby se u této ulice sváží každý čtvrtek.',
      note: entry.bags
        ? (entry.bags.note ?? 'Pytlový systém, nebo když se 120 l nádoba vysypává ručně.')
        : 'Ulice není na seznamu ulic, kde se pytle sváží ve čtvrtek.',
      source: 'rd120',
    }),
  );

  out.push(
    make({
      id: 'bio',
      title: 'Bioodpad: hnědá nádoba',
      eventTitle: '🟤 Svoz bioodpadu (hnědá nádoba)',
      color: COLOR.bio,
      housing: 'rd',
      defaultOn: true,
      series: entry.bio ? bioSeries(BIO_PLANS[entry.bio.route]) : [],
      instructions: `Do hnědé nádoby patří jen odpad ze zeleně (větve jen nadrcené), ne pytle a ne jiný odpad. ${OUT_DAY_BEFORE} Při velkém množství se rajón dobírá druhý den ráno. Svátky: jede se normálně, jen Velikonoční pondělí se sváží v neděli.`,
      note: entry.bio ? entry.bio.note : 'Ulice není v harmonogramu bioodpadu.',
      source: 'brko',
    }),
  );

  const groupMissing = `V letáku pro část ${partName} termíny pro rodinné domy nejsou.`;
  out.push(
    make({
      id: 'sklo-rd',
      title: 'Sklo: zelená nádoba 120 l',
      eventTitle: '🟢 Svoz skla (zelená nádoba 120 l)',
      color: COLOR.sklo,
      housing: 'rd',
      defaultOn: true,
      series: group ? compress(GLASS_120[group]) : [],
      instructions: `Zelená 120 l nádoba od rodinného domu (od 1. 1. 2027 se sklo od rodinných domů sváží jen z těchto nádob, které patří Technickým službám). Jen sklo, bez zavařenin a zbytků jídla. ${OUT_DAY_BEFORE.replace('k nádobě na odpad ', '')}`,
      note: group ? undefined : groupMissing,
      source: 'letak',
    }),
  );

  out.push(
    make({
      id: 'plast-pytle',
      title: 'Plasty: žluté pytle',
      eventTitle: '🟡 Svoz plastů (žluté pytle)',
      color: COLOR.plast,
      housing: 'rd',
      defaultOn: true,
      series: group ? [weeklySeries(PLASTIC_BAGS[group].first, PLASTIC_BAGS[group].last, 2)] : [],
      instructions: `Žluté pytle, jen čisté plastové obaly (PET, PE, HDPE, LDPE, PP); láhve odzátkujte a promáčkněte. ${OUT_DAY_BEFORE}`,
      note: group ? undefined : groupMissing,
      source: 'letak',
    }),
  );

  out.push(
    make({
      id: 'papir-pytle',
      title: 'Papír: modré pytle',
      eventTitle: '🔵 Svoz papíru (modré pytle)',
      color: COLOR.papir,
      housing: 'rd',
      defaultOn: true,
      series: group ? compress(PAPER_BAGS[group]) : [],
      instructions: `Modré pytle, jen papír, papírové obaly, kartony a nápojové kartony; krabice sešlápněte. ${OUT_DAY_BEFORE}`,
      note: group ? undefined : groupMissing,
      source: 'letak',
    }),
  );

  out.push(
    make({
      id: 'kus',
      title: 'Kusový odpad od rodinných domů',
      eventTitle: '📦 Svoz kusového odpadu',
      color: COLOR.kus,
      housing: 'rd',
      defaultOn: true,
      series: compress(BULKY[bulkyGroup(part)]),
      instructions: `Skříně, křesla, koberce a podobné věci z domácnosti. Nevezmou stavební odpad (okna, suť, desky), nebezpečný odpad, pneumatiky, elektro ani bioodpad. Vystavte den předem nebo do 6:00 v den svozu. Větší množství: velkoobjemový kontejner zdarma, objednávka na 596 387 302.`,
      source: 'letak',
    }),
  );

  // --- blocks of flats -------------------------------------------------------------------------------------------

  const containerNote = 'Kontejnery na sídlišti se vyvážejí samy a nic nevystavujete. Do kalendáře je přidejte, jen když chcete vědět, kdy se vyvážejí.';

  out.push(
    make({
      id: 'komunal-bd',
      title: 'Směsný odpad: kontejnery',
      eventTitle: '⚫ Vývoz kontejnerů na směsný odpad',
      color: COLOR.komunal,
      housing: 'bd',
      defaultOn: false,
      series: [weeklyDays(CONTAINER_DAYS.communal)],
      instructions: 'Kontejnery 1100 l na komunální odpad se vyvážejí každé pondělí, středu a pátek; v sobotu vybraná stanoviště. Nepatří do nich elektroodpad, papír, plasty, sklo, kovy, nebezpečný odpad ani bioodpad.',
      note: containerNote,
      source: 'letak',
    }),
  );

  out.push(
    make({
      id: 'plast-bd',
      title: 'Plasty: žluté kontejnery',
      eventTitle: '🟡 Vývoz kontejnerů na plasty',
      color: COLOR.plast,
      housing: 'bd',
      defaultOn: false,
      series: [weeklyDays(part === 'frystat' ? CONTAINER_DAYS.plasticFrystat : CONTAINER_DAYS.plasticOthers)],
      instructions: 'Žluté kontejnery 1100 l, jen plastové obaly; láhve odzátkujte a promáčkněte.',
      note: containerNote,
      source: 'letak',
    }),
  );

  const paperGroup = PAPER_CONTAINER_PARTS[part];
  out.push(
    make({
      id: 'papir-bd',
      title: 'Papír a nápojové kartony: modré kontejnery',
      eventTitle: '🔵 Vývoz kontejnerů na papír',
      color: COLOR.papir,
      housing: 'bd',
      defaultOn: false,
      series: paperGroup ? [weeklyDays(paperGroup === 'ut-pa' ? CONTAINER_DAYS.paperRaj : CONTAINER_DAYS.paperFrystat)] : [],
      instructions: 'Modré kontejnery 1100 l, jen papír, papírové obaly a nápojové kartony (tetrapak); krabice sešlápněte. Ve středu se vyvážejí ještě vybraná stanoviště.',
      note: paperGroup ? containerNote : `V letáku část ${partName} u papírových kontejnerů uvedená není.`,
      source: 'letak',
    }),
  );

  const parity = GLASS_BELL_PARITY[part];
  out.push(
    make({
      id: 'sklo-bd',
      title: 'Sklo: zelené zvony',
      eventTitle: '🟢 Vývoz zelených zvonů na sklo',
      color: COLOR.sklo,
      housing: 'bd',
      defaultOn: false,
      status: 'info',
      when: parity ? `ve čtvrtek, v ${parity === 'lichý' ? 'lichých' : 'sudých'} čtvrtcích` : 'neuvedeno',
      instructions: 'Zelené zvony 1550 l, jen sklo a skleněné obaly (ne porcelán, drátosklo, autosklo, varné sklo).',
      note: parity
        ? `Leták píše „${parity === 'lichý' ? 'liché' : 'sudé'} čtvrtky“, ale nevysvětluje, jestli jde o liché týdny, nebo o první, třetí… čtvrtek v měsíci. Hádat nechceme, proto zvony do kalendáře nepřidáváme.`
        : `V letáku část ${partName} u zelených zvonů uvedená není.`,
      source: 'letak',
    }),
  );

  // --- everybody -------------------------------------------------------------------------------------------------

  const stops = stopsFor(entry);
  out.push(
    make({
      id: 'nebezpecny',
      title: 'Mobilní sběr nebezpečného odpadu',
      eventTitle: '⚠️ Sběr nebezpečného odpadu',
      color: COLOR.nebezpecny,
      housing: 'all',
      defaultOn: true,
      series: stops ? HAZARDOUS_DAYS.map((start) => ({ start })) : [],
      instructions: stops
        ? `Svoz přijíždí na stanoviště ve vaší části (${partName}) v těchto hodinách:\n${stops.text}\nPřebírají se identifikovatelné nebezpečné odpady (motorový olej, olejové filtry, zaolejované hadry, barvy, lepidla, laky, ředidla, znečištěné obaly), ne elektroodpad, ledničky ani pračky; ty patří do sběrného dvora. Jen pro občany Karviné, ne pro podnikatele.`
        : '',
      extra: stops ? `Stanoviště ve vaší části (${partName}) a hodiny:\n${stops.text}` : undefined,
      note: stops
        ? `Stanoviště v části ${partName} a hodiny jsou i v popisu události.`
        : `V části ${partName} leták žádné stanoviště neuvádí (nebezpečný odpad se odevzdává ve sběrném dvoře, Bohumínská 1878).`,
      source: 'letak',
    }),
  );

  out.push(
    make({
      id: 'kovy',
      title: 'Kovy: šedé zvony',
      eventTitle: '⚪ Svoz kovů (šedý zvon)',
      color: COLOR.kovy,
      housing: 'all',
      defaultOn: false,
      series: compress(METAL_BINS),
      instructions: 'Šedé zvony 1550 l na kovy: drobný kovový odpad z domácnosti (plechovky bez zbytků jídla, hliníkové kelímky od svíček, alobal, hřebíky, menší železný šrot).',
      note: 'Zvony jsou jen na vybraných stanovištích (seznam je na tsk.cz); termíny jsou stejné pro celé město.',
      source: 'letak',
    }),
  );

  return out;
}

/** Services that fit the way the visitor lives. */
export function servicesForHousing(services: Service[], housing: Housing): Service[] {
  return services.filter((s) => s.housing === 'all' || s.housing === housing);
}

/** What a street most likely is, by what the documents know of it: in a family-house list → family house. */
export function defaultHousing(entry: StreetEntry): Housing {
  return entry.rd || entry.bio || entry.bags ? 'rd' : 'bd';
}

/** Number of calendar days of the services. */
export function dayCount(services: Service[]): number {
  return expandAll(services.flatMap((s) => (s.status === 'ok' ? s.series : []))).length;
}
