'use client';

/**
 * Shown when a page's data cannot be fetched (the database is down). A server error's own message is hidden in
 * production, so the text is fixed. The button uses `retry`, which fetches the page's data from the server again.
 * Each project's `error.tsx` is a one-line re-export of this (an error boundary has to sit in the project's own folder).
 */
export default function PageError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main id="obsah" className="flex min-h-dvh flex-col items-center justify-center px-6">
      <p role="alert" className="max-w-md text-center font-sans-medium text-base text-red-600">
        Stránku se nepodařilo načíst. Zkontrolujte připojení k internetu a zkuste to znovu.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        aria-label="Zkusit načíst stránku znovu"
        className="mt-4 min-h-11 rounded-xl border border-line-strong bg-surface px-5 active:bg-muted"
      >
        <span className="font-sans-semibold text-base text-blue-600">Zkusit znovu</span>
      </button>
    </main>
  );
}
