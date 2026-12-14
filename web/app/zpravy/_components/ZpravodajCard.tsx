import { FileText } from 'lucide-react';
import type { NewsItem } from '@lib/news';
import { zpravodajIssueTitle } from '@lib/zpravodaj';
import { INK_3 } from '@lib/theme';
import Badge from '@/app/_components/Badge';
import Poster from '@/app/_components/Poster';

/** An A4 page: the cover is shown whole in a portrait frame (the picture shrinks to fit when it is the city's landscape photo). */
const COVER_ASPECT = 210 / 297;

/** One issue of Karvinský zpravodaj: cover, name, date and the headlines on its cover. It opens the issue's PDF, not a web page. */
export default function ZpravodajCard({ issue }: { issue: NewsItem }) {
  const date = new Date(issue.publishedAt).toLocaleDateString('cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'Europe/Prague',
  });
  // The visible title leaves out "Karvinský zpravodaj" (the section says it), but a link read out on its own keeps it.
  const label = `${issue.title}, vyšlo ${date}, PDF`;
  // The headlines printed on the cover, one per line (see server/news/zpravodajPdf.ts); none when they could not be read.
  const headlines = issue.summary?.split('\n').filter(Boolean) ?? [];

  return (
    <a
      href={issue.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="flex min-h-30 flex-1 overflow-hidden rounded-2xl border border-line bg-surface hover:border-blue-200 active:bg-blue-50"
    >
      <Poster
        uri={issue.imageUrl}
        fallback={<FileText size={28} color={INK_3} aria-hidden="true" />}
        // The hairline marks the frame: a cover is a white page and would otherwise melt into the white card.
        // `self-start` keeps the cover's own height when the text beside it is taller, instead of stretching the frame.
        className="w-28 self-start border-r border-line sm:w-40"
        minAspect={COVER_ASPECT}
        maxAspect={COVER_ASPECT}
        aria-hidden
      />

      <div className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3" aria-hidden="true">
        <p className="font-sans text-sm text-ink-3">{date}</p>
        <p className="mt-1 line-clamp-3 font-sans-semibold text-[17px] leading-5.5 text-ink">
          {zpravodajIssueTitle(issue.title)}
        </p>
        {headlines.length ? (
          <ul className="mt-1.5 flex flex-col gap-1">
            {headlines.map((headline) => (
              <li key={headline} className="flex gap-2">
                <span className="font-sans text-[15px] leading-5 text-ink-3">•</span>
                <span className="line-clamp-2 min-w-0 flex-1 font-sans text-[15px] leading-5 text-ink-2">{headline}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-2.5 flex">
          <Badge icon={FileText} label="PDF" />
        </div>
      </div>
    </a>
  );
}
