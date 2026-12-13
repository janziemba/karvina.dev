'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { BLUE } from '@lib/theme';
import { PATHS } from '@/app/karvinok/_lib/paths';
import { canGoBackInApp } from './NavTracker';

/**
 * "Back to the list". A plain link to `/` (works without JavaScript, in a new tab and when a shared link was
 * opened directly); when the visitor came from the list inside the app it goes back instead, so the list is as
 * it was (same scroll position, same loaded days).
 */
export default function BackLink() {
  const router = useRouter();
  return (
    <Link
      href={PATHS.home}
      aria-label="Zpět na seznam událostí"
      onClick={(e) => {
        const modified = e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
        if (!modified && canGoBackInApp()) {
          e.preventDefault();
          router.back();
        }
      }}
      className="flex min-h-11 w-fit items-center gap-1 rounded-full px-2 pr-3 hover:bg-blue-50 active:bg-blue-50"
    >
      <ChevronLeft size={20} color={BLUE} aria-hidden="true" />
      <span className="font-sans-semibold text-base text-blue-600">Zpět na seznam</span>
    </Link>
  );
}
