/** Photo pipeline: downscale to something a festival network can carry, plus a tiny placeholder. */

export const PHOTO_MAX_PX = 1280;
export const PHOTO_QUALITY = 0.7;
export const THUMB_PX = 24;

export interface Shot {
  blob: Blob;
  w: number;
  h: number;
  /** ~24 px JPEG data URL, shown blurred until the real photo is there. */
  thumb: string;
}

/** Largest size with the same aspect ratio whose longer side is at most `max`. Never upscales. */
export function fitWithin(w: number, h: number, max: number): { w: number; h: number } {
  const sw = Math.max(1, Math.round(w) || 1);
  const sh = Math.max(1, Math.round(h) || 1);
  const scale = Math.min(1, max / Math.max(sw, sh));
  return { w: Math.max(1, Math.round(sw * scale)), h: Math.max(1, Math.round(sh * scale)) };
}

function canvasOf(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  return { canvas, ctx };
}

function toJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('could not encode photo'))),
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Turns a video frame or a decoded image into the photo we send:
 * at most 1280 px, JPEG ~0.7, with its blurred-placeholder thumbnail.
 * `mirror` bakes in the selfie flip so the photo matches what the preview showed.
 */
export async function makeShot(
  source: CanvasImageSource,
  sourceW: number,
  sourceH: number,
  opts: { mirror?: boolean } = {},
): Promise<Shot> {
  if (sourceW < 2 || sourceH < 2) throw new Error('camera not ready');
  const size = fitWithin(sourceW, sourceH, PHOTO_MAX_PX);
  const { canvas, ctx } = canvasOf(size.w, size.h);
  ctx.imageSmoothingQuality = 'high';
  if (opts.mirror) {
    ctx.translate(size.w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, 0, 0, size.w, size.h);
  const blob = await toJpegBlob(canvas, PHOTO_QUALITY);

  // Drawn from the already-downscaled canvas, so the mirror is not applied twice.
  const small = fitWithin(size.w, size.h, THUMB_PX);
  const thumb = canvasOf(small.w, small.h);
  thumb.ctx.imageSmoothingQuality = 'high';
  thumb.ctx.drawImage(canvas, 0, 0, small.w, small.h);
  return { blob, w: size.w, h: size.h, thumb: thumb.canvas.toDataURL('image/jpeg', 0.5) };
}

/** Decodes a picked file, honouring its EXIF rotation where the browser can. */
export async function shotFromFile(file: Blob): Promise<Shot> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      try {
        return await makeShot(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close();
      }
    } catch {
      // Some WebViews cannot decode HEIC or reject the options bag; try an <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('could not read image'));
      img.src = url;
    });
    return await makeShot(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('could not read file'));
    reader.readAsDataURL(blob);
  });
}
