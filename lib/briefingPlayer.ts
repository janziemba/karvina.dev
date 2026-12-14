/**
 * One audio element for the whole site, outside React. Every page renders its own header, so a player that
 * lived in a component would be torn down (and the sound cut off) when a listener switches from Akce to Zprávy.
 * Components read the state with `useSyncExternalStore(subscribe, getState, getServerState)`.
 *
 * Web only: the element is created on the first press, never at import or render time, so server rendering and
 * the native apps never touch `Audio`.
 */
export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type PlayerState = { status: PlayerStatus; src: string | null };

const IDLE: PlayerState = { status: 'idle', src: null };

let state: PlayerState = IDLE;
let audio: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();

function update(next: Partial<PlayerState>): void {
  const merged = { ...state, ...next };
  if (merged.status === state.status && merged.src === state.src) return;
  state = merged;
  listeners.forEach((l) => l());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function getState(): PlayerState {
  return state;
}

export function getServerState(): PlayerState {
  return IDLE;
}

function element(): HTMLAudioElement {
  if (audio) return audio;
  const el = new Audio();
  // Nothing is downloaded until someone asks for it.
  el.preload = 'none';
  el.addEventListener('playing', () => update({ status: 'playing' }));
  // At the end of the file the browser fires `pause` and then `ended`; the end is not a pause.
  el.addEventListener('pause', () => {
    if (!el.ended) update({ status: 'paused' });
  });
  el.addEventListener('ended', () => update({ status: 'idle' }));
  el.addEventListener('waiting', () => update({ status: 'loading' }));
  el.addEventListener('error', () => update({ status: 'error' }));
  audio = el;
  return el;
}

/**
 * Pauses whatever is playing and forgets which file it was. For a page whose play button is going away: the sound must
 * not go on with nothing left to stop it.
 */
export function stopPlayback(): void {
  if (!audio) return;
  audio.pause();
  update({ status: 'idle', src: null });
}

/** Plays `src`, or pauses it when it is the one playing; a finished or failed file starts again from the top. */
export function togglePlayback(src: string): void {
  const el = element();
  if (state.src === src && state.status === 'playing') {
    el.pause();
    return;
  }
  // Setting `src` again also clears an earlier error.
  if (el.src !== src || state.status === 'error') el.src = src;
  update({ src, status: 'loading' });
  // A blocked or failed start rejects; the `error` event does not cover a refusal by the browser's autoplay policy.
  // A start that a later `pause()` or `src` change cut short rejects with AbortError, which is no failure.
  el.play().catch((e: unknown) => {
    if (!(e instanceof DOMException && e.name === 'AbortError')) update({ status: 'error' });
  });
}
