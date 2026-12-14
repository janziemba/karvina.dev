import type { NextConfig } from 'next';

/**
 * One project of the karvina.dev site: what the front page (`/`) shows as a card, and, for a ready-made static
 * website, the pieces of `next.config.ts` it needs. The list of projects is `web/projects.ts`.
 *
 * Imported by `next.config.ts`, which runs outside the bundler: this file and every project's `project.ts` must
 * therefore use relative imports only (no `@/…` alias) and no React.
 */

type Rewrites = Exclude<Awaited<ReturnType<NonNullable<NextConfig['rewrites']>>>, unknown[]>;
export type Rewrite = NonNullable<Rewrites['beforeFiles']>[number];
export type HeaderRule = Awaited<ReturnType<NonNullable<NextConfig['headers']>>>[number];
export type Redirect = Awaited<ReturnType<NonNullable<NextConfig['redirects']>>>[number];

/** Icons the front page can draw; the picture for each name is in `app/_components/ProjectCard.tsx`. */
export type ProjectIcon = 'calendar' | 'newspaper' | 'weather' | 'cube' | 'trash';

export type Project = {
  /** The project's address, karvina.dev/<slug>, and the name of its folder in `app/` (and in `public/`, for static ones). */
  slug: string;
  /** `app`: pages written in Next, in `app/<slug>/`. `static`: a finished website in `public/<slug>/` (with an `index.html`). */
  kind: 'app' | 'static';
  /** Title of the card. */
  name: string;
  /** One or two sentences under it. */
  description: string;
  /** Short labels at the bottom of the card. */
  tags: string[];
  icon: ProjectIcon;
  /**
   * Addresses that need the site password (see lib/siteGate.ts); everything else of the project is public. Matched as the
   * beginning of the address, so `/zpravy` also covers whatever is below it. Leave it out for a fully public project.
   */
  passwordPaths?: string[];
  /** Old addresses of this project's pages, for links that were shared before it got its own folder. */
  redirects?: Redirect[];
  /**
   * Static sites only. `/<slug>` is already served from `public/<slug>/index.html` for every static project, and
   * these add to that (rewrites that run before files are looked up, e.g. a different file for phones).
   */
  rewritesBeforeFiles?: Rewrite[];
  /** Static sites only: response headers (caching). Without them the files get Next's default for `public/`. */
  headers?: HeaderRule[];
};

/** Where the project is on the site. */
export function projectHref(project: Pick<Project, 'slug'>): string {
  return `/${project.slug}`;
}
