import { Pressable, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { MapPin, Newspaper } from 'lucide-react-native';
import { formatNewsAge, type NewsItem } from '@/lib/news';
import { newsCategoryLabel } from '@/lib/newsCategory';
import { newsCategoryIcon } from '@/lib/newsCategoryIcon';
import Badge from './Badge';
import Poster from './Poster';

export const HIDDEN_FROM_READERS = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * Opens the anchor in a new tab on the web. With `asChild`, `target`/`rel` never reach the DOM through
 * `Pressable`; `hrefAttrs` does, but it is missing from the typings.
 */
export const EXTERNAL_LINK = { hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object;

/** One article: image, publisher and age, headline, perex. Opens the publisher's page in a new tab. */
export default function NewsCard({ item }: { item: NewsItem }) {
  const age = formatNewsAge(item.publishedAt);
  const nearby = item.scope === 'okoli';
  const topic = newsCategoryLabel(item.category);
  const label = [item.title, item.sourceLabel, age, topic, nearby ? 'z okolí' : ''].filter(Boolean).join(', ');

  return (
    <Link
      href={item.url as never}
      {...EXTERNAL_LINK}
      asChild
      accessibilityLabel={label}
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        className="min-h-30 flex-1 flex-row overflow-hidden rounded-2xl border border-line bg-surface hover:border-blue-200 active:bg-blue-50"
      >
        <Poster uri={item.imageUrl} fallbackIcon={Newspaper} className="w-28 sm:w-40" {...HIDDEN_FROM_READERS} />

        <View className="flex-1 justify-center px-4 py-3" {...HIDDEN_FROM_READERS}>
          <Text className="font-sans text-sm text-ink-3" numberOfLines={2}>
            <Text className="font-sans-semibold text-blue-600">{item.sourceLabel}</Text>
            {age ? ` · ${age}` : ''}
          </Text>
          <Text className="mt-1 font-sans-semibold text-[17px] leading-5.5 text-ink" numberOfLines={3}>
            {item.title}
          </Text>
          {item.summary ? (
            <Text className="mt-1.5 font-sans text-[15px] leading-5 text-ink-2" numberOfLines={2}>
              {item.summary}
            </Text>
          ) : null}
          <View className="mt-2.5 flex-row flex-wrap gap-1.5">
            <Badge icon={newsCategoryIcon(item.category)} label={topic} />
            {nearby ? <Badge icon={MapPin} label="Okolí" tone="green" /> : null}
          </View>
        </View>
      </Pressable>
    </Link>
  );
}
