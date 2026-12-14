import { Suspense } from 'react';
import type { Metadata } from 'next';
import { fetchNews, fetchZpravodaj } from '@lib/news';
import { PAGE_SIZE } from '@/app/karvinok/_lib/newsModel';
import NewsScreen, { NewsStatic } from '@/app/karvinok/_components/NewsScreen';

export const metadata: Metadata = {
  title: 'Zprávy z Karviné – Kam v Karviné',
  description:
    'Aktuální zprávy z Karviné a okolí z Karvinského a havířovského deníku a z webu města. Odkazy vedou na původní články.',
  // Behind the password (project.ts); belt and braces next to the gate's X-Robots-Tag header.
  robots: { index: false, follow: false },
};

// The news are scraped hourly: the page is rendered at most every five minutes.
export const revalidate = 300;

export default async function NewsPage() {
  const news = await fetchNews();
  // Not needed to show the page: if it cannot be fetched the section is simply absent, as in the Expo app.
  const issues = await fetchZpravodaj().catch(() => []);
  const lastUpdated = news.reduce((latest, n) => (n.updatedAt > latest ? n.updatedAt : latest), '');

  // The filters are in the URL and a cached page cannot read them, so the HTML holds the unfiltered newest articles;
  // the browser then draws the real screen from `news`.
  const inScope = news.filter((n) => n.scope === 'karvina');
  return (
    <Suspense fallback={<NewsStatic news={inScope.slice(0, PAGE_SIZE)} issues={issues} lastUpdated={lastUpdated} />}>
      <NewsScreen news={news} issues={issues} lastUpdated={lastUpdated} />
    </Suspense>
  );
}
