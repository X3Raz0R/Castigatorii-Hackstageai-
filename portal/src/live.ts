/**
 * Films the ring's opening for the phones that watch. Nothing happens while
 * nobody does. The copy stays on the graphics card and a worker shrinks and
 * encodes it, so the portal's own picture never waits.
 */

const SIZE = 640;
const EVERY_MS = 80;
/** A little inside the opening, so the phone can draw its own rim. */
const REACH = 0.985;

const job = `
  const c = new OffscreenCanvas(${SIZE}, ${SIZE});
  const g = c.getContext('2d');
  onmessage = async ({ data }) => {
    try {
      g.drawImage(data, 0, 0, ${SIZE}, ${SIZE});
      data.close();
      const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.74 });
      const bytes = await blob.arrayBuffer();
      postMessage(bytes, [bytes]);
    } catch {
      postMessage(null);
    }
  };
`;

export class Live {
  watchers = 0;
  private readonly worker = new Worker(URL.createObjectURL(new Blob([job], { type: 'text/javascript' })));
  private busySince = 0;
  private last = 0;

  constructor(send: (jpeg: ArrayBuffer) => void) {
    this.worker.onmessage = (e: MessageEvent<ArrayBuffer | null>) => {
      this.busySince = 0;
      if (e.data) send(e.data);
    };
  }

  /** Call in the same task as the drawing: later the canvas is already cleared. */
  film(canvas: HTMLCanvasElement, opening: { x: number; y: number; r: number }): void {
    const now = performance.now();
    if (!this.watchers || now - this.last < EVERY_MS || (this.busySince && now - this.busySince < 2000)) return;
    this.last = now;
    this.busySince = now;
    const r = opening.r * REACH;
    createImageBitmap(canvas, opening.x - r, opening.y - r, r * 2, r * 2, {
      resizeWidth: SIZE,
      resizeHeight: SIZE,
      resizeQuality: 'medium',
    }).then(
      (b) => this.worker.postMessage(b, [b]),
      () => {
        this.busySince = 0;
      },
    );
  }
}
