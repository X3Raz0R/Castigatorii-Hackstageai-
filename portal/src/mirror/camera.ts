/** The portal's camera and the four trackers behind it. Pictures stay in memory: nothing is saved or sent. */
import { LIGHT, MASK } from './types.ts';
import type { Body, Face, Found, Job, Palm, Seen } from './types.ts';

export type CameraState = 'off' | 'starting' | 'on' | 'missing' | 'refused' | 'broken';

const MAX_SIDE = 1080;
/** What each tracker gets to look at: more pixels cost time and find nobody new. */
const SIDE: Record<Job, number> = { mask: MASK, bodies: 640, faces: 720, hands: 640 };
const JOBS = Object.keys(SIDE) as Job[];
/** The mirror works without this one: the hands are then guessed from the body. */
const EXTRA: Job = 'hands';
/** A tracker that says nothing for this long is dead: start another. */
const DEAD_MS = 8000;
/** Its first answer may wait for shaders to compile; starting over then only starts the wait over. */
const WARM_UP_MS = 40000;

interface Tracker {
  worker: Worker;
  ready: boolean;
  /** When it got the picture it is looking at; 0: free. */
  busySince: number;
  answered: boolean;
}

/** A picture on its way to the mirror. */
interface Picture {
  t: number;
  frame: ImageBitmap;
  cut: { mask: Uint8Array | null; light: Uint8Array } | null;
  /** The face tracker was free and got this very picture too. */
  face: boolean;
}

/** Mean brightness of the clothes in a box of the picture, 0..1; null: hardly any clothes there. */
export function clothLight(mask: Uint8Array, light: Uint8Array, x0: number, y0: number, x1: number, y1: number): number | null {
  const to = (v: number): number => Math.max(0, Math.min(LIGHT, Math.round(v * LIGHT)));
  let sum = 0;
  let n = 0;
  for (let y = to(y0); y < to(y1); y++) {
    for (let x = to(x0); x < to(x1); x++) {
      const at = (Math.floor(((y + 0.5) / LIGHT) * MASK) * MASK + Math.floor(((x + 0.5) / LIGHT) * MASK)) * 4;
      if (mask[at] < 150) continue;
      sum += light[y * LIGHT + x] / 255;
      n++;
    }
  }
  return n > 8 ? sum / n : null;
}

export class Camera {
  state: CameraState = 'off';
  /** The newest tracked picture; whoever takes it must close the bitmap. */
  onSeen: (seen: Seen) => void = () => {};
  onState: (state: CameraState) => void = () => {};
  readonly video = document.createElement('video');
  private readonly trackers = new Map<Job, Tracker>();
  /** Oldest first; at most two: one may wait for its faces while the next is being cut out. */
  private line: Picture[] = [];
  private making = false;
  private bodies: { t: number; list: Body[] } = { t: 0, list: [] };
  private faces: { t: number; list: Face[] } = { t: 0, list: [] };
  private hands: { t: number; list: Palm[] } = { t: 0, list: [] };
  /** The hand model failed to load: not asked again. */
  private noHands = false;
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
    for (const job of JOBS) if (!this.trackers.has(job) && !(job === EXTRA && this.noHands)) this.hire(job);
  }

  private hire(job: Job): void {
    const worker = new Worker(new URL('./tracker.worker.ts', import.meta.url), { type: 'module' });
    const me: Tracker = { worker, ready: false, busySince: 0, answered: false };
    this.trackers.set(job, me);
    worker.onmessage = ({ data }: MessageEvent<Found>) => {
      if ('ready' in data) me.ready = true;
      else if ('error' in data) {
        console.error('[mirror] models', job, data.error);
        if (job === EXTRA) {
          worker.terminate();
          this.trackers.delete(job);
          this.noHands = true;
          return;
        }
        this.set('broken');
      } else {
        me.busySince = 0;
        me.answered = true;
        if (data.job === 'mask') {
          const p = this.line.find((q) => q.t === data.t);
          if (p) p.cut = data;
        } else if (data.job === 'bodies') this.bodies = { t: data.t, list: data.bodies };
        else if (data.job === 'hands') this.hands = { t: data.t, list: data.hands };
        else this.faces = { t: data.t, list: data.faces };
      }
    };
    worker.postMessage({ base: new URL('/mp/', location.href).href, job });
  }

  async start(): Promise<void> {
    this.warm();
    if (this.wanted && (this.state === 'on' || this.state === 'starting')) return;
    this.wanted = true;
    await this.open();
  }

  stop(): void {
    this.wanted = false;
    this.bodies = { t: 0, list: [] };
    this.faces = { t: 0, list: [] };
    this.hands = { t: 0, list: [] };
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
    this.drop();
  }

  private drop(): void {
    for (const p of this.line) p.frame.close();
    this.line = [];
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

  /** Call every frame: hands over a finished picture and sends the next one out. */
  tick(): void {
    const now = performance.now();
    for (const [job, w] of this.trackers) {
      if (!w.busySince || now - w.busySince < (w.answered ? DEAD_MS : WARM_UP_MS)) continue;
      console.warn('[mirror] tracker stuck, starting another:', job);
      w.worker.terminate();
      this.hire(job);
      if (job === 'mask') this.drop();
    }
    // Glasses sit still on a face only if picture and face belong together. So a picture waits for its own
    // faces, but never longer than it takes to cut out the next one: that costs no pictures a second.
    const [first, next] = this.line;
    const coming = first?.face && this.faces.list.length > 0 && this.faces.t < first.t;
    if (first?.cut && (!coming || next?.cut)) this.deliver(this.line.shift()!, now);

    const v = this.video;
    if (this.making || this.line.length > 1 || this.trackers.get('mask')?.busySince || this.state !== 'on' || !v.videoWidth || v.currentTime === this.lastTime) return;
    if (!JOBS.every((job) => job === EXTRA || this.trackers.get(job)?.ready)) return;
    this.lastTime = v.currentTime;
    this.making = true;
    void this.send(now).finally(() => {
      this.making = false;
    });
  }

  /** Every picture is cut out; bodies and faces are read as often as their trackers get free. */
  private async send(t: number): Promise<void> {
    const v = this.video;
    const side = Math.min(v.videoWidth, v.videoHeight);
    const out = Math.min(side, MAX_SIDE);
    const frame = await createImageBitmap(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, { resizeWidth: out, resizeHeight: out });
    // A tracker still loading, or one that is gone, gets nothing; only the hands can be such.
    const free = JOBS.filter((job) => this.trackers.get(job)?.ready && !this.trackers.get(job)!.busySince);
    const small = await Promise.all(free.map((job) => createImageBitmap(frame, { resizeWidth: Math.min(out, SIDE[job]), resizeHeight: Math.min(out, SIDE[job]) })));
    if (!this.wanted || !free.includes('mask')) {
      for (const b of [frame, ...small]) b.close();
      return;
    }
    this.line.push({ t, frame, cut: null, face: free.includes('faces') });
    free.forEach((job, i) => {
      const w = this.trackers.get(job)!;
      w.busySince = performance.now();
      w.worker.postMessage({ frame: small[i], t }, [small[i]]);
    });
  }

  private deliver(p: Picture, now: number): void {
    const { mask, light } = p.cut!;
    for (const found of [this.bodies, this.faces]) for (const one of found.list) one.late = Math.max(0, (p.t - found.t) / 1000);
    if (mask) {
      for (const b of this.bodies.list) {
        const at = [11, 12, 23, 24].map((i) => [b.pose[i * 4], b.pose[i * 4 + 1]]);
        const xs = at.map((q) => q[0]);
        const ys = at.map((q) => q[1]);
        b.shirtLight = clothLight(mask, light, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)) ?? b.shirtLight;
      }
      for (const f of this.faces.list) f.shirtLight = clothLight(mask, light, f.x - f.size * 1.5, f.y + f.size * 1.9, f.x + f.size * 1.5, f.y + f.size * 5) ?? f.shirtLight;
    }
    this.onSeen({ frame: p.frame, mask, maskSize: MASK, bodies: this.bodies.list, faces: this.faces.list, hands: this.hands.list, handsLate: Math.max(0, (p.t - this.hands.t) / 1000), ms: now - p.t });
  }
}
