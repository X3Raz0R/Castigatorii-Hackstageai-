/** Turning a live frame into a file. Pure parts first, DOM parts below. */

/** Longest side of a saved photo. */
export const MAX_SIDE = 1920;
const JPEG_QUALITY = 0.85;

export function captureSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** mp4 first: it carries a duration and plays on the portal laptop and in the gallery. */
const VIDEO_TYPES = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];

export function pickVideoType(supported: (type: string) => boolean): string | undefined {
  return VIDEO_TYPES.find(supported);
}

export type FrameSource = HTMLVideoElement | HTMLCanvasElement;

export function sourceSize(src: FrameSource): { w: number; h: number } {
  return src instanceof HTMLVideoElement ? { w: src.videoWidth, h: src.videoHeight } : { w: src.width, h: src.height };
}

export interface Still {
  blob: Promise<Blob>;
  w: number;
  h: number;
}

/** Copies the frame now; encoding goes on in the background. Null before the first frame. */
export function grabStill(src: FrameSource, mirror: boolean): Still | null {
  const from = sourceSize(src);
  if (!from.w || !from.h) return null;
  const { w, h } = captureSize(from.w, from.h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  drawFrame(canvas, src, mirror);
  const blob = new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', JPEG_QUALITY);
  });
  return { blob, w, h };
}

/** Draws the frame over the whole canvas. A selfie is saved the way it was seen: mirrored. */
export function drawFrame(canvas: HTMLCanvasElement, src: FrameSource, mirror: boolean): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}
