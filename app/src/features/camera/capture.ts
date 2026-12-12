/** Turning a live frame into a file. Pure parts first, DOM parts below. */

/** Longest side of a saved photo. */
export const MAX_SIDE = 1920;
const JPEG_QUALITY = 0.85;

export function captureSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export type PhotoFormat = '3:4' | '9:16';

/** Width over height. `wide`: the screen is held (or is) landscape, and so is the picture. */
export function aspectOf(format: PhotoFormat, wide: boolean): number {
  const tall = format === '3:4' ? 3 / 4 : 9 / 16;
  return wide ? 1 / tall : tall;
}

/** The centre of the frame that `object-fit: cover` shows in a box of this shape. */
export function cropTo(w: number, h: number, aspect: number): { x: number; y: number; w: number; h: number } {
  const cw = Math.min(w, Math.round(h * aspect));
  const ch = Math.min(h, Math.round(w / aspect));
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch };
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

/** Copies the frame now, cropped to `aspect`; encoding goes on in the background. Null before the first frame. */
export function grabStill(src: FrameSource, mirror: boolean, aspect: number): Still | null {
  const from = sourceSize(src);
  if (!from.w || !from.h) return null;
  const crop = cropTo(from.w, from.h, aspect);
  const { w, h } = captureSize(crop.w, crop.h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  drawFrame(canvas, src, mirror, crop);
  const blob = new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', JPEG_QUALITY);
  });
  return { blob, w, h };
}

/** Draws the frame, or a part of it, over the whole canvas. A selfie is saved the way it was seen: mirrored. */
export function drawFrame(canvas: HTMLCanvasElement, src: FrameSource, mirror: boolean, part = { x: 0, y: 0, ...sourceSize(src) }): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, part.x, part.y, part.w, part.h, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}
