'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Info } from 'lucide-react';
import { czDate, expandAll, nextDay } from '../_lib/dates';
import { entryLabel, sameNameEntries, siblingLabel, type StreetEntry } from '../_lib/hledani';
import {
  dayCount,
  defaultHousing,
  servicesFor,
  servicesForHousing,
  type Housing,
  type Service,
  type ServiceId,
} from '../_lib/sluzby';
import { PARTS } from '../_data/harmonogram';
import StreetCombobox from './StreetCombobox';

const HOUSING: { id: Housing; label: string }[] = [
  { id: 'rd', label: 'Rodinný dům' },
  { id: 'bd', label: 'Bytový dům, sídliště' },
];

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * The page's one interactive part: the street field, what the documents say about the street, the choice of kinds of
 * waste and the button that gives the calendar file. The chosen street is kept in the address (`?ulice=…`) so the page
 * can be bookmarked or shared.
 */
export default function OdpadFinder({ entries }: { entries: StreetEntry[] }) {
  const [entry, setEntry] = useState<StreetEntry | null>(null);
  const [housing, setHousing] = useState<Housing>('rd');
  // what the visitor changed from the defaults: true = ticked, false = unticked
  const [overrides, setOverrides] = useState<Partial<Record<ServiceId, boolean>>>({});
  const [reminder, setReminder] = useState(true);
  // today is only known in the browser; null until then (so the server and the first render agree)
  const [today, setToday] = useState<string | null>(null);

  useEffect(() => {
    setToday(todayIso());
    const id = new URLSearchParams(window.location.search).get('ulice');
    const fromUrl = entries.find((e) => e.id === id);
    if (fromUrl) choose(fromUrl, false);
    // read once, when the page opens
  }, []);

  function choose(next: StreetEntry, updateUrl = true) {
    setEntry(next);
    setHousing(defaultHousing(next));
    setOverrides({});
    if (updateUrl) window.history.replaceState(null, '', `?ulice=${next.id}`);
  }

  const services = useMemo(() => (entry ? servicesFor(entry) : []), [entry]);
  const visible = useMemo(() => servicesForHousing(services, housing), [services, housing]);
  const isOn = (s: Service) => s.status === 'ok' && (overrides[s.id] ?? s.defaultOn);
  const chosen = visible.filter(isOn);
  const siblings = entry ? sameNameEntries(entries, entry) : [];

  const href = entry
    ? `/odpad/kalendar.ics?${new URLSearchParams({
        ulice: entry.id,
        sluzby: chosen.map((s) => s.id).join(','),
        ...(reminder ? { pripomenout: '1' } : {}),
      })}`
    : '';

  return (
    <div className="mt-8">
      <StreetCombobox entries={entries} selected={entry} onSelect={(e) => choose(e)} />

      {!entry && (
        <p className="mt-3 font-sans text-sm text-ink-3">
          Funguje pro celou Karvinou. Rodinné domy mají vlastní termíny pro každou ulici, na sídlištích se kontejnery vyvážejí podle
          městské části.
        </p>
      )}

      {entry && (
        <div className="mt-6">
          <h2 className="font-sans-bold text-2xl tracking-tight text-ink">{entryLabel(entry)}</h2>

          {siblings.length > 0 && (
            <p className="mt-2 rounded-xl bg-blue-50 px-4 py-3 font-sans text-sm text-ink-2">
              Ulice {entry.name} je i tady:{' '}
              {siblings.map((s, i) => (
                <span key={s.id}>
                  {i > 0 && (i === siblings.length - 1 ? ' a ' : ', ')}
                  <button type="button" onClick={() => choose(s)} className="font-sans-semibold text-blue-600 underline">
                    {siblingLabel(s)}
                    {s.part === entry.part && !s.segment ? ' (zbytek ulice)' : ''}
                  </button>
                </span>
              ))}
              . Termíny tam jsou jiné, zkontrolujte, že máte správné místo.
            </p>
          )}

          {entry.kind === 'part' && (
            <p className="mt-2 rounded-xl bg-blue-50 px-4 py-3 font-sans text-sm text-ink-2">
              Vybrali jste celou část, ne ulici. Termíny pro rodinné domy se mezi ulicemi liší (jeden den pro všechny je jen v Dolech a
              Loukách), takže u nich uvidíte jen to, co je pro část společné. Najděte svou ulici pro přesný rozpis.
            </p>
          )}

          <fieldset className="mt-6">
            <legend className="font-sans-semibold text-base text-ink">Bydlím v</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
              {HOUSING.map((h) => (
                <label
                  key={h.id}
                  className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-3 text-center font-sans-semibold text-base has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-600 ${
                    housing === h.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-2'
                  }`}
                >
                  <input
                    type="radio"
                    name="bydleni"
                    value={h.id}
                    checked={housing === h.id}
                    onChange={() => {
                      setHousing(h.id);
                      setOverrides({});
                    }}
                    className="sr-only"
                  />
                  {h.label}
                </label>
              ))}
            </div>
            <p className="mt-1.5 font-sans text-sm text-ink-3">
              {defaultHousing(entry) === 'rd'
                ? 'Ulice je v seznamech pro rodinné domy, proto jsme předvolili rodinný dům.'
                : 'Ulice není v seznamech pro rodinné domy (pravděpodobně sídliště), proto jsme předvolili bytový dům.'}
            </p>
          </fieldset>

          <fieldset className="mt-6">
            <legend className="font-sans-semibold text-base text-ink">Co přidat do kalendáře</legend>
            <ul className="mt-2 flex flex-col gap-2">
              {visible.map((s) => (
                <ServiceRow
                  key={s.id}
                  service={s}
                  checked={isOn(s)}
                  today={today}
                  onChange={(on) => setOverrides((o) => ({ ...o, [s.id]: on }))}
                />
              ))}
            </ul>
          </fieldset>

          <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-3 font-sans text-base text-ink">
            <input
              type="checkbox"
              checked={reminder}
              onChange={(e) => setReminder(e.target.checked)}
              className="size-5 accent-blue-600"
            />
            Připomenout večer před svozem (v 18:00)
          </label>

          <div className="sticky bottom-0 z-10 -mx-4 mt-3 border-t border-line bg-canvas/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
            {chosen.length > 0 ? (
              <a
                href={href}
                className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border border-green-700 bg-linear-to-b from-green-600 to-green-700 px-5 py-2 text-center active:opacity-90"
              >
                <CalendarPlus size={20} color="#ffffff" aria-hidden="true" />
                <span className="font-sans-semibold text-lg text-white">Přidat do kalendáře</span>
              </a>
            ) : (
              <p className="rounded-xl bg-muted px-4 py-3 text-center font-sans text-base text-ink-2">
                Zaškrtněte aspoň jeden druh odpadu.
              </p>
            )}
            {chosen.length > 0 && (
              <p className="mt-2 text-center font-sans text-sm text-ink-3">
                {chosen.length} {plural(chosen.length, 'druh odpadu', 'druhy odpadu', 'druhů odpadu')}, dohromady{' '}
                {dayCount(chosen)} {plural(dayCount(chosen), 'den svozu', 'dny svozu', 'dnů svozu')} v roce 2027
              </p>
            )}
          </div>

          <details className="mt-5 rounded-xl border border-line bg-surface px-4 py-3">
            <summary className="cursor-pointer font-sans-semibold text-base text-ink">Co se stane po kliknutí</summary>
            <div className="mt-2 font-sans text-sm leading-6 text-ink-2">
              <p>
                Stáhne se soubor .ics, ve kterém jsou svozy jako celodenní události (pravidelné jako jedna opakující se událost, např.
                „každé úterý“) a nic vám neblokují. Soubor otevřete:
              </p>
              <ul className="mt-1 list-disc pl-5">
                <li>iPhone, iPad, Mac: otevře se Kalendář, potvrďte „Přidat vše“.</li>
                <li>Google Kalendář (počítač): Nastavení → Importovat a exportovat → vyberte soubor.</li>
                <li>Outlook: Soubor → Otevřít a exportovat → Importovat.</li>
              </ul>
              <p className="mt-1">
                Události mají stálé označení, takže při opakovaném stažení se obvykle přepíšou, ne zdvojí (záleží na aplikaci). Nepotřebné smažete v kalendáři podle názvu.
              </p>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}

function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  return n >= 2 && n <= 4 ? few : many;
}

function ServiceRow({
  service,
  checked,
  today,
  onChange,
}: {
  service: Service;
  checked: boolean;
  today: string | null;
  onChange: (on: boolean) => void;
}) {
  const selectable = service.status === 'ok';
  const next = today && selectable ? nextDay(service.series, today) : null;
  const all = selectable ? expandAll(service.series) : [];
  // a plain "every Tuesday" needs no list of 52 dates; a list of dates, every second week and the like do
  const plainWeekly = service.series.length === 1 && !!service.series[0].until && !service.series[0].everyWeeks;
  const seriesNotes = [...new Set(service.series.map((x) => x.note).filter((n): n is string => !!n))];
  return (
    <li className={`rounded-xl border bg-surface ${selectable ? 'border-line' : 'border-line bg-muted/60'}`}>
      <label className={`flex gap-3 px-4 py-3 ${selectable ? 'cursor-pointer' : ''}`}>
        <input
          type="checkbox"
          checked={checked}
          disabled={!selectable}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-1 size-5 shrink-0 accent-blue-600"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2">
            <span className="mt-1.5 size-3 shrink-0 rounded-full" style={{ backgroundColor: service.color }} aria-hidden="true" />
            <span className={`font-sans-semibold text-base ${selectable ? 'text-ink' : 'text-ink-2'}`}>{service.title}</span>
          </span>
          {service.status !== 'missing' && (
            <span className="mt-0.5 block font-sans text-base text-ink-2">
              {capitalize(service.when)}
              {next && <span className="text-ink-3"> · nejbližší {czDate(next)}</span>}
            </span>
          )}
          {[service.note, ...seriesNotes.map((n) => `${n}.`)].filter(Boolean).map((text) => (
            <span key={text} className="mt-1 flex items-start gap-1.5 font-sans text-sm text-ink-3">
              <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{text}</span>
            </span>
          ))}
        </span>
      </label>
      {selectable && (service.extra || (all.length > 1 && !plainWeekly)) && (
        <details className="px-4 pb-3 pl-12">
          <summary className="cursor-pointer font-sans-medium text-sm text-blue-600">
            {service.extra ? 'Stanoviště a termíny' : `Všechny termíny (${all.length})`}
          </summary>
          {service.extra && <p className="mt-1 font-sans text-sm leading-6 whitespace-pre-line text-ink-2">{service.extra}</p>}
          <p className="mt-1 font-sans text-sm leading-6 text-ink-2">{all.map((d) => czDate(d)).join(', ')}</p>
        </details>
      )}
    </li>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
