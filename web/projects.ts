import type { Project } from './lib/project';
import kam from './app/kam/project';
import zpravy from './app/zpravy/project';
import pocasi from './app/pocasi/project';
import karvina3d from './app/3d/project';
import odpad from './app/odpad/project';

/**
 * The projects of karvina.dev, in the order the front page shows them. To add one, see "Jak přidat projekt" in the
 * README.md at the repo root; in short: a folder `app/<slug>/` with a `project.ts` like the others, and a line here.
 *
 * Relative imports only: `next.config.ts` imports this file, and it runs outside the bundler.
 */
export const PROJECTS: Project[] = [kam, zpravy, pocasi, karvina3d, odpad];
