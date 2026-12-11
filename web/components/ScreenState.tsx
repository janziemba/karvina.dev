import { Loader2 } from 'lucide-react';
import { BLUE } from '@lib/theme';

/** `what` is the plural the visitor is waiting for: "události", "zprávy", "počasí". */
export function LoadingScreen({ what = 'události' }: { what?: string }) {
  return (
    <main id="obsah" className="flex min-h-dvh flex-col items-center justify-center">
      <div role="status" aria-live="polite" className="flex flex-col items-center">
        <Loader2 size={36} color={BLUE} className="animate-spin" aria-label="Načítám" />
        <p className="mt-4 font-sans text-base text-ink-2">Načítám {what}…</p>
      </div>
    </main>
  );
}

export function LoadErrorScreen({
  onRetry,
  retrying,
  what = 'Události',
}: {
  onRetry: () => void;
  retrying: boolean;
  /** Nominative plural for the message, capitalised: "Události", "Zprávy". */
  what?: string;
}) {
  return (
    <main id="obsah" className="flex min-h-dvh flex-col items-center justify-center px-6">
      <div role="alert" aria-live="assertive">
        <p className="max-w-md text-center font-sans-medium text-base text-red-600">
          {what} se nepodařilo načíst. Zkontrolujte připojení k internetu a zkuste to znovu.
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        aria-label={`Zkusit načíst ${what.toLowerCase()} znovu`}
        className={`mt-4 min-h-11 rounded-xl border border-line-strong bg-surface px-5 active:bg-muted ${retrying ? 'opacity-60' : ''}`}
      >
        <span className="font-sans-semibold text-base text-blue-600">{retrying ? 'Načítám…' : 'Zkusit znovu'}</span>
      </button>
    </main>
  );
}
