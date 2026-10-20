import { postBinary } from '../lib/openrouter';

const SPEECH_URL = 'https://openrouter.ai/api/v1/audio/speech';

/**
 * ElevenLabs' low-latency v4 model. It speaks Czech; the broadcast was checked by transcribing the audio back
 * (a Czech test text came back word for word). The model costs $20 per million characters, about 3 cents per broadcast.
 */
export const DEFAULT_TTS_MODEL = 'elevenlabs/eleven-v4-turbo';
/** One of the model's 21 premade voices (bright and warm); `BRIEFING_VOICE` picks another. */
export const DEFAULT_VOICE = 'jessica';

/** Eleven v4 takes a square-bracket tag as a direction for the delivery and does not read it out (checked by transcription). */
const DELIVERY_TAG = '[cheerfully]';

/** Anything smaller than this is an error message or silence, not two minutes of speech. */
const MIN_AUDIO_BYTES = 20_000;

export function ttsModel(): string {
  return process.env.BRIEFING_TTS_MODEL || DEFAULT_TTS_MODEL;
}

export function ttsVoice(): string {
  return process.env.BRIEFING_VOICE || DEFAULT_VOICE;
}

/** Reads `script` aloud and returns an MP3. */
export async function synthesize(script: string): Promise<Buffer> {
  const audio = await postBinary(
    SPEECH_URL,
    { model: ttsModel(), voice: ttsVoice(), input: `${DELIVERY_TAG} ${script}`, response_format: 'mp3' },
    'audio/',
  );
  if (audio.length < MIN_AUDIO_BYTES) throw new Error(`The speech model returned only ${audio.length} bytes.`);
  return audio;
}

// MPEG audio, layer III: bit rates in kbit/s by the header's index, for MPEG-1 and for MPEG-2/2.5.
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/**
 * The length of an MP3 in seconds, from the first frame's bit rate and the file size. That is exact for constant
 * bit rate files, which is what ElevenLabs makes (128 kbit/s; within half a percent of ffprobe on a sample), and
 * null when the file is not layer III or the header cannot be found.
 */
export function mp3DurationSeconds(mp3: Buffer): number | null {
  let start = 0;
  if (mp3.length > 10 && mp3.toString('latin1', 0, 3) === 'ID3') {
    // Four bytes of seven bits each, then the 10-byte header itself.
    start = 10 + ((mp3[6] & 0x7f) << 21) + ((mp3[7] & 0x7f) << 14) + ((mp3[8] & 0x7f) << 7) + (mp3[9] & 0x7f);
  }
  const end = Math.min(mp3.length - 4, start + 4096);
  for (let i = start; i < end; i++) {
    if (mp3[i] !== 0xff || (mp3[i + 1] & 0xe0) !== 0xe0) continue;
    const version = (mp3[i + 1] >> 3) & 0b11; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5, 1 = reserved
    const layer = (mp3[i + 1] >> 1) & 0b11; // 1 = layer III
    const index = mp3[i + 2] >> 4;
    if (version === 1 || layer !== 1 || index === 0 || index === 15) continue;
    const kbps = (version === 3 ? BITRATES_V1 : BITRATES_V2)[index];
    return ((mp3.length - i) * 8) / (kbps * 1000);
  }
  return null;
}
