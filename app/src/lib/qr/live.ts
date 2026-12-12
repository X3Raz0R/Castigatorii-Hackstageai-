/** Reads a QR code out of a <video> that is already playing. Opens no camera, keeps no canvas on the main thread. */
import type { LiveAnswer, LiveAsk } from './live.worker';

let worker: Worker | null = null;
let broken = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined';
let seq = 0;
let waiting: { id: number; end(text: string | null): void } | null = null;
/** A VideoFrame only points at the camera's picture; a bitmap is a copy, for a WebView that cannot read the first. */
let copies = typeof VideoFrame === 'undefined';

function start(): Worker {
  const w = new Worker(new URL('./live.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<LiveAnswer>) => {
    if (data.failed) copies = true;
    if (waiting?.id === data.id) waiting.end(data.text);
  };
  w.onerror = () => {
    broken = true;
    waiting?.end(null);
  };
  return w;
}

/** One look at the picture. Null: no code, or nothing to look at. Never more than one at a time. */
export async function readVideo(video: HTMLVideoElement): Promise<string | null> {
  if (broken || waiting || video.readyState < 2 || !video.videoWidth || !video.clientHeight) return null;
  const id = ++seq;
  const done = new Promise<string | null>((end) => {
    waiting = { id, end };
  });
  try {
    const frame = copies ? await createImageBitmap(video) : new VideoFrame(video);
    worker ??= start();
    const ask: LiveAsk = { id, frame, aspect: video.clientWidth / video.clientHeight };
    worker.postMessage(ask, [frame]);
    return await done;
  } catch {
    copies = true;
    return null;
  } finally {
    waiting = null;
  }
}
