/**
 * The live camera behind CameraScreen. One stream at a time (most phones cannot
 * open both cameras), a still "curtain" whenever nothing live can be shown, and
 * a drawn scene in browsers that have no camera.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cameraUnavailable, classifyCameraError, stopStream } from '@/lib/qr';
import type { ScannerErrorCode } from '@/lib/qr';
import { isNative } from '@/lib/platform';
import { useUi } from '@/state/ui';
import { drawFrame, grabStill, pickVideoType, sourceSize } from './capture';
import type { FrameSource, Still } from './capture';
import { runDemoScene } from './demoScene';

export type Facing = 'environment' | 'user';
export type CameraPhase = 'starting' | 'live' | ScannerErrorCode;

export interface Clip {
  blob: Blob;
  w: number;
  h: number;
}

export const otherFacing = (f: Facing): Facing => (f === 'user' ? 'environment' : 'user');

/** Coming back within this time is instant; after it the camera is given back to the system. */
const KEEP_WARM_MS = 25_000;
/** The second camera of a Double: let exposure and focus settle, but never wait for ever. */
const SETTLE_MIN_MS = 700;
const SETTLE_FRAMES = 12;
const SETTLE_MAX_MS = 2500;
const BUSY_RETRY_MS = 400;

/** `?cam=denied` and the like, to look at the error states without breaking a camera. */
function forcedError(): ScannerErrorCode | null {
  if (!import.meta.env.DEV) return null;
  return new URLSearchParams(location.search).get('cam') as ScannerErrorCode | null;
}

/** A phone must say what is wrong; a desktop browser shows the drawn scene instead. */
function mayUseDemo(code: ScannerErrorCode): boolean {
  if (isNative || forcedError()) return false;
  return import.meta.env.DEV || code === 'no_camera' || code === 'insecure';
}

async function openStream(facing: Facing): Promise<MediaStream> {
  const forced = forcedError();
  if (forced) throw new DOMException('forced', forced === 'denied' ? 'NotAllowedError' : 'NotReadableError');
  const ask = () =>
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    });
  try {
    return await ask();
  } catch (err) {
    if (classifyCameraError(err) !== 'busy') throw err;
    // Android may need a moment to give back the camera that was just closed.
    await new Promise((r) => setTimeout(r, BUSY_RETRY_MS));
    return ask();
  }
}

/** Resolves on the n-th real frame, or after `maxMs`. */
function frames(video: HTMLVideoElement, n: number, minMs: number, maxMs: number): Promise<void> {
  return new Promise((resolve) => {
    let seen = 0;
    let first = 0;
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(end, maxMs);
    const tick = (now: number) => {
      if (over) return;
      first ||= now;
      seen += 1;
      if (seen >= n && now - first >= minMs) end();
      else video.requestVideoFrameCallback(tick);
    };
    video.requestVideoFrameCallback(tick);
  });
}

async function attach(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  video.srcObject = stream;
  await video.play().catch(() => {});
}

function onVisibility(notify: () => void): () => void {
  document.addEventListener('visibilitychange', notify);
  return () => document.removeEventListener('visibilitychange', notify);
}

export interface Camera {
  phase: CameraPhase;
  facing: Facing;
  /** Nothing live to show: the curtain holds the last frame. */
  held: boolean;
  demo: boolean;
  /** The second camera is on, inside the round inset. */
  pairing: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  demoRef: React.RefObject<HTMLCanvasElement | null>;
  curtainRef: React.RefObject<HTMLCanvasElement | null>;
  insetVideoRef: React.RefObject<HTMLVideoElement | null>;
  insetDemoRef: React.RefObject<HTMLCanvasElement | null>;
  flip(): void;
  retry(): void;
  photo(): Still | null;
  /** One camera, then the other. `inset` is null when the second one did not start. */
  pair(): Promise<{ main: Still; inset: Still | null } | null>;
  /** Asks for the microphone ahead of recording. False: the clip will be silent. */
  warmMic(): Promise<boolean>;
  dropMic(): void;
  /** Resolves when `stopClip` is called (or the camera goes away). Null: cannot record here. */
  startClip(): Promise<Clip | null>;
  stopClip(): void;
}

export function useCamera(active: boolean): Camera {
  const [phase, setPhase] = useState<CameraPhase>('starting');
  const [facing, setFacing] = useState<Facing>('environment');
  const [held, setHeld] = useState(true);
  const [demo, setDemo] = useState(false);
  const [pairing, setPairing] = useState(false);
  const hidden = useSyncExternalStore(onVisibility, () => document.hidden);
  // The QR scanner opens its own stream; two at once fail on many phones.
  const scanning = useUi((s) => s.overlays.some((o) => o.kind === 'scan'));

  const videoRef = useRef<HTMLVideoElement>(null);
  const demoRef = useRef<HTMLCanvasElement>(null);
  const curtainRef = useRef<HTMLCanvasElement>(null);
  const insetVideoRef = useRef<HTMLVideoElement>(null);
  const insetDemoRef = useRef<HTMLCanvasElement>(null);

  const stream = useRef<MediaStream | null>(null);
  /** The other camera, only while a Double is being taken. */
  const extra = useRef<MediaStream | null>(null);
  const streamFacing = useRef<Facing>('environment');
  const mic = useRef<MediaStream | null>(null);
  const micJob = useRef<Promise<boolean> | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  /** Only the newest opening may touch the preview. */
  const turn = useRef(0);
  const wanted = active && !hidden && !scanning;
  const now = useRef({ facing, demo, wanted });
  now.current = { facing, demo, wanted };

  const source = (): FrameSource | null => (now.current.demo ? demoRef.current : videoRef.current);

  const hold = useCallback(() => {
    const src = source();
    const curtain = curtainRef.current;
    if (src && curtain) {
      const { w, h } = sourceSize(src);
      if (w && h) {
        const k = Math.min(1, 1080 / Math.max(w, h));
        curtain.width = Math.round(w * k);
        curtain.height = Math.round(h * k);
        drawFrame(curtain, src, now.current.facing === 'user');
      }
    }
    setHeld(true);
  }, []);

  const release = useCallback(() => {
    turn.current += 1;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stopStream(stream.current);
    stopStream(extra.current);
    stream.current = null;
    extra.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const warmMic = useCallback((): Promise<boolean> => {
    if (mic.current?.getAudioTracks()[0]?.readyState === 'live') return Promise.resolve(true);
    if (micJob.current) return micJob.current;
    const job: Promise<boolean> = navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        // Dropped while the phone was still asking: do not keep it open.
        if (micJob.current === job) mic.current = s;
        else stopStream(s);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        if (micJob.current === job) micJob.current = null;
      });
    micJob.current = job;
    return job;
  }, []);

  const dropMic = useCallback(() => {
    micJob.current = null;
    stopStream(mic.current);
    mic.current = null;
  }, []);

  const open = useCallback(
    async (next: Facing) => {
      release();
      const mine = turn.current;
      setPhase((p) => (p === 'live' ? p : 'starting'));
      const fail = (code: ScannerErrorCode) => {
        if (mine !== turn.current) return;
        if (mayUseDemo(code)) {
          setDemo(true);
          setPhase('live');
          setHeld(false);
        } else setPhase(code);
      };
      const missing = forcedError() ? null : cameraUnavailable();
      if (missing) return fail(missing);
      try {
        const s = await openStream(next);
        const video = videoRef.current;
        if (mine !== turn.current || !video) return stopStream(s);
        stream.current = s;
        streamFacing.current = next;
        // A call or another app can take the camera away.
        s.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (stream.current === s) setPhase('busy');
        });
        await attach(video, s);
        await frames(video, 2, 0, 3000);
        if (mine !== turn.current) return;
        setPhase('live');
        setHeld(false);
      } catch (err) {
        fail(classifyCameraError(err));
      }
    },
    [release],
  );

  useEffect(() => {
    if (demo) {
      setHeld(!wanted);
      return;
    }
    if (!wanted) {
      if (recorder.current?.state === 'recording') recorder.current.stop();
      if (stream.current) hold();
      videoRef.current?.pause();
      if (hidden || scanning) {
        release();
        dropMic();
        return;
      }
      const timer = setTimeout(release, KEEP_WARM_MS);
      return () => clearTimeout(timer);
    }
    const alive = stream.current?.getVideoTracks()[0]?.readyState === 'live' && streamFacing.current === facing;
    if (!alive) {
      void open(facing);
      return;
    }
    void videoRef.current?.play().catch(() => {});
    setPhase('live');
    setHeld(false);
  }, [wanted, facing, demo, hidden, scanning]);

  useEffect(
    () => () => {
      release();
      dropMic();
    },
    [],
  );

  // ── the drawn scene ──
  useEffect(() => {
    if (demo && !held && demoRef.current) return runDemoScene(demoRef.current, facing);
  }, [demo, held, facing]);
  useEffect(() => {
    if (demo && pairing && insetDemoRef.current) return runDemoScene(insetDemoRef.current, otherFacing(facing));
  }, [demo, pairing, facing]);

  const flip = useCallback(() => {
    if (recorder.current?.state === 'recording') return;
    hold();
    setFacing((f) => otherFacing(f));
    if (now.current.demo) setTimeout(() => setHeld(false), 160);
  }, [hold]);

  const photo = useCallback((): Still | null => {
    const src = source();
    const still = src && grabStill(src, now.current.facing === 'user');
    if (still) hold();
    return still;
  }, [hold]);

  const pair = useCallback(async () => {
    const main = photo();
    if (!main) return null;
    const second = otherFacing(now.current.facing);
    setPairing(true);
    let inset: Still | null = null;
    try {
      if (now.current.demo) {
        await new Promise((r) => setTimeout(r, 1100));
        if (insetDemoRef.current) inset = grabStill(insetDemoRef.current, second === 'user');
      } else {
        release();
        const mine = turn.current;
        const s = await openStream(second);
        const video = insetVideoRef.current;
        if (mine !== turn.current || !video) stopStream(s);
        else {
          extra.current = s;
          await attach(video, s);
          await frames(video, SETTLE_FRAMES, SETTLE_MIN_MS, SETTLE_MAX_MS);
          if (mine === turn.current) inset = grabStill(video, second === 'user');
          video.pause();
        }
      }
    } catch (err) {
      console.warn('[nibi] second camera', err);
    } finally {
      stopStream(extra.current);
      extra.current = null;
      setPairing(false);
    }
    return { main, inset };
  }, [photo, release]);

  const startClip = useCallback(async (): Promise<Clip | null> => {
    const src = source();
    const picture = now.current.demo ? demoRef.current?.captureStream(30) : stream.current;
    if (!src || !picture || typeof MediaRecorder === 'undefined') return null;
    const tracks = [...picture.getVideoTracks(), ...(mic.current?.getAudioTracks() ?? [])];
    const size = sourceSize(src);
    const chunks: Blob[] = [];
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(new MediaStream(tracks), {
        mimeType: pickVideoType((t) => MediaRecorder.isTypeSupported(t)),
        videoBitsPerSecond: 4_000_000,
      });
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.current = rec;
      rec.start(1000);
    } catch (err) {
      console.warn('[nibi] recorder', err);
      return null;
    }
    return new Promise((resolve) => {
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: (rec.mimeType || 'video/webm').split(';')[0] });
        resolve(blob.size ? { blob, ...size } : null);
      };
    });
  }, []);

  const stopClip = useCallback(() => {
    if (recorder.current?.state !== 'recording') return;
    recorder.current.stop();
    hold();
  }, [hold]);

  return {
    phase,
    facing,
    held,
    demo,
    pairing,
    videoRef,
    demoRef,
    curtainRef,
    insetVideoRef,
    insetDemoRef,
    flip,
    // Not wanted right now: coming back opens it anyway.
    retry: () => {
      if (now.current.wanted) void open(now.current.facing);
    },
    photo,
    pair,
    warmMic,
    dropMic,
    startClip,
    stopClip,
  };
}
