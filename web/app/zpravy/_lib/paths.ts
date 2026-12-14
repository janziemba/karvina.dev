import project from '../project';

/**
 * Addresses of the news page. The project lives under `/zpravy` (its slug, which is also the name of the `app/zpravy`
 * folder); links and `replaceState` inside it are built from here, so the page never names the prefix itself.
 */
const BASE = `/${project.slug}`;

export const PATHS = {
  /** The list of news. */
  home: BASE,
} as const;
