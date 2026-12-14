import project from '../project';

/**
 * Addresses of the Kam v Karviné pages. The project lives under `/kam` (its slug, which is also the name of the
 * `app/kam` folder); every link inside it is built from here, so the pages never name the prefix themselves.
 */
const BASE = `/${project.slug}`;

export const PATHS = {
  /** The list of events. */
  home: BASE,
  calendar: `${BASE}/kalendar`,
  event: (slug: string) => `${BASE}/udalost/${slug}`,
} as const;
