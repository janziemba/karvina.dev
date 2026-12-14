import type { Project } from '../../lib/project';

/** Zprávy z Karviné, local news from several sources, with the morning briefing. Behind the password. Pages are in this folder. */
const zpravy: Project = {
  slug: 'zpravy',
  kind: 'app',
  name: 'Zprávy z Karviné',
  description: 'Zprávy z Karviné a okolí z místních zdrojů, s filtry a ranním přehledem.',
  tags: ['Zprávy', 'Ranní přehled', 'Za heslem'],
  icon: 'newspaper',

  // The only address behind the password: the news sources allow personal, non-commercial use only. Everything else on
  // the site is public. (The morning briefing is made from the news, so its button is on this page only.)
  passwordPaths: ['/zpravy'],

  // The news used to be a page of Karviňok. The destination is behind the password, which the visitor meets there.
  redirects: [{ source: '/karvinok/zpravy', destination: '/zpravy', permanent: false }],
};

export default zpravy;
