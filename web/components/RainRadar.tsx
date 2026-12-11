'use client';

import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Pause, Play } from 'lucide-react';
import { formatNewsAge } from '@lib/news';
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
} from '@lib/radar';
import { KARVINA } from '@lib/weather';
import { BLUE, INK, INK_3, LINE_STRONG, SURFACE } from '@lib/theme';

const FRAME_MS = 700;
const RINGS_KM = [25, 50] as const;
/** The frames are 1 km cells; drawn large they should stay crisp rather than blur. */
const PIXELATED = { imageRendering: 'pixelated' } as const;
/** A white outline keeps small labels readable over the coloured rain. */
const LABEL_HALO = { textShadow: `0 0 2px ${SURFACE}` } as const;
const pct = (n: number) => `${n * 100}%`;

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
 *
 * Nothing is measured: the map is a box with the window's aspect ratio, and every layer inside it is positioned in
 * percent of that box (the Expo version measures the container with `onLayout` and scales pixels). The legend picture
 * sits beside the map from a content width of 518 px (a container query).
 */
export default function RainRadar({ now }: { now: Date }) {
  const bucket = Math.floor(now.getTime() / RADAR_STEP_MS);
  const candidates = useMemo(() => radarFrames(new Date(bucket * RADAR_STEP_MS)), [bucket]);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const frames = candidates.filter((t) => !failed.has(radarFrameUrl(t)));
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const id = setInterval(() => setStep((s) => s + 1), FRAME_MS);
    return () => clearInterval(id);
  }, [playing, frames.length]);

  const shownIndex = playing && frames.length ? step % frames.length : frames.length - 1;
  const shown = frames[shownIndex];
  const win = radarWindow();

  if (frames.length === 0) {
    return (
      <div className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
        <p className="font-sans text-base text-ink-2">Radar se nepodařilo načíst.</p>
      </div>
    );
  }

  const age = shown ? formatNewsAge(shown.toISOString(), now) : '';
  const label = shown ? `${clock(shown)}${age ? ` (${age})` : ''}` : '';

  return (
    <section aria-label="Radar srážek" className="@container flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3">
      <div className="flex items-start gap-3">
        <div
          className="relative min-w-0 flex-1 overflow-hidden rounded-xl bg-muted"
          style={{ aspectRatio: `${RADAR_WINDOW.width} / ${RADAR_WINDOW.height}` }}
          aria-hidden="true"
        >
          <MapLayers frames={frames} shownIndex={shownIndex} onFail={(url) => setFailed((f) => new Set(f).add(url))} win={win} />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- ČHMÚ's own file, shown as it is */}
        <img
          src={RADAR_LEGEND_URL}
          width={RADAR_LEGEND_SIZE.width}
          height={RADAR_LEGEND_SIZE.height}
          alt="Legenda: barva ukazuje odrazivost v dBZ a přibližnou intenzitu deště v mm/h"
          className="hidden shrink-0 @min-[518px]:block"
          style={{ width: RADAR_LEGEND_SIZE.width, height: RADAR_LEGEND_SIZE.height }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {frames.length > 1 ? (
          <button
            type="button"
            onClick={() => {
              setStep(frames.length - 1);
              setPlaying((p) => !p);
            }}
            aria-label={playing ? 'Zastavit přehrávání radaru' : 'Přehrát radar za posledních 30 minut'}
            aria-pressed={playing}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 active:bg-muted"
          >
            {playing ? <Pause size={18} color={BLUE} aria-hidden="true" /> : <Play size={18} color={BLUE} aria-hidden="true" />}
            <span className="font-sans-semibold text-base text-blue-600">{playing ? 'Zastavit' : 'Přehrát 30 minut'}</span>
          </button>
        ) : null}
        <p className="font-sans text-sm text-ink-2" aria-live={playing ? 'off' : 'polite'}>
          {playing ? `Radar ${label}` : `Radar z ${label}`}
        </p>
      </div>

      <p className="font-sans text-[13px] leading-4 text-ink-3">
        Barevné plochy jsou srážky, od fialové (slabé) přes zelenou a žlutou po červenou (silné). Bez barev neprší. Kruhy
        jsou po 25 km od Karviné.
      </p>
      <a
        href={RADAR_LEGEND_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Legenda radaru (otevře se v novém okně)"
        className="flex min-h-11 items-center gap-1.5 self-start @min-[518px]:hidden"
      >
        <span className="font-sans-semibold text-base text-blue-600">Legenda radaru</span>
        <ExternalLink size={16} color={BLUE} aria-hidden="true" />
      </a>
    </section>
  );
}

/** The frames, the rings and the places, all positioned in percent of a box showing a window of `RADAR_WINDOW` image pixels. */
function MapLayers({
  frames,
  shownIndex,
  onFail,
  win,
}: {
  frames: Date[];
  shownIndex: number;
  onFail: (url: string) => void;
  win: { left: number; top: number };
}) {
  return (
    <>
      {RINGS_KM.map((km) => {
        const d = 2 * radarKmToPixels(km, KARVINA.lat);
        return (
          <div
            key={km}
            className="absolute rounded-full"
            style={{
              width: pct(d / RADAR_WINDOW.width),
              aspectRatio: 1,
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              border: `1px solid ${LINE_STRONG}`,
            }}
          />
        );
      })}

      {frames.map((t, i) => {
        const url = radarFrameUrl(t);
        return (
          // eslint-disable-next-line @next/next/no-img-element -- ČHMÚ's own frames
          <img
            key={url}
            src={url}
            alt=""
            onError={() => onFail(url)}
            className="absolute max-w-none"
            style={{
              left: pct(-win.left / RADAR_WINDOW.width),
              top: pct(-win.top / RADAR_WINDOW.height),
              width: pct(RADAR_IMAGE.width / RADAR_WINDOW.width),
              height: pct(RADAR_IMAGE.height / RADAR_WINDOW.height),
              opacity: i === shownIndex ? 1 : 0,
              ...PIXELATED,
            }}
          />
        );
      })}

      {RADAR_PLACES.map((p) => {
        const f = radarPlaceFraction(p.lon, p.lat);
        if (f.x < 0.04 || f.x > 0.96 || f.y < 0.06 || f.y > 0.94) return null;
        return (
          <div key={p.name} className="absolute w-[120px]" style={{ left: pct(f.x), top: pct(f.y) }}>
            <div className="absolute -top-[2.5px] -left-[2.5px] h-[5px] w-[5px] rounded-full" style={{ backgroundColor: INK_3 }} />
            <p
              className={`absolute -top-1.5 w-[110px] truncate font-sans text-[11px] leading-3 text-ink-2 ${
                labelOnLeft(f.x) ? '-left-[116px] text-right' : 'left-1.5'
              }`}
              style={LABEL_HALO}
            >
              {p.name}
            </p>
          </div>
        );
      })}

      <div className="absolute top-1/2 left-1/2">
        <div className="absolute -top-1.5 -left-1.5 h-3 w-3 rounded-full border-2" style={{ backgroundColor: INK, borderColor: SURFACE }} />
        <p className="absolute top-2 -left-[30px] w-[60px] text-center font-sans-semibold text-xs leading-4 text-ink" style={LABEL_HALO}>
          Karviná
        </p>
      </div>
    </>
  );
}
