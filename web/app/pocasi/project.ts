import type { Project } from '../../lib/project';

/** Počasí v Karviné: forecast, rain radar, air quality and the warnings of the weather service. Pages are in this folder. */
const pocasi: Project = {
  slug: 'pocasi',
  kind: 'app',
  name: 'Počasí v Karviné',
  description: 'Počasí v Karviné: teď, déšť v příštích dvou hodinách, předpověď po hodinách i na týden, radar a kvalita ovzduší.',
  tags: ['Počasí', 'Radar', 'Výstrahy'],
  icon: 'weather',

  // The weather used to be a page of Karviňok.
  redirects: [{ source: '/karvinok/pocasi', destination: '/pocasi', permanent: false }],
};

export default pocasi;
