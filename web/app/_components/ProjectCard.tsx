import Link from 'next/link';
import { ArrowRight, Box, CalendarDays, CloudSun, Newspaper, Trash2, type LucideIcon } from 'lucide-react';
import { projectHref, type Project, type ProjectIcon } from '@/lib/project';

/** The picture for each `icon` a project's `project.ts` can name. A new picture is one more line here (and in `ProjectIcon`). */
const ICONS: Record<ProjectIcon, LucideIcon> = {
  calendar: CalendarDays,
  newspaper: Newspaper,
  weather: CloudSun,
  cube: Box,
  trash: Trash2,
};

/**
 * One project on the front page. The whole card is the link. A project written in Next is reached through `Link`; a
 * static website is not a page of this app, so it is a plain link that loads the page from the server.
 */
export default function ProjectCard({ project }: { project: Project }) {
  const Icon = ICONS[project.icon];
  const className =
    'group flex h-full flex-col rounded-2xl border border-line bg-surface p-5 hover:border-line-strong hover:shadow-sm active:bg-muted';
  const body = (
    <>
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50">
        <Icon size={26} className="text-blue-600" aria-hidden="true" />
      </span>
      <h2 className="mt-4 font-sans-bold text-2xl tracking-tight text-ink">{project.name}</h2>
      <p className="mt-1.5 font-sans text-base text-ink-2">{project.description}</p>
      <ul className="mt-4 flex flex-wrap gap-1.5">
        {project.tags.map((tag) => (
          <li key={tag} className="rounded-full bg-muted px-2.5 py-1 font-sans-medium text-sm whitespace-nowrap text-ink-2">
            {tag}
          </li>
        ))}
      </ul>
      <span className="mt-auto flex items-center gap-1.5 pt-5 font-sans-semibold text-base text-blue-600">
        Otevřít
        <ArrowRight size={18} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </>
  );

  return project.kind === 'app' ? (
    <Link href={projectHref(project)} className={className}>
      {body}
    </Link>
  ) : (
    <a href={projectHref(project)} className={className}>
      {body}
    </a>
  );
}
