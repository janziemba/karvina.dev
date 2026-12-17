import type { Project } from '../../lib/project';

/**
 * Karviná 3D, the 3D map and game of the city. Not written in Next: a finished static website (Three.js, no React) that
 * lives in `public/3d` (Next serves only `public/` as files, so it cannot sit in this folder) and is copied there by
 * `update.mjs`. Everything else about it is here: this file, the two scripts and README.md.
 *
 * `next.config.ts` serves `/3d` from `public/3d/index.html` for every static project and adds the rules below.
 */
const karvina3d: Project = {
  slug: '3d',
  kind: 'static',
  name: 'Karviná 3D',
  description: 'Karviná ve 3D: mapa města s budovami, autobusy a vlaky podle jízdního řádu, a hra.',
  tags: ['3D mapa', 'Doprava', 'Hra'],
  icon: 'cube',

  // Phones get the façade pictures at most 1024 px wide (public/3d-lite, made by make-lite.mjs). The page loads all 50 of
  // them as uncompressed textures, about 0.9 GB of GPU memory, and a Safari tab on an iPhone is killed by iOS well before
  // that (no error, "A problem repeatedly occurred"). A rewrite before the files are looked up, by User-Agent, leaves the
  // page's own code and URLs as they are. (An iPad that asks for the desktop site gets the full-size ones.)
  // An iPhone or iPod gets them at most 512 px wide (public/3d-lite-512, about 74 MB of GPU memory instead of 297 MB; an older iPhone with 2 GB
  // of memory died with the 1024 px ones as well). The first rule that matches wins, so it comes before the general one for phones.
  rewritesBeforeFiles: [
    {
      source: '/3d/tex/facade/:file',
      has: [{ type: 'header', key: 'user-agent', value: '.*(iPhone|iPod).*' }],
      destination: '/3d-lite-512/tex/facade/:file',
    },
    {
      source: '/3d/tex/facade/:file',
      has: [{ type: 'header', key: 'user-agent', value: '.*(Android|Mobile).*' }],
      destination: '/3d-lite/tex/facade/:file',
    },
  ],

  // The page, scripts and data are checked on every visit (a 304 when unchanged), so that an update never mixes new
  // scripts with old data; the figures (240 MB, they do not change) are kept for a week.
  headers: [
    // the same URL answers differently for phones, so a shared cache must not mix the two
    { source: '/3d/tex/facade/:file', headers: [{ key: 'Vary', value: 'User-Agent' }] },
    { source: '/3d', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    // (not live/: those are API answers with their own Cache-Control, see live/closures/route.ts)
    { source: '/3d/:path((?!humans/|live/).*)', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    { source: '/3d/humans/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }] },
  ],
};

export default karvina3d;
