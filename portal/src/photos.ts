/** Loads shots into GPU textures: one large copy for the throw, one small for collages. */
import { LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Texture, VideoTexture } from 'three';
import type { WebGLRenderer } from 'three';
import type { Shot } from '../../shared/v2.ts';
import { remoteUrl } from './link.ts';

export interface Photo {
  id: string;
  /** Sharp copy, for the photo that fills the ring. */
  full: Texture;
  /** Small copy (the same object for a video). */
  thumb: Texture;
  inset: Texture | null;
  aspect: number;
  insetAspect: number;
  author: string;
  /** Placeholder made in code or a file from public/samples, never a guest's photo. */
  sample: boolean;
}

const FULL = 2560;
const THUMB = 512;
/** Large copies kept; older ones fall back to the small copy. */
const KEEP_FULL = 5;

let renderer: WebGLRenderer;
const cache = new Map<string, Promise<Photo>>();
const recent: Photo[] = [];
/** Clips that still play; older ones stop on their last picture. */
const KEEP_PLAYING = 6;
const playing: (() => void)[] = [];

export function initPhotos(r: WebGLRenderer): void {
  renderer = r;
}

async function fit(source: ImageBitmap, max: number): Promise<ImageBitmap> {
  const k = max / Math.max(source.width, source.height);
  if (k >= 1) return source;
  return createImageBitmap(source, {
    resizeWidth: Math.round(source.width * k),
    resizeHeight: Math.round(source.height * k),
    resizeQuality: 'high',
  });
}

function texture(image: TexImageSource, mips: boolean): Texture {
  const t = new Texture(image);
  t.colorSpace = SRGBColorSpace;
  t.flipY = false; // ImageBitmap ignores it; card.ts flips in the shader instead
  t.generateMipmaps = mips;
  t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  renderer.initTexture(t); // upload now, so the first frame of a throw has nothing to wait for
  return t;
}

export async function photoFromImage(source: ImageBitmap, id: string, author = ''): Promise<Photo> {
  const small = texture(await fit(source, THUMB), true);
  return {
    id,
    full: small,
    thumb: small,
    inset: null,
    aspect: source.width / source.height,
    insetAspect: 1,
    author,
    sample: true,
  };
}

/** The bytes may arrive a moment after the message: keep asking for a few seconds. */
async function fetchBlob(url: string): Promise<Blob> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.blob();
      throw new Error(`${res.status} ${url}`);
    } catch (err) {
      if (i >= 8) throw err;
      await new Promise((r) => setTimeout(r, 150 + i * 150));
    }
  }
}

/** How long a throw may wait for a video's first frame. */
const VIDEO_PATIENCE_MS = 700;

/**
 * Never fails and never waits long: a covered window does not load videos at
 * all, and a phone may record something this browser cannot play. The card flies
 * anyway; the moving picture joins it as soon as there is one.
 */
async function videoTexture(id: string, shape: number): Promise<{ tex: Texture; aspect: number }> {
  const url = remoteUrl(id, 'main');
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous';
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  const play = (): void => void v.play().catch(() => {});
  play();
  // Coming back from under another window.
  document.addEventListener('visibilitychange', play);
  const ok = await new Promise<boolean>((done) => {
    v.onloadeddata = () => done(true);
    v.onerror = () => done(false);
    setTimeout(() => done(true), VIDEO_PATIENCE_MS);
  });
  if (!ok) {
    console.warn('[portal] this browser cannot play', url);
    document.removeEventListener('visibilitychange', play);
    return { tex: texture(await unplayable(shape), true), aspect: shape };
  }
  playing.push(() => {
    cache.delete(id);
    document.removeEventListener('visibilitychange', play);
    v.pause();
    v.removeAttribute('src');
    v.load();
  });
  if (playing.length > KEEP_PLAYING) playing.shift()!();
  const tex = new VideoTexture(v);
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  // Others may stop this clip before it was ever drawn: it keeps at least this picture.
  if (v.readyState >= 2) {
    tex.needsUpdate = true; // without it three uploads nothing yet
    renderer.initTexture(tex);
  }
  return { tex, aspect: v.videoWidth ? v.videoWidth / v.videoHeight : shape };
}

/** A plain card with the portal's ring, in the shape of the clip. */
function unplayable(shape: number): Promise<ImageBitmap> {
  const c = new OffscreenCanvas(Math.round(480 * Math.min(1, shape)), Math.round(480 / Math.max(1, shape)));
  const g = c.getContext('2d')!;
  g.fillStyle = '#2A2225';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#B3A6AA';
  g.lineWidth = 14;
  g.beginPath();
  g.arc(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.22, 0, 7);
  g.stroke();
  return createImageBitmap(c);
}

async function load(shot: Shot, sharp: boolean): Promise<Photo> {
  const photo = { id: shot.id, inset: null, insetAspect: 1, author: shot.authorName, sample: false };
  let out: Photo;
  if (shot.media === 'video') {
    await fetchBlob(remoteUrl(shot.id, 'main')); // waits for the upload; the element then streams it
    const { tex, aspect } = await videoTexture(shot.id, shot.w / shot.h || 0.75);
    out = { ...photo, full: tex, thumb: tex, aspect };
  } else {
    const source = await createImageBitmap(await fetchBlob(remoteUrl(shot.id, 'main')));
    const thumb = texture(await fit(source, THUMB), true);
    out = { ...photo, full: sharp ? texture(await fit(source, FULL), true) : thumb, thumb, aspect: source.width / source.height };
    // Both copies are on the graphics card; a resized original is dead weight.
    if (out.thumb.image !== source && out.full.image !== source) source.close();
  }
  if (shot.double) {
    try {
      const b = await createImageBitmap(await fetchBlob(remoteUrl(shot.id, 'inset')));
      out.inset = texture(await fit(b, THUMB), true);
      out.insetAspect = b.width / b.height;
    } catch (err) {
      console.warn('[portal] second camera missing', err);
    }
  }
  return out;
}

/** `sharp` is for photos about to fill the ring; a wall of two hundred takes the small copy only. */
export function getPhoto(shot: Shot, sharp = true): Promise<Photo> {
  const key = shot.media === 'video' ? shot.id : `${shot.id}:${sharp}`;
  let job = cache.get(key);
  if (!job) {
    job = load(shot, sharp).then((p) => {
      if (p.full !== p.thumb) recent.push(p);
      if (recent.length > KEEP_FULL) {
        const old = recent.shift()!;
        // Thrown again later it must be loaded sharp, not served from here.
        cache.delete(`${old.id}:true`);
        const big = old.full;
        old.full = old.thumb;
        // It may still be on screen for a moment.
        setTimeout(() => big.dispose(), 30_000);
      }
      return p;
    });
    job.catch(() => cache.delete(key));
    cache.set(key, job);
  }
  return job;
}

/**
 * A photo nobody will be shown again: its pictures leave the graphics card, so a
 * festival's worth of them fits. Asked for again, it is loaded again.
 */
export function forget(p: Photo): void {
  if (p.sample) return;
  for (const key of [p.id, `${p.id}:true`, `${p.id}:false`]) cache.delete(key);
  const at = recent.indexOf(p);
  if (at >= 0) recent.splice(at, 1);
  for (const t of new Set([p.full, p.thumb, p.inset])) {
    if (!t) continue;
    const v: unknown = t.image;
    if (v instanceof HTMLVideoElement) {
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    t.dispose();
  }
}
