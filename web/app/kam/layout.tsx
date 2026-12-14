import type { Metadata } from 'next';
import SiteFooter from '@/app/_components/SiteFooter';
import NavTracker from './_components/NavTracker';

export const metadata: Metadata = {
  title: 'Kam v Karviné – akce v Karviné',
  description:
    'Kam v Karviné – přehled nadcházejících kulturních, sportovních a dalších akcí v Karviné z více zdrojů.',
  openGraph: { locale: 'cs_CZ', type: 'website', siteName: 'Kam v Karviné' },
  twitter: { card: 'summary_large_image' },
};

/**
 * What only the events' pages need: the count of visited pages (for the back link) and the footer. No react-query client:
 * the events are fetched on the server and nothing here calls the shared hooks (the news and the weather do, and have it).
 */
export default function KamLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NavTracker />
      {children}
      <SiteFooter />
    </>
  );
}
