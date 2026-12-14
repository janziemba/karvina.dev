import { MapPin, Newspaper } from 'lucide-react';
import { formatNewsAge, type NewsItem } from '@lib/news';
import { newsCategoryLabel } from '@lib/newsCategory';
import { newsCategoryIcon } from '@lib/newsCategoryIcon';
import { INK_3 } from '@lib/theme';
import Badge from '@/app/_components/Badge';
import Poster from '@/app/_components/Poster';

/** One article: image, publisher and age, headline, perex. Opens the publisher's page in a new tab. */
export default function NewsCard({ item }: { item: NewsItem }) {
  const age = formatNewsAge(item.publishedAt);
  const nearby = item.scope === 'okoli';
  const topic = newsCategoryLabel(item.category);
  const label = [item.title, item.sourceLabel, age, topic, nearby ? 'z okolí' : ''].filter(Boolean).join(', ');

  return (
    // A plain anchor: the Expo version needed `hrefAttrs` (missing from its typings) to get target/rel through Pressable.
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="flex min-h-30 flex-1 overflow-hidden rounded-2xl border border-line bg-surface hover:border-blue-200 active:bg-blue-50"
    >
      <Poster
        uri={item.imageUrl}
        fallback={<Newspaper size={28} color={INK_3} aria-hidden="true" />}
        className="w-28 sm:w-40"
        aria-hidden
      />

      <div className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3" aria-hidden="true">
        <p className="line-clamp-2 font-sans text-sm text-ink-3">
          <span className="font-sans-semibold text-blue-600">{item.sourceLabel}</span>
          {age ? ` · ${age}` : ''}
        </p>
        <p className="mt-1 line-clamp-3 font-sans-semibold text-[17px] leading-5.5 text-ink">{item.title}</p>
        {item.summary ? (
          <p className="mt-1.5 line-clamp-2 font-sans text-[15px] leading-5 text-ink-2">{item.summary}</p>
        ) : null}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <Badge icon={newsCategoryIcon(item.category)} label={topic} />
          {nearby ? <Badge icon={MapPin} label="Okolí" tone="green" /> : null}
        </div>
      </div>
    </a>
  );
}
