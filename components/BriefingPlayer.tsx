import { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { FileText, Pause, Play } from 'lucide-react-native';
import { briefingAudioUrl, briefingForToday, formatDuration, useBriefing } from '@/lib/briefing';
import { getServerState, getState, subscribe, togglePlayback } from '@/lib/briefingPlayer';
import { BLUE, INK_3 } from '@/lib/theme';

const HIDDEN = { 'aria-hidden': true } as object;

/** Window width below which the button is short ("Přehled", no length) so it fits beside the title instead of adding a row to the header. */
const COMPACT_BELOW = 520;

/**
 * The play button for today's morning briefing, shown in the header on every page. It renders nothing (not a dead
 * button) unless there is a briefing made today, and nothing off the web, where the audio element lives. A second
 * button opens the text of the briefing, so the audio has a text alternative. The text panel is a sibling of the
 * controls, not a child: it sits in the header's wrapping title row and takes a line of its own when open.
 */
export default function BriefingPlayer() {
  const isWeb = Platform.OS === 'web';
  const { data } = useBriefing(isWeb);
  const player = useSyncExternalStore(subscribe, getState, getServerState);
  const [showScript, setShowScript] = useState(false);
  const compact = useWindowDimensions().width < COMPACT_BELOW;

  const briefing = isWeb && data ? briefingForToday(data) : null;
  if (!briefing) return null;

  const src = briefingAudioUrl(briefing);
  // The audio element is shared by the whole site; it only counts as ours while it holds this day's file.
  const status = player.src === src ? player.status : 'idle';
  const playing = status === 'playing';
  const duration = briefing.durationSeconds ? formatDuration(briefing.durationSeconds) : null;

  const label =
    status === 'error'
      ? 'Ranní přehled se nepodařilo přehrát, zkusit znovu'
      : playing
        ? 'Pozastavit ranní přehled'
        : `Poslechnout ranní přehled${duration ? `, ${duration}` : ''}`;

  return (
    <>
      <View className="flex-row items-center gap-2">
        <Pressable
          onPress={() => togglePlayback(src)}
          accessibilityRole="button"
          accessibilityLabel={label}
          aria-pressed={playing}
          className={`min-h-11 flex-row items-center gap-2 rounded-xl border border-line-strong bg-surface active:bg-muted ${
            compact ? 'px-3' : 'px-4'
          }`}
        >
          {status === 'loading' ? (
            <ActivityIndicator size="small" color={BLUE} {...HIDDEN} />
          ) : playing ? (
            <Pause size={18} color={BLUE} {...HIDDEN} />
          ) : (
            <Play size={18} color={BLUE} {...HIDDEN} />
          )}
          <Text className="font-sans-semibold text-base text-blue-600" {...HIDDEN}>
            {status === 'error' ? 'Zkusit znovu' : compact ? 'Přehled' : 'Ranní přehled'}
          </Text>
          {duration && status !== 'error' && !compact ? (
            <Text className="font-sans text-sm text-ink-3" {...HIDDEN}>
              {duration}
            </Text>
          ) : null}
        </Pressable>
        <Pressable
          onPress={() => setShowScript((s) => !s)}
          accessibilityRole="button"
          accessibilityLabel="Přepis ranního přehledu"
          aria-expanded={showScript}
          className={`h-11 w-11 items-center justify-center rounded-xl border active:bg-muted ${
            showScript ? 'border-blue-200 bg-blue-50' : 'border-line-strong bg-surface'
          }`}
        >
          <FileText size={18} color={showScript ? BLUE : INK_3} {...HIDDEN} />
        </Pressable>
      </View>
      {showScript ? (
        <View className="w-full rounded-2xl border border-line bg-canvas p-4" role="region" aria-label="Přepis ranního přehledu">
          <Text className="font-sans text-base leading-6 text-ink-2" selectable>
            {briefing.script}
          </Text>
        </View>
      ) : null}
    </>
  );
}
