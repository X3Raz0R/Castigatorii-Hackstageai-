/**
 * Opening cameras and judging whether two of them really run side by side.
 * Some phones can, some refuse, some say yes and freeze the first one, so the
 * only proof is moving pictures from both.
 *
 * Measured on a Galaxy S25: the rear camera must open before the front one, and
 * only certain pairs are allowed (0+1, 0+3). Asking by `facingMode` may pick a
 * rear camera outside those pairs, hence the choice by number.
 */
import { classifyCameraError } from '@/lib/qr';
import type { ScannerErrorCode } from '@/lib/qr';

export type Facing = 'environment' | 'user';

export interface Size {
  width: number;
  height: number;
}

export const FULL: Size = { width: 1920, height: 1080 };
const HD: Size = { width: 1280, height: 720 };

/** Ways to get both cameras running, tried in order. `pause`: close everything first and wait, 0 = just add the front one. */
export const DUAL_TRIES: readonly { size: Size; pause: number }[] = [
  { size: FULL, pause: 0 },
  // A camera closed a moment ago sometimes refuses; a second later it does not.
  { size: FULL, pause: 1000 },
  { size: HD, pause: 1000 },
];
/** The system needs this long to really let go of a camera. */
export const CLOSE_MS = 600;

const BUSY_RETRY_MS = 800;
/** Both cameras must deliver for this long before we believe it. */
const PROOF_MS = 500;
const PROOF_FRAMES = 3;
const FIRST_FRAME_MS = 2500;

// ── what happened, readable over USB: `__nibiCam` in the WebView console ──

interface CamDebug {
  /** Can this phone run both cameras at once? Decided once per app start. */
  dual: 'unknown' | 'yes' | 'no';
  /** Why not, when `no`. */
  why: string;
  /** Cameras by number, as the phone names them, and the two we use. */
  cameras: string[];
  size: Size | null;
  main: MediaTrackSettings | null;
  second: MediaTrackSettings | null;
  log: string[];
}

export const camDebug: CamDebug = { dual: 'unknown', why: '', cameras: [], size: null, main: null, second: null, log: [] };
(globalThis as { __nibiCam?: CamDebug }).__nibiCam = camDebug;

export function note(text: string): void {
  camDebug.log.push(`${Math.round(performance.now())} ${text}`);
  if (camDebug.log.length > 80) camDebug.log.shift();
  console.info('[nibi cam]', text);
}

export const errorText = (err: unknown): string => (err instanceof Error ? `${err.name}: ${err.message}` : String(err));

// ── opening ──

/** `?cam=denied` and the like, to look at the error states without breaking a camera. */
export function forcedError(): ScannerErrorCode | null {
  if (!import.meta.env.DEV) return null;
  return new URLSearchParams(location.search).get('cam') as ScannerErrorCode | null;
}

let chosen: Partial<Record<Facing, string>> = {};

/** Lowest-numbered camera each way: the plain wide one, and the one other cameras may run beside. */
export function pickCameras(devices: readonly Pick<MediaDeviceInfo, 'kind' | 'label' | 'deviceId'>[]): Partial<Record<Facing, string>> {
  const found = devices
    .flatMap((d) => {
      const m = d.kind === 'videoinput' && d.deviceId ? /camera2?\s*(\d+).*facing\s*(back|front)/i.exec(d.label) : null;
      return m ? [{ id: d.deviceId, n: Number(m[1]), facing: (m[2].toLowerCase() === 'back' ? 'environment' : 'user') as Facing }] : [];
    })
    .sort((a, b) => a.n - b.n);
  return { environment: found.find((c) => c.facing === 'environment')?.id, user: found.find((c) => c.facing === 'user')?.id };
}

/** Names are only given once the camera was allowed, so this is asked again until it works. */
async function findCameras(): Promise<void> {
  if (chosen.environment) return;
  const devices = (await navigator.mediaDevices.enumerateDevices?.().catch(() => [])) ?? [];
  chosen = pickCameras(devices);
  camDebug.cameras = devices.filter((d) => d.kind === 'videoinput').map((d) => `${d.label || '?'}${Object.values(chosen).includes(d.deviceId) ? ' *' : ''}`);
}

const ask = (facing: Facing, size: Size): Promise<MediaStream> => {
  const id = chosen[facing];
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: facing } }),
      width: { ideal: size.width },
      height: { ideal: size.height },
      frameRate: { ideal: 30 },
    },
  });
};

/** Opens the camera we always use for this side. */
export async function openCamera(facing: Facing, size: Size = FULL): Promise<MediaStream> {
  const forced = forcedError();
  if (forced) throw new DOMException('forced', forced === 'denied' ? 'NotAllowedError' : 'NotReadableError');
  await findCameras();
  const named = !!chosen[facing];
  const s = await ask(facing, size);
  if (named) return s;
  // The very first time the names come only now. Move to the right camera at once, not when Double is turned on.
  await findCameras();
  const id = chosen[facing];
  if (!id || s.getVideoTracks()[0]?.getSettings().deviceId === id) return s;
  s.getTracks().forEach((t) => t.stop());
  await wait(CLOSE_MS);
  return ask(facing, size);
}

/** The same, with a second try: Android may need a moment to give back the camera that was just closed. */
export async function openStream(facing: Facing, size: Size = FULL): Promise<MediaStream> {
  try {
    return await openCamera(facing, size);
  } catch (err) {
    if (forcedError() || classifyCameraError(err) !== 'busy') throw err;
    await wait(BUSY_RETRY_MS);
    return openCamera(facing, size);
  }
}

// ── frames ──

export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Resolves on the n-th real frame, or after `maxMs`. */
export function frames(video: HTMLVideoElement, n: number, minMs: number, maxMs: number): Promise<void> {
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

export async function attach(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  video.srcObject = stream;
  await video.play().catch(() => {});
}

export interface FrameCounter {
  n: number;
  stop(): void;
}

export function countFrames(video: HTMLVideoElement): FrameCounter {
  let id = 0;
  const counter: FrameCounter = { n: 0, stop: () => video.cancelVideoFrameCallback(id) };
  const tick = () => {
    counter.n += 1;
    id = video.requestVideoFrameCallback(tick);
  };
  id = video.requestVideoFrameCallback(tick);
  return counter;
}

function trackProblem(name: string, stream: MediaStream | null): string | null {
  const track = stream?.getVideoTracks()[0];
  if (track?.readyState !== 'live') return `${name} ended`;
  return track.muted ? `${name} muted` : null;
}

/** Null when both pictures keep moving side by side; otherwise what went wrong. `trusted`: it worked before, a first picture is enough. */
export async function proveBoth(main: HTMLVideoElement, second: HTMLVideoElement, trusted: boolean): Promise<string | null> {
  const a = main.srcObject as MediaStream | null;
  const b = second.srcObject as MediaStream | null;
  const id = a?.getVideoTracks()[0]?.getSettings().deviceId;
  if (id && id === b?.getVideoTracks()[0]?.getSettings().deviceId) return 'same camera twice';
  const two = countFrames(second);
  const deadline = performance.now() + FIRST_FRAME_MS;
  while (!two.n && performance.now() < deadline) await wait(30);
  if (trusted && two.n) {
    two.stop();
    return trackProblem('main', a) ?? trackProblem('second', b);
  }
  const one = countFrames(main);
  const before = two.n;
  await wait(PROOF_MS);
  one.stop();
  two.stop();
  return (
    trackProblem('main', a) ??
    trackProblem('second', b) ??
    (one.n < PROOF_FRAMES ? `main frozen (${one.n} frames)` : two.n - before < PROOF_FRAMES ? `second frozen (${two.n} frames)` : null)
  );
}
