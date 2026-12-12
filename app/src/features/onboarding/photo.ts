/**
 * Profile photos travel inside the profile row and are drawn on the map for
 * every friend, so they are tiny by contract: a 96 px square JPEG whose data
 * URL is at most 6 KB (`Profile.photo` in shared/contracts.ts).
 */

export const PHOTO_SIZE = 96;
/** Budget for the whole data URL, base64 overhead and header included. */
export const PHOTO_BUDGET_BYTES = 6 * 1024;

export interface EncodeStep {
  /** Side of the square in px. */
  size: number;
  /** JPEG quality 0–1. */
  quality: number;
}

/**
 * Tried in order until one fits. Quality drops first — a soft 96 px face still
 * reads better in a 44 px bubble than a sharp 64 px one — then the size.
 */
export const ENCODE_LADDER: readonly EncodeStep[] = [
  { size: 96, quality: 0.82 },
  { size: 96, quality: 0.72 },
  { size: 96, quality: 0.62 },
  { size: 96, quality: 0.52 },
  { size: 96, quality: 0.42 },
  { size: 96, quality: 0.32 },
  { size: 80, quality: 0.45 },
  { size: 80, quality: 0.32 },
  { size: 64, quality: 0.45 },
  { size: 64, quality: 0.3 },
  { size: 48, quality: 0.3 },
];

/** A data URL is ASCII, so its length is its size on the wire. */
export function dataUrlBytes(dataUrl: string): number {
  return dataUrl.length;
}

export interface Fitted {
  dataUrl: string;
  step: EncodeStep;
  bytes: number;
}

/**
 * Walks the ladder and returns the first encoding within the budget, or null
 * when even the smallest step is too big (the caller falls back to initials).
 * `encode` may return '' to signal that a step could not be produced.
 */
export function fitToBudget(
  encode: (step: EncodeStep) => string,
  budget: number = PHOTO_BUDGET_BYTES,
  ladder: readonly EncodeStep[] = ENCODE_LADDER,
): Fitted | null {
  for (const step of ladder) {
    const dataUrl = encode(step);
    if (dataUrl === '') continue;
    const bytes = dataUrlBytes(dataUrl);
    if (bytes <= budget) return { dataUrl, step, bytes };
  }
  return null;
}

export interface Crop {
  sx: number;
  sy: number;
  side: number;
}

/**
 * Largest centred square. Portrait shots are biased upwards a little, because
 * in a selfie the face sits above the middle of the frame.
 */
export function squareCrop(width: number, height: number): Crop {
  const side = Math.max(0, Math.min(width, height));
  const sx = (width - side) / 2;
  const sy = height > width ? (height - side) * 0.38 : (height - side) / 2;
  return { sx, sy, side };
}

type Drawable = HTMLVideoElement | HTMLImageElement | ImageBitmap;

function dimensions(source: Drawable): { width: number; height: number } {
  if (source instanceof HTMLVideoElement) return { width: source.videoWidth, height: source.videoHeight };
  if (source instanceof HTMLImageElement) return { width: source.naturalWidth, height: source.naturalHeight };
  return { width: source.width, height: source.height };
}

/** Crops, scales and compresses to a `Profile.photo`; '' when nothing fits or the source is empty. */
export function encodeAvatar(source: Drawable, options: { mirror?: boolean } = {}): string {
  const { width, height } = dimensions(source);
  if (width === 0 || height === 0) return '';
  const crop = squareCrop(width, height);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const fitted = fitToBudget(({ size, quality }) => {
    canvas.width = size;
    canvas.height = size;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (options.mirror) {
      // A front camera preview is mirrored; keep the saved photo the way the user saw it.
      ctx.translate(size, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, crop.sx, crop.sy, crop.side, crop.side, 0, 0, size, size);
    ctx.restore();
    try {
      const url = canvas.toDataURL('image/jpeg', quality);
      // Browsers that cannot encode JPEG silently return a PNG.
      return url.startsWith('data:image/jpeg') ? url : '';
    } catch {
      return '';
    }
  });
  return fitted?.dataUrl ?? '';
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('not an image'));
    };
    img.src = url;
  });
}

/** Avatar from a picked file. Rejects when the file is not a readable image. */
export async function avatarFromFile(file: Blob): Promise<string> {
  let source: Drawable;
  let bitmap: ImageBitmap | null = null;
  try {
    // Honours EXIF rotation, which phone photos rely on.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    source = bitmap;
  } catch {
    source = await loadImage(file);
  }
  try {
    const out = encodeAvatar(source);
    if (out === '') throw new Error('could not encode');
    return out;
  } finally {
    bitmap?.close();
  }
}
