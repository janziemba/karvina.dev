import type { ReactNode } from 'react';

/** A heading above a block of the weather page; `note` is the small grey line on its right. */
export default function WeatherSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <h2 className="min-w-0 flex-1 font-sans-bold text-xl leading-7 text-ink">{title}</h2>
        {note ? <p className="font-sans text-sm text-ink-3">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}
