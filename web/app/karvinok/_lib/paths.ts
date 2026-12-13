import project from '../project';

/**
 * Addresses of the Karviňok pages. The project lives under `/karvinok` (its slug, which is also the name of the
 * `app/karvinok` folder); every link inside it is built from here, so the pages never name the prefix themselves.
 */
const BASE = `/${project.slug}`;

export const PATHS = {
  /** The list of events. */
  home: BASE,
  calendar: `${BASE}/kalendar`,
  news: `${BASE}/zpravy`,
  weather: `${BASE}/pocasi`,
  event: (slug: string) => `${BASE}/udalost/${slug}`,
} as const;
