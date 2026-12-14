'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { FileText, Loader2, Pause, Play } from 'lucide-react';
import { briefingAudioUrl, briefingForToday, formatDuration, useBriefing } from '@lib/briefing';
import { getServerState, getState, stopPlayback, subscribe, togglePlayback } from '@lib/briefingPlayer';
import { BLUE, INK_3 } from '@lib/theme';

/**
 * The play button for today's morning briefing, shown in the header of the news page only: the briefing is made from the
 * news, which are behind the password, and the other pages are public. It renders nothing (not a dead
 * button) unless there is a briefing made today. A second button opens the text of the briefing, so the audio has a
 * text alternative. The text panel is a sibling of the controls, not a child: it sits in the header's wrapping title row
 * and takes a line of its own when open.
 *
 * The button is short ("Přehled", no length) below 520 px, so it fits beside the title instead of adding a row to the
 * header: both variants are in the markup and a CSS breakpoint shows one (the Expo version asks `useWindowDimensions`).
 */
export default function BriefingPlayer() {
  const { data } = useBriefing();
  const player = useSyncExternalStore(subscribe, getState, getServerState);
  const [showScript, setShowScript] = useState(false);

  // The sound is shared by the whole site and outlives the page (see lib/briefingPlayer.ts). This button is on one page
  // only, so leaving it has to stop the sound: elsewhere there is nothing to pause it with.
  useEffect(() => stopPlayback, []);

  const briefing = data ? briefingForToday(data) : null;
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
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => togglePlayback(src)}
          aria-label={label}
          aria-pressed={playing}
          className="flex min-h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 active:bg-muted min-[520px]:px-4"
        >
          {status === 'loading' ? (
            <Loader2 size={18} color={BLUE} className="animate-spin" aria-hidden="true" />
          ) : playing ? (
            <Pause size={18} color={BLUE} aria-hidden="true" />
          ) : (
            <Play size={18} color={BLUE} aria-hidden="true" />
          )}
          <span className="font-sans-semibold text-base text-blue-600" aria-hidden="true">
            {status === 'error' ? 'Zkusit znovu' : (
              <>
                <span className="min-[520px]:hidden">Přehled</span>
                <span className="hidden min-[520px]:inline">Ranní přehled</span>
              </>
            )}
          </span>
          {duration && status !== 'error' ? (
            <span className="hidden font-sans text-sm text-ink-3 min-[520px]:inline" aria-hidden="true">
              {duration}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => setShowScript((s) => !s)}
          aria-label="Přepis ranního přehledu"
          aria-expanded={showScript}
          className={`flex h-11 w-11 items-center justify-center rounded-xl border active:bg-muted ${
            showScript ? 'border-blue-200 bg-blue-50' : 'border-line-strong bg-surface'
          }`}
        >
          <FileText size={18} color={showScript ? BLUE : INK_3} aria-hidden="true" />
        </button>
      </div>
      {showScript ? (
        <div className="w-full rounded-2xl border border-line bg-canvas p-4" role="region" aria-label="Přepis ranního přehledu">
          <p className="font-sans text-base leading-6 whitespace-pre-wrap text-ink-2 select-text">{briefing.script}</p>
        </div>
      ) : null}
    </>
  );
}
