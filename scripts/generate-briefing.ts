#!/usr/bin/env npx tsx
/**
 * Makes the morning briefing: a 1–2 minute radio-style audio summary of today's news, today's events and today's
 * weather in Karviná, read by ElevenLabs v4 Turbo (through OpenRouter), published for the play button in the web
 * header. It reads what is already in the database, plus the day's forecast from Open-Meteo (the forecast is not
 * stored anywhere) and ČHMÚ's warnings from our own storage. See `server/briefing/`.
 *
 * Usage:
 *   yarn briefing                       makes and publishes today's briefing, unless it is before 6:00 in Prague
 *                                       or today's already exists
 *   yarn briefing --force               skips both checks (a manual run)
 *   yarn briefing:dry                   writes and prints the text only: no speech, no upload, no secret key needed
 *   yarn briefing:dry --audio=out.mp3   also reads it aloud and saves the audio there (costs about 3 cents)
 *
 * Environment: OPENROUTER_API_KEY; SUPABASE_URL and SUPABASE_SECRET_KEY to publish (see .env.example).
 */
import { writeFile } from 'node:fs/promises';
import { todayPragueYmd } from '../lib/formatting';
import { hasOpenRouterKey, logUsageSummary } from '../server/lib/openrouter';
import { createAdminClient, createReadClient } from '../server/lib/supabase';
import { collectBriefingInput } from '../server/briefing/collect';
import { dueDecision } from '../server/briefing/schedule';
import { writeScript } from '../server/briefing/script';
import { readCurrent, storeBriefing } from '../server/briefing/store';
import { mp3DurationSeconds, synthesize, ttsModel, ttsVoice } from '../server/briefing/tts';

/** A briefing this short is not speech (the target is 90–120 seconds). */
const MIN_SECONDS = 20;

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const force = args.includes('--force');
  const audioPath = args.find((a) => a.startsWith('--audio='))?.slice('--audio='.length);

  if (!hasOpenRouterKey()) throw new Error('OPENROUTER_API_KEY is not set; the briefing is written and read aloud through OpenRouter.');

  const now = new Date();
  const today = todayPragueYmd(now);
  const db = dryRun ? createReadClient() : createAdminClient();

  if (!dryRun) {
    const decision = dueDecision(now, await readCurrent(db.storage), force);
    if (!decision.due) {
      console.log(`[briefing] Nothing to do: ${decision.reason}.`);
      return;
    }
  }

  console.log(`[briefing] Collecting data for ${today}${dryRun ? ' (dry run)' : ''}…`);
  const input = await collectBriefingInput(db, today, now);
  const warnings = input.warnings === null ? 'unknown' : String(input.warnings.length);
  console.log(
    `[briefing] ${input.news.length} news item(s), ${input.events.length} event(s), ${input.ongoing.length} long-running, ` +
      `warnings: ${warnings}; ${input.weather.today.sky}, ${input.weather.today.lowest}…${input.weather.today.highest} °C`,
  );

  const script = await writeScript(input);
  console.log(`[briefing] Script, ${script.length} characters:\n\n${script}\n`);
  logUsageSummary();

  if (dryRun && !audioPath) {
    console.log('[briefing] Dry run: no speech made, nothing stored.');
    return;
  }

  console.log(`[briefing] Reading it aloud (${ttsModel()}, voice ${ttsVoice()})…`);
  const audio = await synthesize(script);
  const durationSeconds = mp3DurationSeconds(audio);
  console.log(`[briefing] ${(audio.length / 1024).toFixed(0)} kB, about ${durationSeconds === null ? '?' : Math.round(durationSeconds)} s`);
  if (durationSeconds !== null && durationSeconds < MIN_SECONDS) {
    throw new Error(`The audio is only ${Math.round(durationSeconds)} s long; refusing to publish it.`);
  }

  if (audioPath) await writeFile(audioPath, audio);
  if (dryRun) {
    console.log(`[briefing] Dry run: audio saved to ${audioPath}, nothing stored.`);
    return;
  }

  const file = await storeBriefing(db.storage, { date: today, audio, script, durationSeconds }, now);
  console.log(`[briefing] Done: ${file.audio} and ${'latest.json'} stored for ${file.date}`);
}

main().catch((e) => {
  console.error('[briefing] Fatal:', e);
  process.exit(1);
});
