import type { Project } from '../../lib/project';

/** Svoz odpadu v Karviné: ulice → kalendář svozů na rok 2027. Stránky jsou v téhle složce, popis je v README.md. */
const odpad: Project = {
  slug: 'odpad',
  kind: 'app',
  name: 'Svoz odpadu',
  description: 'Zadejte ulici a přidejte si do kalendáře, kdy se u vás v roce 2027 sváží bioodpad, sklo, plasty, papír a další odpad.',
  tags: ['Kalendář', 'Odpad', '2027'],
  icon: 'trash',
};

export default odpad;
