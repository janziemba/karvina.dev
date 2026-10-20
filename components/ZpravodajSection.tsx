import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import TileGrid from './TileGrid';
import ZpravodajCard from './ZpravodajCard';
import type { NewsItem } from '@/lib/news';
import { BLUE } from '@/lib/theme';
import { ZPRAVODAJ_LABEL, zpravodajIssueLabel } from '@/lib/zpravodaj';

/**
 * The newest issues of Karvinský zpravodaj, newest first. Collapsed to one line (naming the latest issue) so
 * the page leads with the news, like the long-running events on the events page.
 */
export default function ZpravodajSection({ issues }: { issues: NewsItem[] }) {
  const [open, setOpen] = useState(false);
  if (issues.length === 0) return null;

  const latest = zpravodajIssueLabel(issues[0].title);
  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        accessibilityLabel={`${ZPRAVODAJ_LABEL}, nejnovější číslo ${latest}`}
        className="min-h-14 flex-row items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 hover:border-blue-200 active:bg-blue-50"
      >
        <View className="flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1 py-2">
          <Text className="font-sans-semibold text-base text-ink">{ZPRAVODAJ_LABEL}</Text>
          <View className="rounded-full bg-muted px-2 py-0.5">
            <Text className="font-sans-semibold text-[13px] leading-4 text-ink-2">{latest}</Text>
          </View>
        </View>
        <Chevron size={20} color={BLUE} />
      </Pressable>

      {open ? (
        <View className="mt-3 gap-3">
          <Text className="font-sans text-sm text-ink-2">Měsíčník města Karviné. Číslo se otevře jako PDF.</Text>
          <TileGrid label={ZPRAVODAJ_LABEL}>
            {issues.map((issue) => (
              <ZpravodajCard key={issue.id} issue={issue} />
            ))}
          </TileGrid>
        </View>
      ) : null}
    </View>
  );
}
