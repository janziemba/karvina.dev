import type { Metadata } from 'next';
import SiteFooter from '@/app/_components/SiteFooter';

export const metadata: Metadata = {
  title: 'Svoz odpadu v Karviné 2027: kalendář podle ulice',
  description:
    'Zadejte ulici v Karviné a přidejte si do kalendáře termíny svozu bioodpadu, skla, plastů, papíru, směsného a nebezpečného odpadu na rok 2027.',
  openGraph: { locale: 'cs_CZ', type: 'website', siteName: 'karvina.dev' },
  twitter: { card: 'summary_large_image' },
};

/** Svoz odpadu is a small page: no providers, only the footer the other public pages have. */
export default function OdpadLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
