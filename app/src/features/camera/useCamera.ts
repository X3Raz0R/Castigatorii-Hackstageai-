/**
 * The live camera behind CameraScreen. One main stream, a still "curtain"
 * whenever nothing live can be shown, and a drawn scene in browsers that have
 * no camera. For a Double the other camera runs beside it when the phone can do
 * that (streams.ts); otherwise the two take turns and the inset shows the other
 * camera's last picture.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cameraUnavailable, classifyCameraError, stopStream } from '@/lib/qr';
import type { ScannerErrorCode } from '@/lib/qr';
import { isNative } from '@/lib/platform';
import { useUi } from '@/state/ui';
import { drawFrame, grabStill, pickVideoType, sourceSize } from './capture';
import type { FrameSource, Still } from './capture';
import { runDemoScene } from './demoScene';
import { CLOSE_MS, DUAL_TRIES, FULL, attach, camDebug, countFrames, errorText, forcedError, frames, note, openCamera, openStream, proveBoth, wait } from './streams';
import type { Facing, FrameCounter, Size } from './streams';

export type { Facing } from './streams';
export type CameraPhase = 'starting' | 'live' | ScannerErrorCode;

export interface Clip {
  blob: Blob;
  w: number;
  h: number;
}

export const otherFacing = (f: Facing): Facing => (f === 'user' ? 'environment' : 'user');

/** Coming back within this time is instant; after it the camera is given back to the system. */
const KEEP_WARM_MS = 25_000;
/** Taking turns: let exposure and focus of the second camera settle, but never wait for ever. */
const SETTLE_MIN_MS = 700;
const SETTLE_FRAMES = 12;
const SETTLE_MAX_MS = 2500;
/** A camera that stops delivering for this long while both run counts as frozen. */
const FROZEN_MS = 2500;
/** The remembered picture of a camera, only ever shown in the small inset. */
const MEMORY_PX = 480;

/** A phone must say what is wrong; a desktop browser shows the drawn scene instead. */
function mayUseDemo(code: ScannerErrorCode): boolean {
  if (isNative || forcedError()) return false;
  return import.meta.env.DEV || code === 'no_camera' || code === 'insecure';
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
  /** Both cameras are live: one press takes both pictures at the same moment. */
  dual: boolean;
  /** Taking turns: the second camera is on now, inside the inset. */
  pairing: boolean;
  /** The inset has a remembered picture of the other camera. */
  remembered: boolean;
  /** There is no other camera to show. */
  alone: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  demoRef: React.RefObject<HTMLCanvasElement | null>;
  curtainRef: React.RefObject<HTMLCanvasElement | null>;
  insetVideoRef: React.RefObject<HTMLVideoElement | null>;
  insetDemoRef: React.RefObject<HTMLCanvasElement | null>;
  insetStillRef: React.RefObject<HTMLCanvasElement | null>;
  flip(): void;
  retry(): void;
  /** `aspect`: the shape on screen, width over height. */
  photo(aspect: number): Still | null;
  /** Both at once when `dual`, otherwise one after the other. `inset` is square, and is null when the second one did not start. */
  pair(aspect: number): Promise<{ main: Still; inset: Still | null } | null>;
  /** Asks for the microphone ahead of recording. False: the clip will be silent. */
  warmMic(): Promise<boolean>;
  dropMic(): void;
  /** Resolves when `stopClip` is called (or the camera goes away). Null: cannot record here. */
  startClip(): Promise<Clip | null>;
  stopClip(): void;
}

/** `double`: the inset is on screen, keep the other camera ready for it. */
export function useCamera(active: boolean, double: boolean): Camera {
  const [phase, setPhase] = useState<CameraPhase>('starting');
  const [facing, setFacing] = useState<Facing>('environment');
  const [held, setHeld] = useState(true);
  const [demo, setDemo] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [beside, setBeside] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const [alone, setAlone] = useState(false);
  /** Changes whenever a new main stream is on screen; 0 while there is none. */
  const [ready, setReady] = useState(0);
  const hidden = useSyncExternalStore(onVisibility, () => document.hidden);
  // The QR scanner opens its own stream; two at once fail on many phones.
  const scanning = useUi((s) => s.overlays.some((o) => o.kind === 'scan'));

  const videoRef = useRef<HTMLVideoElement>(null);
  const demoRef = useRef<HTMLCanvasElement>(null);
  const curtainRef = useRef<HTMLCanvasElement>(null);
  const insetVideoRef = useRef<HTMLVideoElement>(null);
  const insetDemoRef = useRef<HTMLCanvasElement>(null);
  const insetStillRef = useRef<HTMLCanvasElement>(null);

  const stream = useRef<MediaStream | null>(null);
  /** The other camera, in the inset. */
  const extra = useRef<MediaStream | null>(null);
  const streamFacing = useRef<Facing>('environment');
  const mic = useRef<MediaStream | null>(null);
  const micJob = useRef<Promise<boolean> | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  /** Only the newest opening may touch the preview. */
  const turn = useRef(0);
  /** The same for the camera beside it. */
  const besideTurn = useRef(0);
  const besideRef = useRef(false);
  const mainSize = useRef<Size>(FULL);
  /** Trying things out: a main camera that dies now is an answer, not an accident. */
  const probing = useRef(false);
  /** The main camera was stopped to start a pair or to peek, and is not back in view yet. */
  const torn = useRef(false);
  /** Both ran together at least once, so a later refusal is worth another try. */
  const everBoth = useRef(false);
  /** Last picture of each camera, as shown (selfies mirrored). */
  const memory = useRef<Partial<Record<Facing, HTMLCanvasElement>>>({});
  /** Double was just turned on: the remembered picture may be old. */
  const stale = useRef(true);
  const wanted = active && !hidden && !scanning;
  const now = useRef({ facing, demo, wanted, double });
  now.current = { facing, demo, wanted, double };

  const source = (): FrameSource | null => (now.current.demo ? demoRef.current : videoRef.current);

  const remember = useCallback((facing: Facing, src: FrameSource) => {
    const { w, h } = sourceSize(src);
    if (!w || !h) return;
    const k = Math.min(1, MEMORY_PX / Math.min(w, h));
    const canvas = (memory.current[facing] ??= document.createElement('canvas'));
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    drawFrame(canvas, src, facing === 'user');
  }, []);

  /** Puts the other camera's last picture in the inset. */
  const recall = useCallback((facing: Facing) => {
    const from = memory.current[facing];
    const to = insetStillRef.current;
    if (from && to) {
      to.width = from.width;
      to.height = from.height;
      to.getContext('2d')?.drawImage(from, 0, 0);
    }
    setRemembered(!!from && !!to);
  }, []);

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
        if (!now.current.demo) remember(now.current.facing, src);
      }
    }
    setHeld(true);
  }, [remember]);

  const stopBeside = useCallback(() => {
    besideTurn.current += 1;
    besideRef.current = false;
    const video = insetVideoRef.current;
    if (extra.current && video) remember(otherFacing(now.current.facing), video);
    stopStream(extra.current);
    extra.current = null;
    // A paused video would keep its last frame and show it the next time.
    if (video) video.srcObject = null;
    setBeside(false);
  }, [remember]);

  const release = useCallback(() => {
    turn.current += 1;
    torn.current = false;
    setReady(0);
    stopBeside();
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stopStream(stream.current);
    stream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, [stopBeside]);

  const warmMic = useCallback((): Promise<boolean> => {
    // A plain http page has no mediaDevices at all.
    if (!navigator.mediaDevices?.getUserMedia) return Promise.resolve(false);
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

  /** Makes this stream the main one. */
  const adopt = useCallback((s: MediaStream, facing: Facing, size: Size) => {
    stream.current = s;
    streamFacing.current = facing;
    mainSize.current = size;
    const track = s.getVideoTracks()[0];
    camDebug.main = track?.getSettings() ?? null;
    track?.addEventListener('ended', () => {
      if (probing.current || (stream.current !== s && extra.current !== s)) return;
      // Two cameras were too much after all. Otherwise: a call or another app took it.
      if (besideRef.current) giveUpDual.current('a camera ended later');
      else if (stream.current === s) setPhase('busy');
    });
  }, []);

  /** Opens the main camera into the preview. False when something newer took over. */
  const openMain = useCallback(
    async (facing: Facing, size: Size): Promise<boolean> => {
      const mine = turn.current;
      const s = await openStream(facing, size);
      const video = videoRef.current;
      if (mine !== turn.current || !video) {
        stopStream(s);
        return false;
      }
      adopt(s, facing, size);
      await attach(video, s);
      await frames(video, 2, 0, 3000);
      return mine === turn.current;
    },
    [adopt],
  );
  const giveUpDual = useRef((_why: string): void => {});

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
        // Two cameras, front one big: the rear one has to open first, so the pair opens as a whole.
        if (now.current.double && camDebug.dual !== 'no' && next === 'user') return setReady(mine);
        if (!(await openMain(next, (now.current.double && camDebug.size) || FULL))) return;
        setReady(mine);
        setPhase('live');
        // Covered by the map or a screen while it was starting: stay warm behind the curtain.
        if (!now.current.wanted) {
          hold();
          videoRef.current?.pause();
          return;
        }
        setHeld(false);
      } catch (err) {
        fail(classifyCameraError(err));
      }
    },
    [release, hold, openMain],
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
      if (now.current.double && camDebug.dual !== 'no' && facing === 'user') {
        // Coming back means opening both again, rear first: a warm front camera would only be in the way.
        release();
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
    const video = videoRef.current;
    const mine = turn.current;
    void video?.play().catch(() => {});
    setPhase('live');
    // A resumed or swapped picture needs a moment; the curtain hides the gap.
    if (video) void frames(video, 1, 0, 500).then(() => mine === turn.current && now.current.wanted && setHeld(false));
  }, [wanted, facing, demo, hidden, scanning]);

  // ── the other camera, while Double is on ──

  /** Gets both cameras running. Null when it works, otherwise why not. */
  const runBoth = useCallback(
    async (size: Size, pause: number, current: () => boolean): Promise<string | null> => {
      const view = videoRef.current;
      const inset = insetVideoRef.current;
      if (!view || !inset) return 'no view';
      const { facing } = now.current;
      /** Every opened camera is put where `release` finds it before anything else is awaited. */
      const take = async (side: Facing): Promise<boolean> => {
        const s = await openCamera(side, size);
        if (!current()) {
          stopStream(s);
          return false;
        }
        if (side === facing) adopt(s, side, size);
        else {
          extra.current = s;
          camDebug.second = s.getVideoTracks()[0]?.getSettings() ?? null;
        }
        return true;
      };
      try {
        const running = stream.current?.getVideoTracks()[0]?.readyState === 'live' && facing === 'environment' && mainSize.current === size;
        if (!running || pause) {
          hold();
          torn.current = true;
          stopStream(stream.current);
          stopStream(extra.current);
          await wait(pause || CLOSE_MS);
          if (!current() || !(await take('environment'))) return 'stopped';
        }
        if (!(await take('user'))) return 'stopped';
        await Promise.all([attach(inset, extra.current as MediaStream), view.srcObject === stream.current ? null : attach(view, stream.current as MediaStream)]);
        return await proveBoth(view, inset, camDebug.dual === 'yes');
      } catch (err) {
        return errorText(err);
      }
    },
    [hold, adopt],
  );

  /** Taking turns: borrow the preview for a moment to see what the other camera sees. */
  const peek = useCallback(
    async (current: () => boolean): Promise<void> => {
      const inset = insetVideoRef.current;
      const { facing } = now.current;
      const other = otherFacing(facing);
      if (!inset) return;
      hold();
      torn.current = true;
      stopStream(stream.current);
      try {
        const s = await openStream(other, FULL);
        if (!current()) return stopStream(s);
        extra.current = s;
        await attach(inset, s);
        await frames(inset, 4, 250, 1500);
        if (!current()) return;
        remember(other, inset);
        recall(other);
        setAlone(false);
      } catch (err) {
        note(`peek failed: ${errorText(err)}`);
        setAlone(true);
      } finally {
        if (current()) {
          stopStream(extra.current);
          extra.current = null;
          inset.srcObject = null;
        }
      }
    },
    [hold, remember, recall],
  );

  const startBeside = useCallback(async () => {
    const run = ++besideTurn.current;
    const mine = turn.current;
    const current = () => run === besideTurn.current && mine === turn.current;
    const { facing } = now.current;
    recall(otherFacing(facing));
    probing.current = true;
    try {
      if (camDebug.dual !== 'no') {
        const problems: string[] = [];
        for (const { size, pause } of DUAL_TRIES) {
          const why = await runBoth(size, pause, current);
          if (!current()) return;
          if (!why) {
            if (camDebug.dual === 'unknown') note(`both cameras run at ${size.width}`);
            camDebug.dual = 'yes';
            camDebug.size = size;
            everBoth.current = true;
            besideRef.current = true;
            setBeside(true);
            torn.current = false;
            setPhase('live');
            setHeld(false);
            return;
          }
          note(`both at ${size.width}: ${why}`);
          problems.push(why);
          stopStream(extra.current);
          extra.current = null;
        }
        camDebug.dual = 'no';
        camDebug.size = null;
        camDebug.why = problems.join(' | ');
        stale.current = true;
      }
      if (stale.current || !memory.current[otherFacing(facing)]) {
        stale.current = false;
        await peek(current);
        if (!current()) return;
      }
      const alive = stream.current?.getVideoTracks()[0]?.readyState === 'live';
      if (!alive || mainSize.current !== FULL) {
        stopStream(stream.current);
        if (!(await openMain(facing, FULL))) return;
      }
      torn.current = false;
      setPhase('live');
      setHeld(false);
    } catch (err) {
      note(`main did not come back: ${errorText(err)}`);
      if (current()) setPhase(classifyCameraError(err));
    } finally {
      if (current()) probing.current = false;
    }
  }, [runBoth, peek, openMain, recall]);

  giveUpDual.current = (why) => {
    note(why);
    camDebug.dual = 'no';
    camDebug.why = why;
    camDebug.size = null;
    hold();
    void open(now.current.facing);
  };

  useEffect(() => {
    if (!double) return;
    stale.current = true;
    if (camDebug.dual === 'no' && everBoth.current) camDebug.dual = 'unknown';
  }, [double]);

  useEffect(() => {
    if (demo || !ready || !wanted) return;
    if (!double) {
      // A smaller main picture was only for running two; a torn one was switched off halfway through starting them.
      if (mainSize.current !== FULL || torn.current || !stream.current) void open(facing);
      return;
    }
    void startBeside();
    return () => {
      probing.current = false;
      stopBeside();
    };
    // Not `facing`: a swap of two live cameras keeps both running.
  }, [double, wanted, demo, ready]);

  // Some phones open both and freeze one a little later.
  useEffect(() => {
    if (!beside) return;
    const counters = [videoRef.current, insetVideoRef.current].flatMap((v): FrameCounter[] => (v ? [countFrames(v)] : []));
    let seen = counters.map(() => -1);
    const watch = setInterval(() => {
      const frozen = counters.findIndex((c, i) => c.n === seen[i]);
      seen = counters.map((c) => c.n);
      if (frozen >= 0) giveUpDual.current(`${frozen ? 'second' : 'main'} froze later`);
    }, FROZEN_MS);
    return () => {
      clearInterval(watch);
      counters.forEach((c) => c.stop());
    };
  }, [beside]);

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
    if (demo && double && insetDemoRef.current) return runDemoScene(insetDemoRef.current, otherFacing(facing));
  }, [demo, double, facing]);

  const flip = useCallback(() => {
    if (recorder.current?.state === 'recording') return;
    hold();
    const [main, inset] = [videoRef.current, insetVideoRef.current];
    if (besideRef.current && main && inset) {
      // Both are running: only the views trade places, the cameras never stop.
      remember(otherFacing(now.current.facing), inset);
      [stream.current, extra.current] = [extra.current, stream.current];
      streamFacing.current = otherFacing(now.current.facing);
      recall(now.current.facing);
      void attach(main, stream.current as MediaStream);
      void attach(inset, extra.current as MediaStream);
    } else if (now.current.double && !now.current.demo) recall(now.current.facing);
    setFacing((f) => otherFacing(f));
    if (now.current.demo) setTimeout(() => setHeld(false), 160);
  }, [hold, remember, recall]);

  const photo = useCallback((aspect: number): Still | null => {
    const src = source();
    const still = src && grabStill(src, now.current.facing === 'user', aspect);
    if (still) hold();
    return still;
  }, [hold]);

  const pair = useCallback(async (aspect: number) => {
    const second = otherFacing(now.current.facing);
    // The other camera is on its way back after a review: worth a short wait.
    if (camDebug.dual === 'yes' && !now.current.demo) for (let i = 0; i < 60 && !besideRef.current; i++) await wait(50);
    if (now.current.demo || besideRef.current) {
      const from = now.current.demo ? insetDemoRef.current : insetVideoRef.current;
      const inset = from && grabStill(from, second === 'user', 1);
      const main = photo(aspect);
      return main && { main, inset };
    }
    const main = photo(aspect);
    if (!main) return null;
    setPairing(true);
    let inset: Still | null = null;
    try {
      release();
      const mine = turn.current;
      const s = await openStream(second);
      const video = insetVideoRef.current;
      if (mine !== turn.current || !video) stopStream(s);
      else {
        extra.current = s;
        await attach(video, s);
        await frames(video, SETTLE_FRAMES, SETTLE_MIN_MS, SETTLE_MAX_MS);
        if (mine === turn.current) inset = grabStill(video, second === 'user', 1);
      }
    } catch (err) {
      note(`second camera of a Double: ${errorText(err)}`);
    } finally {
      stopBeside();
      recall(second);
      setPairing(false);
    }
    return { main, inset };
  }, [photo, release, stopBeside, recall]);

  const startClip = useCallback(async (): Promise<Clip | null> => {
    // Something covered the camera while the microphone was opening.
    if (!now.current.wanted) return null;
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
    dual: demo ? double : beside,
    pairing,
    remembered,
    alone,
    videoRef,
    demoRef,
    curtainRef,
    insetVideoRef,
    insetDemoRef,
    insetStillRef,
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
