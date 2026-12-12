/** Reads QR codes from camera frames away from the main thread, so the preview never waits for jsQR. */
import jsQR from 'jsqr';
import { nativeDetector } from './detector';

export interface LiveAsk {
  id: number;
  frame: VideoFrame | ImageBitmap;
  /** Width / height of the preview: what it crops away is not looked at. */
  aspect: number;
}
export interface LiveAnswer {
  id: number;
  text: string | null;
  /** The frame could not be read at all. */
  failed?: boolean;
}

/** The middle at full detail, for a small code on a screen far away. */
const CENTRE = 0.6;
const CENTRE_PX = 640;
const WHOLE_PX = 960;
/** Light-on-dark codes are rare and cost a second decoding: only now and then. */
const INVERT_EVERY = 3;

const detector = nativeDetector();

function look(px: number) {
  const canvas = new OffscreenCanvas(px, px);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return {
    draw(frame: VideoFrame | ImageBitmap, w: number, h: number, sw: number, sh: number): void {
      const k = Math.min(1, px / Math.max(sw, sh));
      const [dw, dh] = [Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k))];
      if (canvas.width !== dw || canvas.height !== dh) {
        canvas.width = dw;
        canvas.height = dh;
      }
      ctx?.drawImage(frame, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, dw, dh);
    },
    async read(invert: boolean): Promise<string | null> {
      const codes = await (await detector)?.detect(canvas).catch(() => []);
      if (codes?.[0]?.rawValue) return codes[0].rawValue;
      const image = ctx?.getImageData(0, 0, canvas.width, canvas.height);
      return (image && jsQR(image.data, image.width, image.height, { inversionAttempts: invert ? 'attemptBoth' : 'dontInvert' })?.data) || null;
    },
  };
}

const centre = look(CENTRE_PX);
const whole = look(WHOLE_PX);
let turn = 0;

self.onmessage = async ({ data: { id, frame, aspect } }: MessageEvent<LiveAsk>) => {
  const answer: LiveAnswer = { id, text: null };
  try {
    const [w, h] = 'displayWidth' in frame ? [frame.displayWidth, frame.displayHeight] : [frame.width, frame.height];
    const [vw, vh] = [Math.min(w, h * aspect), Math.min(h, w / aspect)];
    const side = Math.min(vw, vh) * CENTRE;
    centre.draw(frame, w, h, side, side);
    whole.draw(frame, w, h, vw, vh);
    // Before decoding: a camera has only a few frames to lend.
    frame.close();
    const invert = turn++ % INVERT_EVERY === 0;
    answer.text = (await centre.read(invert)) ?? (await whole.read(invert));
  } catch {
    frame.close();
    answer.failed = true;
  }
  self.postMessage(answer);
};
