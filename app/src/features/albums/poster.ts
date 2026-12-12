/**
 * Still picture of a video. Android draws a grey play button for a video that
 * has not started, so everywhere a video is not playing we show its first frame.
 */
const ready = new Map<string, string>();
const running = new Map<string, Promise<string | null>>();

const TIMEOUT_MS = 6000;
const MAX_SIDE = 960;

export const cachedPoster = (shotId: string): string | null => ready.get(shotId) ?? null;

export function posterOf(shotId: string, url: string): Promise<string | null> {
  const done = ready.get(shotId);
  if (done) return Promise.resolve(done);
  const busy = running.get(shotId);
  if (busy) return busy;
  const job = firstFrame(url)
    .then((poster) => {
      if (poster) ready.set(shotId, poster);
      return poster;
    })
    .catch(() => null)
    .finally(() => running.delete(shotId));
  running.set(shotId, job);
  return job;
}

async function firstFrame(url: string): Promise<string | null> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (url.startsWith('http')) video.crossOrigin = 'anonymous';
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error('video'));
      };
      video.src = url;
    });
    const k = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * k);
    canvas.height = Math.round(video.videoHeight * k);
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.8));
    return blob && URL.createObjectURL(blob);
  } finally {
    // Frees the decoder; phones have only a few.
    video.removeAttribute('src');
    video.load();
  }
}
