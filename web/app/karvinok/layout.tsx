import type { Metadata } from 'next';
import NavTracker from './_components/NavTracker';
import Providers from './_components/Providers';

export const metadata: Metadata = {
  title: 'Kam v Karviné – akce v Karviné',
  description:
    'Kam v Karviné – přehled nadcházejících kulturních, sportovních a dalších akcí v Karviné z více zdrojů.',
  openGraph: { locale: 'cs_CZ', type: 'website', siteName: 'Kam v Karviné' },
  twitter: { card: 'summary_large_image' },
};

/** What only Karviňok's pages need: the react-query client for the shared hooks, and the count of visited pages. */
export default function KarvinokLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NavTracker />
      <Providers>{children}</Providers>
    </>
  );
}
