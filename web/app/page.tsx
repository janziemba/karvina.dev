import { PROJECTS } from '@/projects';
import ProjectCard from './_components/ProjectCard';
import SiteFooter from './_components/SiteFooter';

/** The front page of karvina.dev: one card for each project in `projects.ts`. */
export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <main id="obsah" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-10 pb-16">
        <h1 className="font-sans-bold text-[32px] leading-9 tracking-tight text-ink">karvina.dev</h1>
        <p className="mt-1.5 font-sans text-base text-ink-2">Projekty o Karviné. Vyberte, co chcete otevřít.</p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {PROJECTS.map((project) => (
            <li key={project.slug}>
              <ProjectCard project={project} />
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </div>
  );
}
