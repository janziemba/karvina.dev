import type { Project } from '../../lib/project';

/** Karviňok, the events guide "Kam v Karviné" (events, news, weather). Pages are in this folder. */
const karvinok: Project = {
  slug: 'karvinok',
  kind: 'app',
  name: 'Karviňok',
  description: 'Kam v Karviné: akce z celého města na jednom místě, k tomu zprávy z Karviné a počasí.',
  tags: ['Akce', 'Zprávy', 'Počasí', 'Ranní přehled'],
  icon: 'calendar',

  // The news page is the only part behind the password: its sources allow personal, non-commercial use only. Events and
  // weather are public. (The morning briefing is made from the news, so its button is on this page only.)
  passwordPaths: ['/karvinok/zpravy'],

  // Until the projects got their own folders, Karviňok was the whole site: these were its addresses. Temporary
  // redirects (not permanent), so that browsers do not hold on to them if the address changes again. Query values
  // (filters, month) are passed on by Next. `/` with a filter is a shared link to a filtered list; `/` alone is the
  // front page now.
  redirects: [
    { source: '/kalendar', destination: '/karvinok/kalendar', permanent: false },
    { source: '/zpravy', destination: '/karvinok/zpravy', permanent: false },
    { source: '/pocasi', destination: '/karvinok/pocasi', permanent: false },
    { source: '/udalost/:slug', destination: '/karvinok/udalost/:slug', permanent: false },
    ...['hledat', 'kategorie', 'cilovka', 'datum'].map((key) => ({
      source: '/',
      has: [{ type: 'query' as const, key }],
      destination: '/karvinok',
      permanent: false,
    })),
  ],
};

export default karvinok;
