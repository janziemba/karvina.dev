import Providers from '@/app/_components/Providers';
import SiteFooter from '@/app/_components/SiteFooter';

/** What the weather page needs: the react-query client for the shared weather hooks, and the footer. */
export default function PocasiLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Providers>{children}</Providers>
      <SiteFooter />
    </>
  );
}
