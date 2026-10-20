import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { Link } from 'expo-router';
import { ExternalLink, Pause, Play } from 'lucide-react-native';
import { formatNewsAge } from '@/lib/news';
import {
  RADAR_IMAGE,
  RADAR_LEGEND_SIZE,
  RADAR_LEGEND_URL,
  RADAR_PLACES,
  RADAR_STEP_MS,
  RADAR_WINDOW,
  radarFrameUrl,
  radarFrames,
  radarKmToPixels,
  radarPlaceFraction,
  radarWindow,
} from '@/lib/radar';
import { KARVINA } from '@/lib/weather';
import { BLUE, INK, INK_3, LINE_STRONG, SURFACE } from '@/lib/theme';
import { EXTERNAL_LINK } from './NewsCard';

const HIDDEN = { 'aria-hidden': true } as object;
const FRAME_MS = 700;
/** Container width from which the legend picture sits beside the map instead of being left out. */
const LEGEND_FROM = 520;
const LEGEND_GAP = 12;
const RINGS_KM = [25, 50] as const;
/** The frames are 1 km cells; drawn large they should stay crisp rather than blur. */
const PIXELATED = { imageRendering: 'pixelated' } as never;
/** A white outline keeps small labels readable over the coloured rain. */
const LABEL_HALO = { textShadowColor: SURFACE, textShadowRadius: 2, textShadowOffset: { width: 0, height: 0 } } as const;

/**
 * Towns west of the centre, and those near the east edge, are labelled on their left, so that neither the labels of
 * neighbours nor the edge of the map get in the way.
 */
function labelOnLeft(x: number): boolean {
  return x < 0.5 || x > 0.8;
}

/** "14:10" in Prague time. */
function clock(at: Date): string {
  return at.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' });
}

/**
 * Where rain is right now, from ČHMÚ's radar: the last half hour as five-minute frames over a simple map of
 * the neighbourhood (circles every 25 km around Karviná, a few towns). The frames are transparent PNGs loaded
 * straight from ČHMÚ; a frame that is not there is skipped.
 */
export default function RainRadar({ now }: { now: Date }) {
  const bucket = Math.floor(now.getTime() / RADAR_STEP_MS);
  const candidates = useMemo(() => radarFrames(new Date(bucket * RADAR_STEP_MS)), [bucket]);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const frames = candidates.filter((t) => !failed.has(radarFrameUrl(t)));
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const id = setInterval(() => setStep((s) => s + 1), FRAME_MS);
    return () => clearInterval(id);
  }, [playing, frames.length]);

  const shownIndex = playing && frames.length ? step % frames.length : frames.length - 1;
  const shown = frames[shownIndex];
  const wide = width >= LEGEND_FROM;
  const mapWidth = wide ? width - RADAR_LEGEND_SIZE.width - LEGEND_GAP : width;
  const scale = mapWidth / RADAR_WINDOW.width;
  const win = radarWindow();

  if (frames.length === 0) {
    return (
      <View className="gap-1 rounded-2xl border border-line bg-surface p-4">
        <Text className="font-sans text-base text-ink-2">Radar se nepodařilo načíst.</Text>
      </View>
    );
  }

  const age = shown ? formatNewsAge(shown.toISOString(), now) : '';
  const label = shown ? `${clock(shown)}${age ? ` (${age})` : ''}` : '';

  return (
    <View
      role="region"
      aria-label="Radar srážek"
      accessibilityLabel="Radar srážek"
      className="gap-3 rounded-2xl border border-line bg-surface p-3"
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width) - 24)}
    >
      <View className="flex-row items-start gap-3">
        <View
          className="overflow-hidden rounded-xl bg-muted"
          style={{ width: mapWidth, height: RADAR_WINDOW.height * scale }}
          {...HIDDEN}
        >
          <MapLayers
            frames={frames}
            shownIndex={shownIndex}
            scale={scale}
            onFail={(url) => setFailed((f) => new Set(f).add(url))}
            win={win}
          />
        </View>
        {wide ? (
          <Image
            source={{ uri: RADAR_LEGEND_URL }}
            style={{ width: RADAR_LEGEND_SIZE.width, height: RADAR_LEGEND_SIZE.height }}
            accessibilityLabel="Legenda: barva ukazuje odrazivost v dBZ a přibližnou intenzitu deště v mm/h"
          />
        ) : null}
      </View>

      <View className="flex-row flex-wrap items-center justify-between gap-2">
        {frames.length > 1 ? (
          <Pressable
            onPress={() => {
              setStep(frames.length - 1);
              setPlaying((p) => !p);
            }}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Zastavit přehrávání radaru' : 'Přehrát radar za posledních 30 minut'}
            aria-pressed={playing}
            className="min-h-11 flex-row items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 active:bg-muted"
          >
            {playing ? <Pause size={18} color={BLUE} {...HIDDEN} /> : <Play size={18} color={BLUE} {...HIDDEN} />}
            <Text className="font-sans-semibold text-base text-blue-600">{playing ? 'Zastavit' : 'Přehrát 30 minut'}</Text>
          </Pressable>
        ) : null}
        <Text className="font-sans text-sm text-ink-2" accessibilityLiveRegion="polite" aria-live={playing ? 'off' : 'polite'}>
          {playing ? `Radar ${label}` : `Radar z ${label}`}
        </Text>
      </View>

      <Text className="font-sans text-[13px] leading-4 text-ink-3">
        Barevné plochy jsou srážky, od fialové (slabé) přes zelenou a žlutou po červenou (silné). Bez barev neprší. Kruhy
        jsou po 25 km od Karviné.
      </Text>
      {!wide ? (
        <Link href={RADAR_LEGEND_URL as never} {...EXTERNAL_LINK} asChild>
          <Pressable accessibilityRole="link" accessibilityLabel="Legenda radaru (otevře se v novém okně)" className="min-h-11 flex-row items-center gap-1.5 self-start">
            <Text className="font-sans-semibold text-base text-blue-600">Legenda radaru</Text>
            <ExternalLink size={16} color={BLUE} {...HIDDEN} />
          </Pressable>
        </Link>
      ) : null}
    </View>
  );
}

/** The frames, the rings and the places, all positioned inside a window of `RADAR_WINDOW` image pixels. */
function MapLayers({
  frames,
  shownIndex,
  scale,
  onFail,
  win,
}: {
  frames: Date[];
  shownIndex: number;
  /** Screen pixels per image pixel. */
  scale: number;
  onFail: (url: string) => void;
  win: { left: number; top: number };
}) {
  return (
    <>
      {RINGS_KM.map((km) => {
        const d = 2 * radarKmToPixels(km, KARVINA.lat) * scale;
        return (
          <View
            key={km}
            style={{
              position: 'absolute',
              width: d,
              height: d,
              left: (RADAR_WINDOW.width / 2) * scale - d / 2,
              top: (RADAR_WINDOW.height / 2) * scale - d / 2,
              borderRadius: d / 2,
              borderWidth: 1,
              borderColor: LINE_STRONG,
            }}
          />
        );
      })}

      {frames.map((t, i) => {
        const url = radarFrameUrl(t);
        return (
          <Image
            key={url}
            source={{ uri: url }}
            onError={() => onFail(url)}
            style={[
              {
                position: 'absolute',
                left: -win.left * scale,
                top: -win.top * scale,
                width: RADAR_IMAGE.width * scale,
                height: RADAR_IMAGE.height * scale,
                opacity: i === shownIndex ? 1 : 0,
              },
              PIXELATED,
            ]}
          />
        );
      })}

      {RADAR_PLACES.map((p) => {
        const f = radarPlaceFraction(p.lon, p.lat);
        if (f.x < 0.04 || f.x > 0.96 || f.y < 0.06 || f.y > 0.94) return null;
        return (
          // The wrapper needs a width: a single-line text is capped at 100% of its parent, which would be 0 here.
          <View key={p.name} style={{ position: 'absolute', left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: 120 }}>
            <View style={{ position: 'absolute', left: -2.5, top: -2.5, width: 5, height: 5, borderRadius: 3, backgroundColor: INK_3 }} />
            <Text
              className="font-sans text-[11px] leading-3 text-ink-2"
              style={{
                position: 'absolute',
                top: -6,
                width: 110,
                ...(labelOnLeft(f.x) ? { left: -116, textAlign: 'right' } : { left: 6 }),
                ...LABEL_HALO,
              }}
              numberOfLines={1}
            >
              {p.name}
            </Text>
          </View>
        );
      })}

      <View style={{ position: 'absolute', left: '50%', top: '50%' }}>
        <View style={{ position: 'absolute', left: -6, top: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: INK, borderWidth: 2, borderColor: SURFACE }} />
        <Text className="font-sans-semibold text-xs leading-4 text-ink" style={{ position: 'absolute', left: -30, top: 8, width: 60, textAlign: 'center', ...LABEL_HALO }}>
          Karviná
        </Text>
      </View>
    </>
  );
}
