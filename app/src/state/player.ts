/**
 * The stage snippet player: one shared <audio> element (owned by PlayerHost,
 * registered here with `attachAudio`), one snippet at a time.
 *
 * `play()` runs synchronously inside the tap that caused it, so the browser's
 * autoplay rules are satisfied. The snippet fades in, stops by itself after
 * SNIPPET_SECONDS, and `stop()` fades it out. If the file is missing (audio is
 * git-ignored — see scripts/fetch-snippets.mjs) a generated beat plays instead,
 * and with no audio output at all a plain clock still drives `progress`.
 */
import { create } from 'zustand';
import { SNIPPET_SECONDS, artistById } from '@/data/lineup';

export interface PlayerState {
  stageId: string | null;
  artistId: string | null;
  /** 0..1 through the snippet. */
  progress: number;
  /** What is making the sound: the bundled file, the generated stand-in, or nothing (silent clock). */
  source: 'file' | 'beat' | 'clock' | null;
  play(stageId: string, artistId: string): void;
  stop(): void;
  /** For hosts that drive progress themselves; the built-in ticker normally does it. */
  setProgress(progress: number): void;
}

const TICK_MS = 100;
const FADE_IN_MS = 320;
const FADE_OUT_MS = 260;
const FADE_STEP_MS = 20;

let audio: HTMLAudioElement | null = null;
let detach: (() => void) | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
let fadeTimer: ReturnType<typeof setInterval> | null = null;
/** Bumped by every play/stop so late callbacks of an older snippet do nothing. */
let generation = 0;
let beat: Beat | null = null;

// ─────────────────────────────── helpers ─────────────────────────────

function snippetUrl(file: string): string {
  const base = typeof import.meta.env?.BASE_URL === 'string' ? import.meta.env.BASE_URL : '/';
  return `${base.endsWith('/') ? base : `${base}/`}${file.replace(/^\//, '')}`;
}

function stopTicker(): void {
  if (ticker) clearInterval(ticker);
  ticker = null;
}

function stopFade(): void {
  if (fadeTimer) clearInterval(fadeTimer);
  fadeTimer = null;
}

/** Linear volume ramp on the element; `done` runs when it gets there. */
function fadeTo(el: HTMLAudioElement, target: number, ms: number, done?: () => void): void {
  stopFade();
  const from = el.volume;
  const began = Date.now();
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (Date.now() - began) / ms);
    try {
      el.volume = Math.max(0, Math.min(1, from + (target - from) * k));
    } catch {
      // Some WebViews refuse volume changes; the snippet's own fades still apply.
    }
    if (k >= 1) {
      stopFade();
      done?.();
    }
  }, FADE_STEP_MS);
}

function silence(el: HTMLAudioElement): void {
  stopFade();
  try {
    el.pause();
  } catch {
    // nothing was playing
  }
}

// ─────────────────────── generated stand-in beat ─────────────────────

interface Beat {
  stop(fadeMs: number): void;
}

function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * A kick-and-hat loop whose tempo and key depend on the artist, scheduled up
 * front on the Web Audio clock. Only used when the snippet file cannot play.
 */
function startBeat(artistId: string, seconds: number): Beat | null {
  const Ctx = typeof window !== 'undefined' ? window.AudioContext : undefined;
  if (!Ctx) return null;
  try {
    const ctx = new Ctx();
    void ctx.resume().catch(() => undefined);
    const h = hashOf(artistId);
    const step = 60 / (124 + (h % 12) * 4);
    const root = [41.2, 43.65, 46.25, 49, 55, 61.74][(h >>> 4) % 6];
    const t0 = ctx.currentTime + 0.05;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0, t0);
    master.gain.linearRampToValueAtTime(0.5, t0 + 0.3);
    master.gain.setValueAtTime(0.5, t0 + seconds - 0.7);
    master.gain.linearRampToValueAtTime(0, t0 + seconds);
    master.connect(ctx.destination);

    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length);
    const hatFilter = ctx.createBiquadFilter();
    hatFilter.type = 'highpass';
    hatFilter.frequency.value = 6000;
    const hatGain = ctx.createGain();
    hatGain.gain.value = 0.25;
    hatFilter.connect(hatGain).connect(master);

    for (let i = 0; i * step < seconds; i++) {
      const at = t0 + i * step;
      const kick = ctx.createOscillator();
      const env = ctx.createGain();
      kick.frequency.setValueAtTime(150, at);
      kick.frequency.exponentialRampToValueAtTime(root, at + 0.12);
      env.gain.setValueAtTime(0.9, at);
      env.gain.exponentialRampToValueAtTime(0.001, at + Math.min(0.42, step * 0.9));
      kick.connect(env).connect(master);
      kick.start(at);
      kick.stop(at + 0.45);
      for (const off of [0.5, 0.75]) {
        const hat = ctx.createBufferSource();
        hat.buffer = noise;
        hat.connect(hatFilter);
        hat.start(at + off * step);
      }
    }

    let closed = false;
    return {
      stop(fadeMs) {
        if (closed) return;
        closed = true;
        const now = ctx.currentTime;
        try {
          master.gain.cancelScheduledValues(now);
          master.gain.setValueAtTime(master.gain.value, now);
          master.gain.linearRampToValueAtTime(0, now + fadeMs / 1000);
        } catch {
          // context already gone
        }
        setTimeout(() => void ctx.close().catch(() => undefined), fadeMs + 60);
      },
    };
  } catch {
    return null;
  }
}

function stopBeat(fadeMs: number): void {
  beat?.stop(fadeMs);
  beat = null;
}

// ──────────────────────────────── store ──────────────────────────────

const IDLE = { stageId: null, artistId: null, progress: 0, source: null } as const;

/** The snippet ran to its end (or cannot continue): back to idle without a fade. */
function finish(gen: number): void {
  if (gen !== generation) return;
  generation += 1;
  stopTicker();
  stopBeat(0);
  if (audio) silence(audio);
  usePlayer.setState(IDLE);
}

/** Progress from wall time: for the generated beat and for no audio at all. */
function runClock(gen: number, seconds: number): void {
  stopTicker();
  const startedAt = Date.now();
  ticker = setInterval(() => {
    if (gen !== generation) return;
    const progress = (Date.now() - startedAt) / (seconds * 1000);
    if (progress >= 1) finish(gen);
    else usePlayer.setState({ progress });
  }, TICK_MS);
}

/**
 * The file did not play: keep the moment alive with a generated beat (or
 * silently). A missing file both rejects play() and fires an error event, so
 * this must only act once per snippet.
 */
function fallBack(gen: number): void {
  const { artistId, source } = usePlayer.getState();
  if (gen !== generation || source !== 'file' || !artistId) return;
  if (audio) silence(audio);
  beat = startBeat(artistId, SNIPPET_SECONDS);
  usePlayer.setState({ source: beat ? 'beat' : 'clock', progress: 0 });
  runClock(gen, SNIPPET_SECONDS);
}

export const usePlayer = create<PlayerState>()((set, get) => ({
  ...IDLE,

  play(stageId, artistId) {
    generation += 1;
    const gen = generation;
    stopTicker();
    stopBeat(0);
    stopFade();

    const el = audio;
    const artist = artistById(artistId);
    if (!el || !artist) {
      if (el) silence(el);
      set({ stageId, artistId, progress: 0, source: 'clock' });
      runClock(gen, SNIPPET_SECONDS);
      return;
    }

    set({ stageId, artistId, progress: 0, source: 'file' });
    const limit = Math.min(SNIPPET_SECONDS, artist.snippet.durationSec || SNIPPET_SECONDS);
    try {
      el.pause();
      el.volume = 0;
      el.src = snippetUrl(artist.snippet.file);
    } catch {
      // A WebView that refuses volume changes still plays; the file has its own fades.
    }
    ticker = setInterval(() => {
      if (gen !== generation) return;
      const total = Number.isFinite(el.duration) && el.duration > 0 ? Math.min(el.duration, limit) : limit;
      const progress = el.currentTime / total;
      if (progress >= 1 || el.ended) finish(gen);
      else set({ progress });
    }, TICK_MS);

    let started: Promise<void> | undefined;
    try {
      started = el.play();
    } catch {
      fallBack(gen);
      return;
    }
    void Promise.resolve(started).then(
      () => {
        if (gen === generation) fadeTo(el, 1, FADE_IN_MS);
      },
      () => fallBack(gen),
    );
  },

  stop() {
    if (get().stageId === null) return;
    generation += 1;
    const gen = generation;
    stopTicker();
    stopBeat(FADE_OUT_MS);
    set(IDLE);
    const el = audio;
    if (!el || el.paused) return;
    fadeTo(el, 0, FADE_OUT_MS, () => {
      // A new snippet may have started during the fade; leave it alone.
      if (gen === generation) silence(el);
    });
  },

  setProgress(progress) {
    if (get().stageId === null) return;
    set({ progress: Math.max(0, Math.min(1, progress)) });
  },
}));

/**
 * Registers the shared element. PlayerHost calls this with its <audio> on
 * mount and with null on unmount.
 */
export function attachAudio(el: HTMLAudioElement | null): void {
  if (el === audio) return;
  detach?.();
  detach = null;
  if (audio) silence(audio);
  audio = el;
  if (!el) return;
  // Missing or undecodable file (audio is git-ignored): switch to the generated beat.
  const onError = (): void => fallBack(generation);
  el.addEventListener('error', onError);
  detach = () => el.removeEventListener('error', onError);
}
