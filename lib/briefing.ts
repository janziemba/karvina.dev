import { useQuery } from '@tanstack/react-query';
import { toError } from './events';
import { todayPragueYmd } from './formatting';
import { getSupabase } from './supabase';

/**
 * The morning briefing: a short radio-style audio summary that `yarn briefing` (`server/briefing/`) makes every
 * morning and stores in our own public storage, like the weather warnings (no database table, no migration). The
 * bucket holds one MP3 per day and `latest.json`, which says which day and file is current.
 */
export const BRIEFING_BUCKET = 'briefing';
export const BRIEFING_OBJECT = 'latest.json';

export type BriefingFile = {
  /** The Prague calendar day the briefing was made for, `YYYY-MM-DD`; it is also the day the audio says aloud. */
  date: string;
  /** ISO instant. */
  generatedAt: string;
  /** Name of the MP3 in the bucket, e.g. `2026-10-19-3f9a1c2b.mp3`. */
  audio: string;
  /** Length of the audio, estimated from its bit rate; null when it could not be worked out. */
  durationSeconds: number | null;
  /** What is said in the audio, as the text alternative. */
  script: string;
};

const INVALID = 'Soubor s ranním přehledem má neočekávaný tvar.';
/** Object names are put into a URL, so only plain file names are accepted. */
const AUDIO_NAME = /^[A-Za-z0-9._-]+\.mp3$/;

/** Checks what came over the network; a file that is not ours must not turn into a play button. */
export function parseBriefingFile(raw: unknown): BriefingFile {
  if (typeof raw !== 'object' || raw === null) throw new Error(INVALID);
  const r = raw as Record<string, unknown>;
  if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) throw new Error(INVALID);
  if (typeof r.generatedAt !== 'string' || Number.isNaN(Date.parse(r.generatedAt))) throw new Error(INVALID);
  if (typeof r.audio !== 'string' || !AUDIO_NAME.test(r.audio)) throw new Error(INVALID);
  if (typeof r.script !== 'string' || !r.script.trim()) throw new Error(INVALID);
  const seconds = r.durationSeconds;
  return {
    date: r.date,
    generatedAt: r.generatedAt,
    audio: r.audio,
    durationSeconds: typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : null,
    script: r.script,
  };
}

/** The briefing says today's date aloud, so yesterday's must never be offered, even while today's is still being made. */
export function briefingForToday(file: BriefingFile, now: Date = new Date()): BriefingFile | null {
  return file.date === todayPragueYmd(now) ? file : null;
}

/** "1:45". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function storage() {
  return getSupabase().storage.from(BRIEFING_BUCKET);
}

export function briefingAudioUrl(file: Pick<BriefingFile, 'audio'>): string {
  return storage().getPublicUrl(file.audio).data.publicUrl;
}

export async function fetchBriefing(signal?: AbortSignal): Promise<BriefingFile> {
  let res: Response;
  try {
    res = await fetch(storage().getPublicUrl(BRIEFING_OBJECT).data.publicUrl, { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw toError(e as Error);
  }
  // Missing until the first briefing has been made; the player then simply does not appear.
  if (!res.ok) throw new Error(`Ranní přehled není k dispozici (${res.status}).`);
  return parseBriefingFile(await res.json());
}

/** The file changes once a day, so a slow poll is enough for an open page to pick up the new morning. */
export function useBriefing(enabled = true) {
  return useQuery({
    queryKey: ['briefing'],
    queryFn: ({ signal }) => fetchBriefing(signal),
    enabled,
    staleTime: 10 * 60_000,
    refetchInterval: 30 * 60_000,
    retry: 1,
  });
}
