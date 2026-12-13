import { Umbrella } from 'lucide-react';
import type { Nowcast } from '@lib/weather';
import { INK_3 } from '@lib/theme';

/** Tall enough to show how heavy the rain is; a dry stretch only needs a thin baseline. */
const BAR_HEIGHT = 36;
const DRY_BAR_HEIGHT = 6;
/** Rain at or above this (mm in 15 minutes) fills the bar; lighter rain is drawn in proportion. */
const FULL_BAR_MM = 1.5;

/** One plain sentence about the next two hours, with the 15-minute steps drawn as small bars under it. */
export default function RainNowcast({ nowcast }: { nowcast: Nowcast }) {
  const height = nowcast.steps.some((s) => s.precipitation >= 0.1) ? BAR_HEIGHT : DRY_BAR_HEIGHT;
  return (
    <section aria-label="Déšť v příštích dvou hodinách" className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center gap-3" aria-live="polite">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted" aria-hidden="true">
          <Umbrella size={18} color={INK_3} />
        </span>
        <p className="min-w-0 flex-1 font-sans-semibold text-[17px] leading-6 text-ink">{nowcast.text}</p>
      </div>

      <div aria-hidden="true">
        <div className="mt-3 flex items-end gap-1" style={{ height }}>
          {nowcast.steps.map((s) => (
            <div
              key={s.time}
              className={`flex-1 rounded-sm ${s.precipitation >= 0.1 ? 'bg-ink-2' : 'bg-line-strong'}`}
              style={{ height: Math.max(3, Math.round(height * Math.min(1, s.precipitation / FULL_BAR_MM))) }}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between">
          <p className="font-sans text-[13px] leading-4 text-ink-3">teď</p>
          <p className="font-sans text-[13px] leading-4 text-ink-3">za 2 h</p>
        </div>
      </div>
    </section>
  );
}
