'use client';

import { useActionState } from 'react';
import { Loader2 } from 'lucide-react';
import { login, type LoginState } from './actions';

/** The password screen. Same words and look as the Expo app's lock screen. */
export default function LoginForm({ next, configured }: { next: string; configured: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: '' });

  return (
    <main id="obsah" className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-7">
        <h1 className="font-sans-bold text-2xl tracking-tight text-ink">karvina.dev</h1>
        <p className="mt-1 mb-5 font-sans text-base text-ink-2">
          {configured ? 'Tato stránka je chráněná heslem. Zadejte ho.' : 'Heslo není nastaveno (chybí WEBSITE_PASSWORD).'}
        </p>

        {configured ? (
          <form action={action}>
            <input type="hidden" name="dalsi" value={next} />
            <label htmlFor="heslo" className="mb-1.5 block font-sans-semibold text-sm text-ink-2">
              Heslo
            </label>
            <input
              id="heslo"
              name="heslo"
              type="password"
              autoFocus
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              required
              className="min-h-12 w-full rounded-xl border border-field bg-surface px-3.5 py-2 font-sans text-base text-ink"
            />
            {state.error ? (
              <p role="alert" className="mt-3 font-sans-semibold text-base text-red-600">
                {state.error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={pending}
              className={`mt-4 flex min-h-12 w-full items-center justify-center rounded-xl border border-blue-600 bg-blue-500 active:bg-blue-600 ${
                pending ? 'opacity-60' : ''
              }`}
            >
              {pending ? (
                <Loader2 size={20} color="#ffffff" className="animate-spin" aria-label="Ověřuji" />
              ) : (
                <span className="font-sans-semibold text-base text-white">Vstoupit</span>
              )}
            </button>
          </form>
        ) : null}
      </div>
    </main>
  );
}
