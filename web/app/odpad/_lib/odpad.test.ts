import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BIO_PLANS,
  BULKY,
  GLASS_120,
  HAZARDOUS_DAYS,
  METAL_BINS,
  PAPER_BAGS,
  PLASTIC_BAGS,
  PLASTIC_BAGS_LISTED,
  YEAR,
  dates,
} from '../_data/harmonogram';
import { dayMonth, expand, expandAll, weekdayOf } from './dates';
import { buildCalendar, foldLine } from './ics';
import { describeSchedule } from './lidsky';
import { bioSeries, servicesFor } from './sluzby';
import { entryLabel, sameNameEntries } from './hledani';
import { buildIndex, findEntry, searchEntries } from './ulice';
import type { IsoDate, Weekday } from './types';

const MON = 0, TUE = 1, WED = 2, THU = 3, FRI = 4;

function allOn(weekday: Weekday, days: IsoDate[], what: string) {
  for (const d of days) assert.equal(weekdayOf(d), weekday, `${what}: ${d} není ${weekday}`);
}

describe('přepis harmonogramů: den v týdnu u každého data odpovídá dokumentu', () => {
  it('bioodpad: pět tras', () => {
    const expectedWeekday = { po: MON, ut: TUE, st: WED, ct: THU, pa: FRI } as const;
    for (const [id, plan] of Object.entries(BIO_PLANS)) {
      const weekday = expectedWeekday[id as keyof typeof expectedWeekday];
      assert.equal(plan.weekday, weekday);
      allOn(weekday, [...plan.january, ...plan.march, plan.weeklyFrom, plan.weeklyUntil, plan.december], `bio ${id}`);
    }
  });

  it('leták: sklo v úterý, papír ve čtvrtek, kovy v úterý, plasty ve středu', () => {
    for (const g of ['A', 'B'] as const) {
      allOn(TUE, GLASS_120[g], `sklo ${g}`);
      allOn(THU, PAPER_BAGS[g], `papír ${g}`);
      allOn(WED, PLASTIC_BAGS_LISTED[g], `plasty ${g}`);
    }
    allOn(TUE, METAL_BINS, 'kovy');
  });

  it('kusový odpad: Mizerov a Hranice v úterý, ostatní ve čtvrtek; každý měsíc jednou', () => {
    allOn(TUE, BULKY['mizerov-hranice'], 'kus Mizerov');
    allOn(THU, BULKY.raj, 'kus Ráj');
    allOn(THU, BULKY.ostatni, 'kus ostatní');
    for (const list of Object.values(BULKY)) {
      assert.deepEqual(list.map((d) => Number(d.slice(5, 7))), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    }
  });

  it('nebezpečný odpad: čtyři dny', () => {
    assert.deepEqual(HAZARDOUS_DAYS, dates('1.4., 29.6., 31.8., 16.11.'));
    assert.deepEqual(HAZARDOUS_DAYS.map(weekdayOf), [THU, TUE, TUE, TUE]);
  });

  it('plastové pytle: dokumentem vyjmenované termíny jsou přesně řada po 14 dnech', () => {
    for (const g of ['A', 'B'] as const) {
      const { first, last } = PLASTIC_BAGS[g];
      assert.deepEqual(expand({ start: first, until: last, everyWeeks: 2 }), PLASTIC_BAGS_LISTED[g]);
      assert.equal(PLASTIC_BAGS_LISTED[g].length, 26);
    }
  });
});

describe('bioodpad', () => {
  const asText = (days: IsoDate[]) => days.map((d) => d.slice(5)).join(' ');

  it('pondělní trasa: Velikonoční pondělí 29. 3. se sváží v neděli 28. 3., pak každý týden od 5. 4. do 22. 11.', () => {
    const series = bioSeries(BIO_PLANS.po);
    assert.deepEqual(
      series.map((s) => [s.start, s.until ?? null]),
      [
        ['2027-01-11', null], ['2027-02-08', null], ['2027-03-01', null], ['2027-03-15', null],
        ['2027-03-28', null], // neděle
        ['2027-04-05', '2027-11-22'],
        ['2027-12-06', null],
      ],
    );
    assert.equal(weekdayOf('2027-03-28'), 6);
    assert.match(series[4].note ?? '', /Velikonoční pondělí/);
    const days = expandAll(series);
    assert.ok(!days.includes('2027-03-29'), 'na Velikonoční pondělí se nesváží');
    assert.equal(days.length, 4 + 1 + 34 + 1); // 5. 4. … 22. 11. je 34 pondělí
  });

  it('úterní trasa: leden až březen po datech, od 30. 3. každé úterý do 23. 11., 7. 12.', () => {
    const series = bioSeries(BIO_PLANS.ut);
    assert.deepEqual(
      series.map((s) => [s.start, s.until ?? null]),
      [
        ['2027-01-12', null], ['2027-02-09', null], ['2027-03-02', null], ['2027-03-16', null],
        ['2027-03-30', '2027-11-23'],
        ['2027-12-07', null],
      ],
    );
  });

  it('všech pět tras končí prosincem a začíná v týdnu od 11. 1.', () => {
    for (const plan of Object.values(BIO_PLANS)) {
      const days = expandAll(bioSeries(plan));
      assert.ok(days[0] >= '2027-01-11' && days[0] <= '2027-01-15');
      assert.ok(days.at(-1)! >= '2027-12-06' && days.at(-1)! <= '2027-12-10');
    }
  });
});

describe('ulice', () => {
  const index = buildIndex();
  const get = (id: string) => {
    const e = findEntry(id);
    assert.ok(e, `chybí ${id}`);
    return e;
  };

  it('každá ulice z harmonogramů se spojí s ulicí; zbylé jsou pojmenované výslovně', () => {
    // Ulice, které registr nezná: dokumenty je jmenují, ale nemají adresní bod (nebo jiný název). Změní-li se seznam,
    // test na to upozorní, ať se podívá člověk.
    assert.deepEqual(index.unplaced, ['Na Punčovci']);
    assert.deepEqual(index.addedFromDocuments.sort(), [
      'Bogoczova (Lázně Darkov)',
      'Lipiny (Lázně Darkov)',
      'Mezi Zahradami (Ráj)',
      'Nový Dvůr (Lázně Darkov)',
      'U Potoka (Lázně Darkov)',
    ]);
  });

  it('názvy z dokumentů se překládají na registr (Sv. Čecha, ČSA, J.Š. Baara, Jánského)', () => {
    assert.ok(get('svatopluka-cecha-frystat').rd);
    assert.ok(get('svatopluka-cecha-nove-mesto').rd);
    assert.equal(get('cekl-armady-hranice'.replace('cekl', 'csl')).rd?.weekday, WED);
    assert.equal(get('jindricha-simona-baara-mizerov').rd?.weekday, TUE);
    assert.equal(get('janskeho-nove-mesto').rd?.weekday, TUE);
    assert.equal(get('brozikova-ii-darkov').rd?.weekday, TUE);
  });

  it('stejná ulice v různých částech má různé trasy', () => {
    assert.deepEqual(
      ['mickiewiczova-mizerov', 'mickiewiczova-hranice', 'mickiewiczova-raj'].map((id) => get(id).bio?.route),
      ['st', 'ct', 'ut'],
    );
    assert.deepEqual(
      ['zizkova-mizerov', 'zizkova-hranice'].map((id) => get(id).bio?.route),
      ['st', 'ct'],
    );
  });

  it('Žižkova v Hranicích: úsek od č.p. 1887/45 po Tesarčíka (jeho čísla registr dává do Hranic) má bioodpad ve středu, zbytek ve čtvrtek', () => {
    const rest = get('zizkova-hranice');
    assert.equal(rest.bio?.route, 'ct');
    assert.match(rest.bio?.note ?? '', /bioodpad ve středu/);
    const segment = index.entries.find((e) => e.name === 'Žižkova' && e.part === 'hranice' && e.segment);
    assert.ok(segment, 'úsek má vlastní položku');
    assert.equal(segment.bio?.route, 'st');
    assert.equal(segment.rd?.weekday, TUE, 'popelnice má úsek v úterý jako celá ulice');
    assert.match(segment.segment ?? '', /1887\/45/);
    assert.notEqual(segment.id, rest.id);
    // a Mizerov i Hranice jsou v nabídce rozlišené
    assert.equal(searchEntries(index.entries, 'zizkova hranice').length, 2);
    assert.equal(sameNameEntries(index.entries, rest).length, 2); // Mizerov a ten úsek
    assert.equal(entryLabel(segment).startsWith('Žižkova (od č.p. 1887/45'), true);
    // jen ta tři čísla z dokumentu jsou v registru v Hranicích a v dokumentu ve středečním bloku
    assert.equal(get('zizkova-mizerov').bio?.route, 'st');
  });

  it('Mickiewiczova: nejasné dělení mezi trasy je ve poznámce', () => {
    for (const id of ['mickiewiczova-mizerov', 'mickiewiczova-hranice']) {
      assert.match(get(id).bio?.note ?? '', /nepíše kde/);
    }
  });

  it('hledání najde i pravopis z dokumentů (ČSA, Sv. Čecha, Jánského)', () => {
    assert.equal(searchEntries(index.entries, 'ČSA')[0]?.name, 'Čsl. armády');
    assert.equal(searchEntries(index.entries, 'csa')[0]?.name, 'Čsl. armády');
    assert.ok(searchEntries(index.entries, 'jánského').some((e) => e.name === 'Janského'));
    assert.ok(searchEntries(index.entries, 'baara').some((e) => e.name === 'Jindřicha Šimona Baara'));
  });

  it('ulice se mezi dokumenty liší ve dni: Sv. Čecha v RD v úterý, v bio ve čtvrtek; Slovenská ve středu a ve čtvrtek', () => {
    const cecha = get('svatopluka-cecha-frystat');
    assert.equal(cecha.rd?.weekday, TUE);
    assert.equal(cecha.bio?.route, 'ct');
    const slovenska = get('slovenska-hranice');
    assert.equal(slovenska.rd?.weekday, WED);
    assert.equal(slovenska.bio?.route, 'ct');
    const jedlova = get('jedlova-hranice');
    assert.equal(jedlova.rd?.weekday, TUE);
    assert.equal(jedlova.bio?.route, 'st');
  });

  it('ulice jen v jednom dokumentu mají jen jeho události', () => {
    assert.equal(get('pokrok-raj').rd, undefined);
    assert.equal(get('pokrok-raj').bio?.route, 'po');
    assert.equal(get('k-lipe-mizerov').bio, undefined);
    assert.equal(get('k-lipe-mizerov').rd?.weekday, TUE);
  });

  it('Doly a Louky jsou "celé": každá ulice i celá část', () => {
    for (const e of index.entries.filter((e) => e.part === 'doly')) assert.equal(e.rd?.weekday, TUE, e.id);
    for (const e of index.entries.filter((e) => e.part === 'louky')) {
      assert.equal(e.rd?.weekday, THU, e.id);
      assert.equal(e.bio?.route, 'pa', e.id);
    }
    assert.equal(get('cast-louky').kind, 'part');
  });

  it('sídlištní ulice nejsou v žádném seznamu rodinných domů', () => {
    const e = get('majakovskeho-mizerov');
    assert.deepEqual([e.rd, e.bio, e.bags], [undefined, undefined, undefined]);
  });

  it('hledání ignoruje diakritiku, hledá po slovech a řadí delší ulice dřív', () => {
    assert.equal(searchEntries(index.entries, '').length, 0);
    assert.equal(searchEntries(index.entries, 'zizkova')[0].name, 'Žižkova');
    assert.deepEqual(searchEntries(index.entries, 'zizkova miz').map((e) => e.id), ['zizkova-mizerov']);
    assert.ok(searchEntries(index.entries, 'mickiewicz').length >= 3);
    assert.equal(searchEntries(index.entries, 'sv cech')[0]?.name, 'Svatopluka Čecha');
    assert.equal(searchEntries(index.entries, 'mizerov').some((e) => e.id === 'cast-mizerov'), true);
  });
});

/** Rozbalení iCalendar souboru nezávisle na kódu, který ho píše: den po dni. */
function parseEvents(ics: string) {
  const unfolded = ics.replace(/\r\n /g, '');
  return [...unfolded.matchAll(/BEGIN:VEVENT\r\n([\s\S]*?)\r\nEND:VEVENT/g)].map((m) => {
    const props = Object.fromEntries(
      m[1].split('\r\n').filter((l) => !/^(BEGIN|END):VALARM|^(ACTION|TRIGGER)/.test(l)).map((l) => {
        const i = l.indexOf(':');
        return [l.slice(0, i), l.slice(i + 1)];
      }),
    );
    const start = (props['DTSTART;VALUE=DATE'] as string).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3');
    const rule = props['RRULE'] as string | undefined;
    const days: string[] = [];
    if (!rule) days.push(start);
    else {
      const r = Object.fromEntries(rule.split(';').map((p) => p.split('=')));
      const until = (r.UNTIL as string).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3');
      const interval = Number(r.INTERVAL ?? 1);
      const names = (r.BYDAY as string).split(',');
      const startMs = Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10));
      for (let ms = startMs; ; ms += 86_400_000) {
        const day = new Date(ms).toISOString().slice(0, 10);
        if (day > until) break;
        const weeksSinceStart = Math.floor((ms - startMs + ((new Date(startMs).getUTCDay() + 6) % 7) * 86_400_000) / (7 * 86_400_000));
        const name = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][new Date(ms).getUTCDay()];
        if (names.includes(name) && weeksSinceStart % interval === 0) days.push(day);
      }
    }
    return { uid: props['UID'] as string, summary: props['SUMMARY'] as string, rule, days, props };
  });
}

describe('soubor .ics', () => {
  const entry = (id: string) => findEntry(id)!;
  const pick = (id: string, wanted: string[]) =>
    servicesFor(entry(id)).filter((s) => wanted.includes(s.id));

  it('Mickiewiczova v Hranicích: popelnice v úterý, bio ve čtvrtek, sklo a plasty skupiny A', () => {
    const ics = buildCalendar({
      entry: entry('mickiewiczova-hranice'),
      services: pick('mickiewiczova-hranice', ['komunal-rd', 'bio', 'sklo-rd', 'plast-pytle']),
      reminder: false,
    });
    const events = parseEvents(ics);
    const by = (prefix: string) => events.filter((e) => e.summary.includes(prefix));
    // popelnice: každé úterý celý rok = 52 úterků, jedna řada
    const komunal = by('směsného');
    assert.equal(komunal.length, 1);
    assert.equal(komunal[0].rule, 'FREQ=WEEKLY;BYDAY=TU;UNTIL=20271228');
    assert.equal(komunal[0].days.length, 52);
    assert.equal(komunal[0].days[0], '2027-01-05');
    // bio, čtvrteční trasa: 14.1., 11.2., 4.3., 18.3. + každý čtvrtek 1.4.–25.11. + 9.12.
    const bio = by('bioodpadu').flatMap((e) => e.days);
    assert.deepEqual(bio.slice(0, 5), ['2027-01-14', '2027-02-11', '2027-03-04', '2027-03-18', '2027-04-01']);
    assert.equal(bio.at(-2), '2027-11-25');
    assert.equal(bio.at(-1), '2027-12-09');
    assert.equal(bio.length, 4 + 35 + 1);
    // sklo skupina A: úterky
    assert.deepEqual(by('skla').flatMap((e) => e.days), GLASS_120.A);
    // plasty skupina A: každý druhý týden od 13. 1. do 29. 12.
    const plasty = by('plastů');
    assert.equal(plasty.length, 1);
    assert.equal(plasty[0].rule, 'FREQ=WEEKLY;INTERVAL=2;BYDAY=WE;UNTIL=20271229');
    assert.deepEqual(plasty[0].days, PLASTIC_BAGS_LISTED.A);
  });

  it('pondělní trasa (Samoty, Ráj): bioodpad 28. 3. v neděli a ne 29. 3.', () => {
    const ics = buildCalendar({ entry: entry('samoty-raj'), services: pick('samoty-raj', ['bio']), reminder: false });
    const days = parseEvents(ics).flatMap((e) => e.days);
    assert.ok(days.includes('2027-03-28'));
    assert.ok(!days.includes('2027-03-29'));
    assert.ok(days.includes('2027-04-05'));
    assert.ok(ics.includes('Velikonoční pondělí'));
  });

  it('ulice jen s bioodpadem (Pokrok) nedostane popelnici', () => {
    const services = servicesFor(entry('pokrok-raj'));
    assert.equal(services.find((s) => s.id === 'bio')?.status, 'ok');
    assert.equal(services.find((s) => s.id === 'komunal-rd')?.status, 'missing');
    const ics = buildCalendar({ entry: entry('pokrok-raj'), services, reminder: false });
    assert.ok(!ics.includes('směsného'));
  });

  it('sídlištní ulice: kontejnery podle části, zvony na sklo jen jako text, nebezpečný odpad se stanovišti části', () => {
    const e = entry('majakovskeho-mizerov');
    const services = servicesFor(e);
    const sklo = services.find((s) => s.id === 'sklo-bd')!;
    assert.equal(sklo.status, 'info');
    assert.match(sklo.when, /sudých čtvrtcích/);
    const hazard = services.find((s) => s.id === 'nebezpecny')!;
    assert.equal(hazard.series.length, 4);
    assert.match(hazard.instructions, /Centrum \(u restaurace Centrum\)/);
    assert.doesNotMatch(hazard.instructions, /Pokrok/);
    const ics = buildCalendar({ entry: e, services, reminder: false });
    assert.ok(!ics.includes('zelených zvonů'), 'zvony na sklo se do kalendáře nedávají');
    const events = parseEvents(ics);
    assert.equal(events.filter((ev) => ev.summary.includes('nebezpečného')).length, 4);
  });

  it('Doly: nebezpečný odpad a sklo chybí, dokument o nich mlčí', () => {
    const services = servicesFor(entry('cast-doly'));
    assert.equal(services.find((s) => s.id === 'nebezpecny')?.status, 'missing');
    assert.equal(services.find((s) => s.id === 'sklo-rd')?.status, 'missing');
    assert.equal(services.find((s) => s.id === 'komunal-rd')?.status, 'ok');
  });

  it('formát: CRLF, řádky nejvýš 75 bajtů, id událostí jsou jedinečné a stálé, upomínka je volitelná', () => {
    const e = entry('mickiewiczova-hranice');
    const services = servicesFor(e).filter((s) => s.status === 'ok');
    const a = buildCalendar({ entry: e, services, reminder: true });
    const b = buildCalendar({ entry: e, services, reminder: true });
    assert.equal(a, b, 'stejný soubor při každém stažení');
    assert.ok(a.startsWith('BEGIN:VCALENDAR\r\n') && a.endsWith('END:VCALENDAR\r\n'));
    assert.ok(!/[^\r]\n/.test(a), 'jen CRLF');
    for (const line of a.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
    const uids = parseEvents(a).map((ev) => ev.uid);
    assert.equal(new Set(uids).size, uids.length);
    assert.equal((a.match(/BEGIN:VALARM/g) ?? []).length, uids.length);
    assert.equal((a.match(/TRIGGER:-PT6H/g) ?? []).length, uids.length);
    assert.ok(!buildCalendar({ entry: e, services, reminder: false }).includes('VALARM'));
  });

  it('skládání řádků nerozdělí český znak a po spojení dá původní text', () => {
    const text = 'DESCRIPTION:' + 'Žluťoučký kůň úpěl ďábelské ódy, '.repeat(9);
    const folded = foldLine(text);
    for (const line of folded.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75);
    assert.equal(folded.replace(/\r\n /g, ''), text);
  });

  it('dayMonth odmítne datum, které v roce není', () => {
    assert.throws(() => dayMonth('30.2.', YEAR));
    assert.throws(() => dayMonth('abc', YEAR));
  });
});

describe('termíny lidskou řečí: pravidlo místo výpisu dat', () => {
  const when = (id: string, service: string) => servicesFor(findEntry(id)!).find((s) => s.id === service)!.when;

  it('týdenní řady', () => {
    assert.equal(when('mickiewiczova-hranice', 'komunal-rd'), 'každé úterý celý rok');
    assert.equal(when('samoty-raj', 'komunal-rd'), 'každý čtvrtek celý rok');
    assert.equal(when('samoty-raj', 'plast-pytle'), 'každou druhou středu od 6. 1. do 22. 12.');
    assert.equal(when('mickiewiczova-hranice', 'plast-pytle'), 'každou druhou středu od 13. 1. do 29. 12.');
    assert.equal(when('majakovskeho-mizerov', 'komunal-bd'), 'každé pondělí, středu a pátek celý rok');
  });

  it('jeden den v měsíci: pravidlo a výjimky vyčtené z dat dokumentu', () => {
    // sklo A: 3. úterý, ale leden 12. (2.) a listopad 23. (4.)
    assert.equal(when('mickiewiczova-hranice', 'sklo-rd'), 'jednou měsíčně v úterý, většinou 3. úterý v měsíci, kromě 12. 1. a 23. 11.');
    // sklo B: 1. úterý, listopad 9. (2.)
    assert.equal(when('samoty-raj', 'sklo-rd'), 'jednou měsíčně v úterý, většinou 1. úterý v měsíci, kromě 9. 11.');
    // kusový odpad: Mizerov a Hranice 2. úterý, Ráj 2. nebo 3. čtvrtek, ostatní poslední čtvrtek
    assert.equal(when('mickiewiczova-hranice', 'kus'), 'jednou měsíčně v úterý, většinou 2. úterý v měsíci, kromě 19. 1. a 2. 11.');
    assert.equal(when('samoty-raj', 'kus'), 'jednou měsíčně ve čtvrtek, obvykle 2. nebo 3. čtvrtek v měsíci');
    assert.equal(when('cast-louky', 'kus'), 'jednou měsíčně ve čtvrtek, většinou poslední čtvrtek v měsíci, kromě 18. 11.');
    // papír: žádné jedno pravidlo, dvě pořadí
    assert.equal(when('mickiewiczova-hranice', 'papir-pytle'), 'jednou měsíčně ve čtvrtek, obvykle 3. nebo 4. čtvrtek v měsíci');
    assert.equal(when('samoty-raj', 'papir-pytle'), 'jednou měsíčně ve čtvrtek, obvykle 1. nebo 2. čtvrtek v měsíci');
    // kovy: 4. úterý, listopad je 5. (30. 11.)
    assert.equal(when('samoty-raj', 'kovy'), 'jednou měsíčně v úterý, většinou 4. úterý v měsíci, kromě 30. 11.');
  });

  it('bioodpad: hlavní týdenní pravidlo a pak dny mimo něj', () => {
    assert.equal(when('samoty-raj', 'bio'), 'každé pondělí od 5. 4. do 22. 11.; jinak jen 11. 1., 8. 2., 1. 3., 15. 3., 28. 3. a 6. 12.');
    assert.equal(when('mickiewiczova-hranice', 'bio'), 'každý čtvrtek od 1. 4. do 25. 11.; jinak jen 14. 1., 11. 2., 4. 3., 18. 3. a 9. 12.');
  });

  it('několik málo dní se jmenuje; pravidla se nehádají tam, kde žádné není', () => {
    assert.equal(when('samoty-raj', 'nebezpecny'), 'čtyřikrát ročně: 1. 4., 29. 6., 31. 8., 16. 11.');
    assert.equal(describeSchedule([{ start: '2027-02-03' }]), '3. 2.');
    assert.equal(describeSchedule([{ start: '2027-02-03' }, { start: '2027-02-10' }]), 'dvakrát ročně: 3. 2., 10. 2.');
    // dvanáct dní v různé dny týdne: žádné pravidlo, jen počet a data
    const scattered = Array.from({ length: 6 }, (_, i) => ({ start: `2027-0${i + 1}-1${i}` }));
    assert.match(describeSchedule(scattered), /^6 termínů v roce: /);
    // jednou měsíčně, ale pokaždé jiný týden: jen "jednou měsíčně v …"
    const irregular = ['2027-01-07', '2027-02-11', '2027-03-18', '2027-04-22', '2027-05-06', '2027-06-10'].map((start) => ({ start }));
    assert.equal(describeSchedule(irregular), 'jednou měsíčně ve čtvrtek');
  });

  it('každé N. nebo poslední: bez výjimek je to prosté pravidlo', () => {
    const everyThirdWednesday = ['2027-01-20', '2027-02-17', '2027-03-17', '2027-04-21', '2027-05-19'].map((start) => ({ start }));
    assert.equal(describeSchedule(everyThirdWednesday), 'každou 3. středu v měsíci');
    const everyLastFriday = ['2027-01-29', '2027-02-26', '2027-03-26', '2027-04-30', '2027-05-28'].map((start) => ({ start }));
    assert.equal(describeSchedule(everyLastFriday), 'každý poslední pátek v měsíci');
  });
});
