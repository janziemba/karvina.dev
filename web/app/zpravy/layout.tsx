import Providers from '@/app/_components/Providers';
import SiteFooter from '@/app/_components/SiteFooter';

/** What the news page needs: the react-query client for the shared news and briefing hooks, and the footer. */
export default function ZpravyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Providers>{children}</Providers>
      <SiteFooter />
    </>
  );
}
