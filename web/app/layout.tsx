import type { Metadata, Viewport } from 'next';
import { Figtree } from 'next/font/google';
import NavTracker from '@/components/NavTracker';
import Providers from '@/components/Providers';
import { siteIsPublic } from '@/lib/siteGate';
import './globals.css';

// Figtree with the Czech diacritics (latin-ext). One variable font file per weight is not needed here: the browser
// picks the weight, which the `font-sans-*` utilities in globals.css set.
const figtree = Figtree({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-figtree',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Kam v Karviné – akce v Karviné',
  description:
    'Kam v Karviné – přehled nadcházejících kulturních, sportovních a dalších akcí v Karviné z více zdrojů.',
  openGraph: { locale: 'cs_CZ', type: 'website', siteName: 'Kam v Karviné' },
  twitter: { card: 'summary_large_image' },
  // Belt and braces next to the gate's X-Robots-Tag header; read at build time like robots.ts.
  robots: siteIsPublic() ? undefined : { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="cs" className={figtree.variable}>
      <body className="bg-canvas font-sans text-ink antialiased">
        <a href="#obsah" className="skip-link">
          Přeskočit na obsah
        </a>
        <NavTracker />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
