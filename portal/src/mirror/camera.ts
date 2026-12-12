/** The portal's camera and the tracker behind it. Pictures stay in memory: nothing is saved or sent. */
import type { Seen } from './types.ts';

export type CameraState = 'off' | 'starting' | 'on' | 'missing' | 'refused' | 'broken';

const MAX_SIDE = 1080;

export class Camera {
  state: CameraState = 'off';
  /** The newest tracked picture; whoever takes it must close the bitmap. */
  onSeen: (seen: Seen) => void = () => {};
  onState: (state: CameraState) => void = () => {};
  private readonly video = document.createElement('video');
  private worker: Worker | null = null;
  private ready = false;
  private busySince = 0;
  private wanted = false;
  private index = 0;
  private lastTime = -1;

  constructor() {
    this.video.muted = true;
    this.video.playsInline = true;
    navigator.mediaDevices?.addEventListener('devicechange', () => {
      if (this.wanted && this.state !== 'on') void this.open();
    });
  }

  private set(state: CameraState): void {
    this.state = state;
    this.onState(state);
  }

  /** Loads the models before anyone stands in front. */
  warm(): void {
    if (this.worker) return;
    this.worker = new Worker(new URL('./tracker.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<Seen | { ready: true } | { error: string }>) => {
      if ('ready' in data) this.ready = true;
      else if ('error' in data) {
        console.error('[mirror] models', data.error);
        this.set('broken');
      } else {
        this.busySince = 0;
        if (this.wanted) this.onSeen(data);
        else data.frame.close();
      }
    };
    this.worker.postMessage({ base: new URL('/mp/', location.href).href });
  }

  async start(): Promise<void> {
    this.warm();
    if (this.wanted && (this.state === 'on' || this.state === 'starting')) return;
    this.wanted = true;
    await this.open();
  }

  stop(): void {
    this.wanted = false;
    this.close();
    this.set('off');
  }

  /** The next camera, when a better one is plugged in. */
  async next(): Promise<void> {
    this.index++;
    if (this.wanted) await this.open();
  }

  private close(): void {
    for (const track of (this.video.srcObject as MediaStream | null)?.getTracks() ?? []) track.stop();
    this.video.srcObject = null;
  }

  private async open(): Promise<void> {
    this.set('starting');
    this.close();
    const file = new URLSearchParams(location.search).get('film');
    try {
      if (file) {
        // A recording instead of the camera: ?film=/film/people.mp4, same origin only.
        this.video.src = new URL(file, location.origin).pathname;
        this.video.loop = true;
      } else {
        const size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
        let stream = await navigator.mediaDevices.getUserMedia({ video: size });
        // Names are known only after the first yes. Face-unlock cameras see in infrared: never those.
        const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && !/\bIR\b|infrared/i.test(d.label));
        const pick = all[this.index % Math.max(1, all.length)];
        if (pick && stream.getVideoTracks()[0].getSettings().deviceId !== pick.deviceId) {
          for (const t of stream.getTracks()) t.stop();
          stream = await navigator.mediaDevices.getUserMedia({ video: { ...size, deviceId: { exact: pick.deviceId } } });
        }
        if (!this.wanted) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        stream.getVideoTracks()[0].onended = () => {
          if (this.wanted) void this.open();
        };
        this.video.srcObject = stream;
      }
      await this.video.play();
      this.set('on');
    } catch (err) {
      console.warn('[mirror] camera', err);
      this.set((err as DOMException).name === 'NotAllowedError' ? 'refused' : 'missing');
    }
  }

  /** Call every frame: sends the next picture as soon as the tracker is free. */
  tick(): void {
    const v = this.video;
    const now = performance.now();
    if (!this.ready || this.state !== 'on' || !v.videoWidth || v.currentTime === this.lastTime) return;
    if (this.busySince && now - this.busySince < 4000) return;
    this.busySince = now;
    this.lastTime = v.currentTime;
    const side = Math.min(v.videoWidth, v.videoHeight);
    const out = Math.min(side, MAX_SIDE);
    createImageBitmap(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, { resizeWidth: out, resizeHeight: out }).then(
      (frame) => this.worker?.postMessage({ frame, t: now }, [frame]),
      () => {
        this.busySince = 0;
      },
    );
  }
}
