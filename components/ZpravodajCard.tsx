import { Pressable, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { FileText } from 'lucide-react-native';
import type { NewsItem } from '@/lib/news';
import { zpravodajIssueTitle } from '@/lib/zpravodaj';
import Badge from './Badge';
import { EXTERNAL_LINK, HIDDEN_FROM_READERS } from './NewsCard';
import Poster from './Poster';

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
    <Link href={issue.url as never} {...EXTERNAL_LINK} asChild accessibilityLabel={label}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        className="min-h-30 flex-1 flex-row overflow-hidden rounded-2xl border border-line bg-surface hover:border-blue-200 active:bg-blue-50"
      >
        <Poster
          uri={issue.imageUrl}
          fallbackIcon={FileText}
          // The hairline marks the frame: a cover is a white page and would otherwise melt into the white card.
          // `self-start` keeps the cover's own height when the text beside it is taller, instead of stretching the frame.
          className="w-28 self-start border-r border-line sm:w-40"
          minAspect={COVER_ASPECT}
          maxAspect={COVER_ASPECT}
          {...HIDDEN_FROM_READERS}
        />

        <View className="flex-1 justify-center px-4 py-3" {...HIDDEN_FROM_READERS}>
          <Text className="font-sans text-sm text-ink-3">{date}</Text>
          <Text className="mt-1 font-sans-semibold text-[17px] leading-5.5 text-ink" numberOfLines={3}>
            {zpravodajIssueTitle(issue.title)}
          </Text>
          {headlines.length ? (
            <View className="mt-1.5 gap-1">
              {headlines.map((headline) => (
                <View key={headline} className="flex-row gap-2">
                  <Text className="font-sans text-[15px] leading-5 text-ink-3">•</Text>
                  <Text className="flex-1 font-sans text-[15px] leading-5 text-ink-2" numberOfLines={2}>
                    {headline}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <View className="mt-2.5 flex-row">
            <Badge icon={FileText} label="PDF" />
          </View>
        </View>
      </Pressable>
    </Link>
  );
}
