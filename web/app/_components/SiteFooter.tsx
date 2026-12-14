const LINKEDIN_URL = 'https://www.linkedin.com/in/janziemba/';
const RUBANI_URL = 'https://rubani.cz';
const GITHUB_URL = 'https://github.com/janziemba/karvina.dev';

const linkClass = 'font-sans-medium text-blue-600 underline';

/**
 * The footer of the public pages (the front page and the project pages): what the site is for, where it was made, who made it,
 * and where to contribute (the project is open source on GitHub).
 * Not on the login page (a centered card that would scroll for no reason) nor on `/3d` (a finished static website that
 * is not rendered by this app).
 */
export default function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 font-sans text-sm leading-6 text-ink-3">
        <p>
          Web vznikl v karvinském coworkingu{' '}
          <a href={RUBANI_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            Rubání
          </a>{' '}
          a jeho cílem je zlepšit život v Karviné pomocí vibecodingu.
        </p>
        <p className="mt-1">
          Autor:{' '}
          <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            Jan Ziemba na LinkedInu
          </a>
        </p>
        <p className="mt-1">
          Celý projekt je open-source. Kdokoliv se může připojit, pomoci nám a vytvořit pull request na{' '}
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            GitHubu
          </a>
          .
        </p>
      </div>
    </footer>
  );
}
