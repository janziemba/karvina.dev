import type { Project } from '../../lib/project';

/** Kam v Karviné, the guide to events in the city (list, calendar, event page). Pages are in this folder. */
const kam: Project = {
  slug: 'kam',
  kind: 'app',
  name: 'Kam v Karviné',
  description: 'Akce z celé Karviné na jednom místě: seznam po dnech nebo kalendář, s filtry a přidáním do kalendáře.',
  tags: ['Akce', 'Seznam', 'Kalendář'],
  icon: 'calendar',

  // The project was called Karviňok and lived under /karvinok; before that it was the whole site and these were its
  // addresses. Temporary redirects (not permanent), so that browsers do not hold on to them if an address changes again.
  // Query values (filters, month) are passed on by Next. Each address is spelled out (no `/karvinok/:path*`), so that
  // none of them depends on the order of the projects: `/karvinok/zpravy` and `/karvinok/pocasi` now belong to the
  // news and weather projects, which redirect them themselves. `/` with a filter is a shared link to a filtered list;
  // `/` alone is the front page.
  redirects: [
    { source: '/karvinok', destination: '/kam', permanent: false },
    { source: '/karvinok/kalendar', destination: '/kam/kalendar', permanent: false },
    { source: '/karvinok/udalost/:slug', destination: '/kam/udalost/:slug', permanent: false },
    { source: '/kalendar', destination: '/kam/kalendar', permanent: false },
    { source: '/udalost/:slug', destination: '/kam/udalost/:slug', permanent: false },
    ...['hledat', 'kategorie', 'cilovka', 'datum'].map((key) => ({
      source: '/',
      has: [{ type: 'query' as const, key }],
      destination: '/kam',
      permanent: false,
    })),
  ],
};

export default kam;
