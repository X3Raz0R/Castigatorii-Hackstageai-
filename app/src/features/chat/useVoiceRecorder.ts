/**
 * Hold-to-record voice notes: MediaRecorder (Opus where the device has it) at a
 * low bitrate, a live level meter while recording, and 32 peaks for the bubble.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/state/player';
import { PEAK_COUNT, computePeaks, levelOf } from './peaks';
import { stopVoice } from './voicePlayer';

export const MAX_VOICE_MS = 60_000;
/** Shorter than this is a slip of the thumb, not a message. */
export const MIN_VOICE_MS = 700;
/** Speech is perfectly clear at 24 kbit/s Opus: a full minute is ~180 KB. */
const VOICE_BITRATE = 24_000;
const LEVEL_INTERVAL_MS = 60;
/** How many recent levels the live waveform shows. */
export const LIVE_BARS = 40;
const DECODE_TIMEOUT_MS = 1500;

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];

export interface VoiceClip {
  blob: Blob;
  durationMs: number;
  waveform: number[];
}

export type RecorderError = 'denied' | 'unsupported' | 'failed';
export type RecorderPhase = 'idle' | 'starting' | 'recording';

export interface VoiceRecorder {
  phase: RecorderPhase;
  elapsedMs: number;
  /** Most recent loudness readings (0..1), oldest first. */
  levels: number[];
  /** Resolves true once recording has really started; false with an error code otherwise. */
  start(): Promise<true | RecorderError | 'aborted'>;
  /** Ends the recording and returns the clip; null if nothing usable was captured. */
  finish(): Promise<VoiceClip | null>;
  /** Throws the recording away. Safe to call in any phase. */
  cancel(): void;
}

interface Session {
  stream: MediaStream;
  recorder: MediaRecorder;
  chunks: Blob[];
  startedAt: number;
  ctx: AudioContext | null;
  analyser: AnalyserNode | null;
  allLevels: number[];
  timer: ReturnType<typeof setInterval> | null;
}

function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  return MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
}

function errorCode(err: unknown): RecorderError {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'NotSupportedError' || name === 'OverconstrainedError') return 'unsupported';
  return 'failed';
}

/** Peaks from the real audio when it decodes quickly, otherwise from the live meter. */
async function peaksFor(blob: Blob, ctx: AudioContext | null, fallback: number[]): Promise<number[]> {
  if (ctx && ctx.state !== 'closed') {
    try {
      const data = await blob.arrayBuffer();
      const decoded = await Promise.race([
        ctx.decodeAudioData(data),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), DECODE_TIMEOUT_MS)),
      ]);
      if (decoded && decoded.length > 0) return computePeaks(decoded.getChannelData(0), PEAK_COUNT);
    } catch {
      // Not every WebView can decode what its own recorder produced.
    }
  }
  return computePeaks(fallback, PEAK_COUNT);
}

/** `onLimit` receives the clip when the 60 s cap ends the recording by itself. */
export function useVoiceRecorder(onLimit: (clip: VoiceClip | null) => void): VoiceRecorder {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);

  const session = useRef<Session | null>(null);
  /** Guards `start` against a second press landing before React has re-rendered. */
  const busy = useRef(false);
  /** Bumped by every start and cancel, so a slow getUserMedia can tell it is no longer wanted. */
  const generation = useRef(0);
  const onLimitRef = useRef(onLimit);
  onLimitRef.current = onLimit;

  const release = useCallback((s: Session) => {
    if (s.timer) clearInterval(s.timer);
    s.timer = null;
    for (const track of s.stream.getTracks()) track.stop();
    if (s.ctx && s.ctx.state !== 'closed') void s.ctx.close().catch(() => {});
  }, []);

  const reset = useCallback(() => {
    busy.current = false;
    setPhase('idle');
    setElapsedMs(0);
    setLevels([]);
  }, []);

  const cancel = useCallback(() => {
    generation.current += 1;
    const s = session.current;
    session.current = null;
    if (s) {
      s.recorder.onstop = null;
      s.recorder.ondataavailable = null;
      try {
        if (s.recorder.state !== 'inactive') s.recorder.stop();
      } catch {
        // already stopped
      }
      release(s);
    }
    reset();
  }, [release, reset]);

  const finish = useCallback(async (): Promise<VoiceClip | null> => {
    const s = session.current;
    if (!s) {
      // Released before the microphone was ready.
      cancel();
      return null;
    }
    session.current = null;
    generation.current += 1;
    if (s.timer) clearInterval(s.timer);
    s.timer = null;
    const durationMs = Math.min(MAX_VOICE_MS, Math.round(performance.now() - s.startedAt));

    const blob = await new Promise<Blob | null>((resolve) => {
      const done = (): void => {
        resolve(s.chunks.length > 0 ? new Blob(s.chunks, { type: s.recorder.mimeType || s.chunks[0].type }) : null);
      };
      if (s.recorder.state === 'inactive') {
        done();
        return;
      }
      s.recorder.onstop = done;
      // A recorder that never fires `stop` must not leave the composer stuck.
      setTimeout(done, 1500);
      try {
        s.recorder.stop();
      } catch {
        done();
      }
    });

    for (const track of s.stream.getTracks()) track.stop();
    reset();

    let clip: VoiceClip | null = null;
    if (blob && blob.size > 0 && durationMs >= MIN_VOICE_MS) {
      clip = { blob, durationMs, waveform: await peaksFor(blob, s.ctx, s.allLevels) };
    }
    release(s);
    return clip;
  }, [cancel, release, reset]);

  const start = useCallback(async (): Promise<true | RecorderError | 'aborted'> => {
    if (session.current || busy.current) return 'aborted';
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'unsupported';

    busy.current = true;
    const mine = (generation.current += 1);
    setPhase('starting');
    // Recording over music would record the music.
    usePlayer.getState().stop();
    stopVoice();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (err) {
      if (generation.current === mine) reset();
      return errorCode(err);
    }
    if (generation.current !== mine) {
      // The finger lifted (or a permission prompt interrupted the hold) while we waited.
      for (const track of stream.getTracks()) track.stop();
      return 'aborted';
    }

    let recorder: MediaRecorder;
    try {
      const mimeType = pickMime();
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: VOICE_BITRATE });
    } catch (err) {
      for (const track of stream.getTracks()) track.stop();
      reset();
      return errorCode(err);
    }

    const s: Session = {
      stream,
      recorder,
      chunks: [],
      startedAt: performance.now(),
      ctx: null,
      analyser: null,
      allLevels: [],
      timer: null,
    };
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) s.chunks.push(e.data);
    };

    // The meter is a nicety: recording works without it.
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      s.ctx = ctx;
      s.analyser = analyser;
    } catch {
      s.ctx = null;
    }

    try {
      recorder.start(1000);
    } catch (err) {
      release(s);
      reset();
      return errorCode(err);
    }
    s.startedAt = performance.now();
    session.current = s;

    const frame = new Uint8Array(s.analyser?.fftSize ?? 0);
    s.timer = setInterval(() => {
      const elapsed = performance.now() - s.startedAt;
      if (s.analyser) {
        s.analyser.getByteTimeDomainData(frame);
        s.allLevels.push(levelOf(frame));
        setLevels(s.allLevels.slice(-LIVE_BARS));
      }
      setElapsedMs(elapsed);
      if (elapsed >= MAX_VOICE_MS && session.current === s) {
        void finish().then((clip) => onLimitRef.current(clip));
      }
    }, LEVEL_INTERVAL_MS);

    setElapsedMs(0);
    setLevels([]);
    setPhase('recording');
    return true;
  }, [finish, release, reset]);

  // Leaving the conversation, or the app going to the background, ends a recording.
  useEffect(() => {
    const onHide = (): void => {
      if (document.hidden) cancel();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      cancel();
    };
  }, [cancel]);

  return { phase, elapsedMs, levels, start, finish, cancel };
}
