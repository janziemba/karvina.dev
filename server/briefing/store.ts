import { createHash } from 'node:crypto';
import type { AdminClient } from '../lib/supabase';
import { warn } from '../lib/openrouter';
import { BRIEFING_BUCKET, BRIEFING_OBJECT, parseBriefingFile, type BriefingFile } from '../../lib/briefing';
import { daysBefore } from './schedule';

type Storage = AdminClient['storage'];

/** Nobody listens to an old briefing, and each is about 2 MB; this keeps the bucket small without an archive. */
const KEEP_DAYS = 14;
const AUDIO_NAME = /^(\d{4}-\d{2}-\d{2})-[0-9a-f]{8}\.mp3$/;

async function ensureBucket(storage: Storage): Promise<void> {
  const { error } = await storage.getBucket(BRIEFING_BUCKET);
  if (!error) return;
  if (!/not found/i.test(error.message)) throw new Error(`Cannot read the ${BRIEFING_BUCKET} bucket: ${error.message}`);
  const created = await storage.createBucket(BRIEFING_BUCKET, { public: true, allowedMimeTypes: ['audio/mpeg', 'application/json'] });
  if (created.error) throw new Error(`Cannot create the ${BRIEFING_BUCKET} bucket: ${created.error.message}`);
}

/** The briefing that is stored now, or null when there is none yet (no bucket, no file) or the file is not ours. */
export async function readCurrent(storage: Storage): Promise<BriefingFile | null> {
  const { data, error } = await storage.from(BRIEFING_BUCKET).download(BRIEFING_OBJECT);
  if (error) {
    if (/not found/i.test(error.message)) return null;
    throw new Error(`Cannot read ${BRIEFING_OBJECT}: ${error.message}`);
  }
  try {
    return parseBriefingFile(JSON.parse(await data.text()));
  } catch {
    return null;
  }
}

/** `2026-10-19-3f9a1c2b.mp3`: the content hash makes a regenerated briefing a new file, so no cache can serve the old one under it. */
export function audioObjectName(date: string, audio: Buffer): string {
  return `${date}-${createHash('sha256').update(audio).digest('hex').slice(0, 8)}.mp3`;
}

/** Deletes audio files older than `KEEP_DAYS`. Housekeeping: a failure is reported and never fails the run. */
export async function pruneOld(storage: Storage, today: string): Promise<number> {
  try {
    const bucket = storage.from(BRIEFING_BUCKET);
    const { data, error } = await bucket.list('', { limit: 1000 });
    if (error) throw new Error(error.message);
    const cutoff = daysBefore(today, KEEP_DAYS);
    const old = data.map((o) => o.name).filter((name) => (AUDIO_NAME.exec(name)?.[1] ?? '9999-12-31') < cutoff);
    if (old.length === 0) return 0;
    const removed = await bucket.remove(old);
    if (removed.error) throw new Error(removed.error.message);
    return old.length;
  } catch (e) {
    warn(`[briefing] Could not remove old audio: ${e instanceof Error ? e.message : e}`);
    return 0;
  }
}

/**
 * Publishes a briefing: the audio first, then `latest.json`, so the manifest never names a file that is not there
 * yet. The manifest's short cache lifetime lets the new morning show up within minutes.
 */
export async function storeBriefing(
  storage: Storage,
  b: { date: string; audio: Buffer; script: string; durationSeconds: number | null },
  now: Date = new Date(),
): Promise<BriefingFile> {
  await ensureBucket(storage);
  const bucket = storage.from(BRIEFING_BUCKET);
  const file: BriefingFile = {
    date: b.date,
    generatedAt: now.toISOString(),
    audio: audioObjectName(b.date, b.audio),
    durationSeconds: b.durationSeconds === null ? null : Math.round(b.durationSeconds),
    script: b.script,
  };

  const audio = await bucket.upload(file.audio, b.audio, { contentType: 'audio/mpeg', cacheControl: '31536000', upsert: true });
  if (audio.error) throw new Error(`Cannot store ${file.audio}: ${audio.error.message}`);
  const manifest = await bucket.upload(BRIEFING_OBJECT, Buffer.from(JSON.stringify(file)), {
    contentType: 'application/json',
    cacheControl: '300',
    upsert: true,
  });
  if (manifest.error) throw new Error(`Cannot store ${BRIEFING_OBJECT}: ${manifest.error.message}`);

  await pruneOld(storage, b.date);
  return file;
}
