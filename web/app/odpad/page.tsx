import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { SOURCES } from './_data/harmonogram';
import register from './_data/ulice-ruian.json';
import OdpadFinder from './_components/OdpadFinder';
import { buildIndex } from './_lib/ulice';

/** Svoz odpadu: the street goes in, a calendar file with the collections of 2027 comes out. */
export default function OdpadPage() {
  const { entries } = buildIndex();
  return (
    <main id="obsah" className="mx-auto w-full max-w-3xl px-4 pt-4 pb-16">
      <Link
        href="/"
        className="-ml-2 flex min-h-11 w-fit items-center gap-1 rounded-full px-2 pr-3 hover:bg-blue-50 active:bg-blue-50"
      >
        <ChevronLeft size={20} className="text-blue-600" aria-hidden="true" />
        <span className="font-sans-semibold text-base text-blue-600">karvina.dev</span>
      </Link>

      <h1 className="mt-4 font-sans-bold text-[32px] leading-9 tracking-tight text-ink">Svoz odpadu v Karviné 2027</h1>
      <p className="mt-1.5 font-sans text-base text-ink-2">
        Zadejte ulici a stáhněte si kalendář: popelnice, bioodpad, sklo, plasty, papír i sběr nebezpečného odpadu, přesně
        podle harmonogramů Technických služeb Karviná.
      </p>

      <OdpadFinder entries={entries} />

      <section aria-labelledby="zdroje" className="mt-12 border-t border-line pt-6 font-sans text-sm leading-6 text-ink-3">
        <h2 id="zdroje" className="font-sans-semibold text-base text-ink-2">
          Odkud to je
        </h2>
        <p className="mt-2">
          Termíny jsem přepsal ze tří dokumentů{' '}
          <a href="https://www.tsk.cz/" target="_blank" rel="noopener noreferrer" className="font-sans-medium text-blue-600 underline">
            TS Karviná
          </a>{' '}
          z prosince 2026:
        </p>
        <ul className="mt-1 list-disc pl-5">
          {Object.values(SOURCES).map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="font-sans-medium text-blue-600 underline">
                {source.title}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3">
          Seznam ulic a městských částí je z registru územní identifikace (RÚIAN, ČÚZK, licence CC BY 4.0, stav k{' '}
          {register.downloaded.split('-').reverse().map(Number).join('. ')}). Stránka není oficiální a TS Karviná za ni neručí: když se
          harmonogram změní, platí ten na tsk.cz.
        </p>
      </section>
    </main>
  );
}
