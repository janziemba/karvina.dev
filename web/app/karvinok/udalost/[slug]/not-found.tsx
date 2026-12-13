import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { BLUE } from '@lib/theme';
import { PATHS } from '@/app/karvinok/_lib/paths';

export const metadata: Metadata = { title: 'Událost nenalezena – Kam v Karviné' };

export default function EventNotFound() {
  return (
    <main id="obsah" className="flex min-h-dvh flex-col items-center justify-center">
      <p role="alert" className="font-sans-semibold text-lg text-ink">
        Událost nenalezena
      </p>
      <Link href={PATHS.home} className="mt-3 flex min-h-11 items-center gap-1 px-3">
        <ChevronLeft size={20} color={BLUE} aria-hidden="true" />
        <span className="font-sans-semibold text-base text-blue-600">Zpět na seznam</span>
      </Link>
    </main>
  );
}
