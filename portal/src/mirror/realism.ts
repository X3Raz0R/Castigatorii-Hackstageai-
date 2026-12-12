/**
 * The realistic mirror: the camera goes to a live video model (Decart Lucy) and
 * comes back changed, real cloth and real products in real hands. It needs the
 * internet and costs money by the second, so it runs only while someone stands
 * in front, and the mirror made on this laptop is always there behind it.
 */
import { CanvasTexture, Color, LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, VideoTexture } from 'three';
import type { Texture } from 'three';
import { createDecartClient, models } from '@decartai/sdk';
import type { RealTimeClient } from '@decartai/sdk';
import type { Eye, World } from '../worlds/world.ts';

export interface Look {
  id: string;
  title: string;
  sells: string;
  /** What changes all the time. */
  always: string;
  /** Added while a hand is up. */
  hand?: string;
  /** Picture of the garment or product, same origin. */
  image?: string;
  accent: string;
  /** The same change made beforehand on a recording, for when the network fails: recording → result. */
  films?: Record<string, string>;
}

/** Invented brands. Real ones live in public/brands/looks.json, which never goes to GitHub. */
const INVENTED: Look[] = [
  {
    id: 'orbita',
    title: 'Orbita Cola',
    sells: 'Băuturi: ridică mâna, prinzi doza',
    always: "Swap the person's top for an orange cotton t-shirt with the word ORBITA in bold cream letters on the chest",
    hand: 'Add an ice-cold orange soda can with water droplets, held in the raised hand with the fingers wrapped around it',
    accent: '#ff6a2b',
  },
  {
    id: 'kepra',
    title: 'Parfum Kepra',
    sells: 'Parfumuri: ridică mâna, apare sticla',
    always: "Swap the person's top for an elegant black satin shirt, with warm golden evening light on the person",
    hand: 'Add a round glass perfume bottle with amber liquid and a black cap, held in the raised hand with the fingers wrapped around it',
    accent: '#e9c48b',
  },
];

/** Characters nobody has to ask for permission. */
const CHARACTERS: Look[] = [
  {
    id: 'statuie',
    title: 'Statuie de aur',
    sells: 'Muzee, bănci, bijuterii',
    always: 'Substitute every person with a living statue made of polished gold, same pose, same expression, same clothes shape',
    accent: '#ffd27a',
  },
  {
    id: 'headliner',
    title: 'Headlinerul serii',
    sells: 'Artistul din program, cu acordul lui',
    always:
      'Substitute the person with a glamorous fictional pop star: silver metallic hair, mirrored visor glasses, sequined stage jacket. Set the background to a festival main stage at night with beams of light',
    accent: '#b79cff',
  },
];

/** Whatever the last photo thrown on the portal shows. */
const THROWN: Look = {
  id: 'produs',
  title: 'Produsul tău',
  sells: 'Aruncă o poză cu un produs, apoi ridică mâna',
  always: 'Keep the person exactly as they are',
  hand: 'Add the product from the reference image, held in the raised hand with the fingers wrapped around it, same label, same colours, real size',
  accent: '#ff9ecb',
};

export type RealismState = 'off' | 'connecting' | 'on' | 'waiting' | 'nokey' | 'failed' | 'film';

const W = 1280;
const H = 720;
const SWEEP_S = 1.3;
/** Nobody in front for this long: stop paying. */
const EMPTY_MS = 20_000;

export interface Watch {
  video: HTMLVideoElement;
  present: () => number;
  raised: () => boolean;
  /** Keeps the tracker and the sponsor's numbers going. */
  track: (dt: number, t: number, eye: Eye) => void;
}

export class Realism implements World {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 1, 10);
  readonly toned = false;
  glow: [number, number, number] = [0.3, 0.25, 0.25];
  state: RealismState = 'off';
  onState: () => void = () => {};
  /** Left of this the picture stays real, -1..1; null: all changed. */
  split: number | null = null;
  /** Seconds of generated video so far, for the bill. */
  paid = 0;
  looks: Look[] = [...INVENTED, THROWN, ...CHARACTERS];

  private readonly watch: Watch;
  private index = 0;
  private client: RealTimeClient | null = null;
  private attempt = 0;
  private readonly input = document.createElement('canvas');
  private readonly ink = this.input.getContext('2d', { alpha: false })!;
  private readonly output = document.createElement('video');
  private readonly real: CanvasTexture;
  private readonly changed: VideoTexture;
  private readonly wall: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly pictures = new Map<string, Promise<Blob>>();
  private product: Blob | null = null;
  private handUp = false;
  private handSince = 0;
  private sweep = 9;
  private emptySince = 0;
  private drawnAt = 0;
  private retryAt = 0;

  constructor(watch: Watch) {
    this.watch = watch;
    this.input.width = W;
    this.input.height = H;
    this.output.muted = true;
    this.output.playsInline = true;
    this.real = new CanvasTexture(this.input);
    this.changed = new VideoTexture(this.output);
    for (const t of [this.real, this.changed] as Texture[]) {
      t.colorSpace = SRGBColorSpace;
      t.generateMipmaps = false;
      t.minFilter = LinearFilter;
    }
    this.wall = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        depthTest: false,
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.5, 1.0); }`,
        // Both pictures are already mirrored, so letters on a shirt read the right way.
        fragmentShader: /* glsl */ `
          uniform sampler2D real, changed; uniform float shown, split, sweep; uniform vec3 accent; varying vec2 vP;
          void main() {
            vec2 uv = vec2(0.5 + vP.x * 0.5 * ${(H / W).toFixed(5)}, 0.5 + vP.y * 0.5);
            vec3 a = texture2D(real, uv).rgb;
            vec3 col = mix(a, texture2D(changed, uv).rgb, shown);
            float line = 1.1 - sweep * 2.3;
            col += (accent + 0.2) * exp(-abs(vP.y - line) * 40.0) * step(sweep, 1.0);
            if (split > -1.5) {
              col = mix(a, col, step(split, vP.x));
              col = mix(col, vec3(0.94, 0.9, 0.88), smoothstep(0.006, 0.004, abs(vP.x - split)));
            }
            gl_FragColor = vec4(col, 1.0);
          }`,
        uniforms: {
          real: { value: this.real },
          changed: { value: this.changed },
          shown: { value: 0 },
          split: { value: -2 },
          sweep: { value: 9 },
          accent: { value: new Color() },
        },
      }),
    );
    this.wall.frustumCulled = false;
    this.scene.add(this.wall);
    void fetch('/brands/looks.json')
      .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? (r.json() as Promise<Look[]>) : []))
      .then((own) => {
        // Real brands first, when this laptop has them.
        if (own.length) this.looks = [...own, THROWN, ...CHARACTERS];
        this.onState();
      })
      .catch(() => {});
  }

  get look(): Look {
    return this.looks[this.index % this.looks.length];
  }

  /** The untouched, mirrored picture. */
  get before(): HTMLCanvasElement {
    return this.input;
  }

  private set(state: RealismState): void {
    if (this.state === state) return;
    this.state = state;
    this.onState();
  }

  choose(step: number): void {
    this.index = (this.index + step + this.looks.length) % this.looks.length;
    this.sweep = 0;
    if (this.client) void this.say();
    else if (this.state === 'film' || this.state === 'failed' || this.state === 'nokey') {
      this.stopFilm();
      this.playFilm();
    }
    this.onState();
  }

  /** The photo someone just threw: from now on it is the product. */
  async useProduct(photo: Blob): Promise<void> {
    this.product = photo;
    if (this.look.id === 'produs') await this.say();
  }

  private async picture(look: Look): Promise<Blob | null> {
    if (look.id === 'produs') return this.product;
    if (!look.image) return null;
    let p = this.pictures.get(look.image);
    if (!p) {
      p = fetch(look.image).then((r) => {
        if (!r.ok) throw new Error(`${look.image}: HTTP ${r.status}`);
        return r.blob();
      });
      this.pictures.set(look.image, p);
    }
    return p.catch((err: unknown) => {
      console.warn('[realism] picture', err);
      this.pictures.delete(look.image!);
      return null;
    });
  }

  private words(): string {
    const { always, hand } = this.look;
    return `${always}${this.handUp && hand ? `. ${hand}` : ''}.`;
  }

  /** Tells the model what to show now. */
  private async say(): Promise<void> {
    const client = this.client;
    if (!client) return;
    const image = await this.picture(this.look);
    await client.set({ prompt: this.words(), image, enhance: true }).catch((err: unknown) => console.warn('[realism] prompt', err));
  }

  start(): void {
    this.emptySince = performance.now();
    this.retryAt = 0;
    void this.connect();
  }

  stop(): void {
    this.hangUp();
    this.stopFilm();
    this.set('off');
  }

  private hangUp(): void {
    this.attempt++;
    this.client?.disconnect();
    this.client = null;
    if (this.state !== 'film') this.output.srcObject = null;
  }

  private async connect(): Promise<void> {
    this.hangUp();
    const mine = this.attempt;
    this.set('connecting');
    const model = models.realtime('lucy-2.6');
    let noKey = false;
    try {
      const client = createDecartClient({
        // The key itself stays with the relay; this page gets a pass for one minute.
        apiKeyProvider: async () => {
          const res = await fetch('/ai-token', { method: 'POST' });
          noKey = res.status === 404;
          if (!res.ok) throw new Error(`no pass for the model: HTTP ${res.status}`);
          return ((await res.json()) as { apiKey: string }).apiKey;
        },
      });
      const image = await this.picture(this.look);
      const live = await client.realtime.connect(this.input.captureStream(24), {
        model,
        mirror: false,
        onRemoteStream: (stream) => {
          if (mine !== this.attempt) return;
          this.output.srcObject = stream;
          void this.output.play();
        },
        initialState: { prompt: { text: this.words(), enhance: true }, ...(image ? { image } : {}) },
      });
      if (mine !== this.attempt) {
        live.disconnect();
        return;
      }
      this.client = live;
      live.on('generationTick', () => this.set('on'));
      live.on('connectionChange', (s) => {
        if (mine !== this.attempt) return;
        if (s === 'generating' || s === 'connected') this.set('on');
        else if (s === 'disconnected') this.lost();
      });
      live.on('error', (err) => console.warn('[realism]', err));
      live.on('sessionEnded', () => mine === this.attempt && this.lost());
      this.set('on');
    } catch (err) {
      if (mine !== this.attempt) return;
      console.warn('[realism] connect', err);
      this.client = null;
      if (!this.playFilm()) this.set(noKey ? 'nokey' : 'failed');
      this.retryAt = noKey ? 0 : performance.now() + 8000;
    }
  }

  private lost(): void {
    this.client = null;
    this.output.srcObject = null;
    if (!this.playFilm()) this.set('failed');
    this.retryAt = performance.now() + 4000;
  }

  /** No network: the same recording, changed beforehand, plays in step with the one on the left. */
  private playFilm(): boolean {
    const name = this.watch.video.srcObject ? '' : new URL(this.watch.video.currentSrc || location.href).pathname;
    const made = this.look.films?.[name];
    if (!made) return false;
    this.output.srcObject = null;
    this.output.src = made;
    this.output.loop = true;
    void this.output.play().catch(() => {});
    this.set('film');
    return true;
  }

  private stopFilm(): void {
    if (!this.output.src) return;
    this.output.removeAttribute('src');
    this.output.load();
    if (this.state === 'film') this.set('failed');
  }

  update(dt: number, t: number, eye: Eye): void {
    this.watch.track(dt, t, eye);
    const now = performance.now();
    const v = this.watch.video;
    if (v.videoWidth && now - this.drawnAt > 38) {
      this.drawnAt = now;
      const k = Math.max(W / v.videoWidth, H / v.videoHeight);
      const [w, h] = [v.videoWidth * k, v.videoHeight * k];
      this.ink.setTransform(-1, 0, 0, 1, W, 0);
      this.ink.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
      this.real.needsUpdate = true;
    }
    if (this.state === 'film' && Math.abs(this.output.currentTime - v.currentTime) > 0.12) this.output.currentTime = v.currentTime;

    const here = this.watch.present() > 0;
    if (here) this.emptySince = now;
    const live = this.client !== null && this.state === 'on';
    if (live) this.paid += dt;
    if (live && now - this.emptySince > EMPTY_MS) {
      this.hangUp();
      this.set('waiting');
    }
    if (this.state === 'waiting' && here) void this.connect();
    if ((this.state === 'failed' || this.state === 'film') && this.retryAt && now > this.retryAt && here) {
      this.retryAt = now + 20_000;
      void this.connect();
    }
    // A hand must stay up, or down, for a moment: every change of words costs the model half a second.
    const up = this.watch.raised();
    if (up === this.handUp) this.handSince = now;
    else if (now - this.handSince > 220) {
      this.handUp = up;
      this.handSince = now;
      if (this.look.hand) void this.say();
    }

    const u = this.wall.material.uniforms;
    const ready = this.output.readyState >= 2 && (this.state === 'on' || this.state === 'film');
    u.shown.value = ready ? Math.min(1, (u.shown.value as number) + dt * 2) : 0;
    u.split.value = this.split ?? -2;
    if (this.sweep < 1) this.sweep = Math.min(1, this.sweep + dt / SWEEP_S);
    u.sweep.value = this.sweep >= 1 ? 9 : this.sweep;
    const c = (u.accent.value as Color).set(this.look.accent);
    this.glow = [0.12 + c.r * 0.3, 0.12 + c.g * 0.3, 0.12 + c.b * 0.3];
  }
}
