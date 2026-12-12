/**
 * The realistic mirror: the camera goes to a live video model (model.ts) and
 * comes back changed, real cloth and real products in real hands. It needs the
 * internet and costs money by the second, so it runs only while someone stands
 * in front, and the mirror made on this laptop is always there behind it.
 */
import { CanvasTexture, Color, LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, VideoTexture } from 'three';
import type { Texture } from 'three';
import type { Eye, World } from '../worlds/world.ts';
import { asReference, keyReady, openModel, PRICE, Refused, Unreached } from './model.ts';
import type { Ask, Engine, Model } from './model.ts';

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

export type RealismState = 'off' | 'connecting' | 'on' | 'waiting' | 'nokey' | 'nocredit' | 'refused' | 'paused' | 'failed';

const W = 1280;
const H = 720;
const SWEEP_S = 1.3;
/** Nobody in front for this long: stop paying. */
const EMPTY_MS = 20_000;
/** Connected, or trying to, and still no picture: that model is not coming. Eden may have to start a machine first. */
const PATIENCE_MS: Record<Engine, number> = { lucy: 20_000, eden: 60_000 };
/** The picture stands still this long: the model died and left the line open. */
const FROZEN_MS = 8000;
/** So many failures in a row, or so long with nobody at the keys, and the bill stops until someone asks again. */
const MAX_FAILS = 4;
const UNATTENDED_MS = 10 * 60_000;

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
  /** Dollars of generated video so far, about. */
  paid = 0;
  engine: Engine = 'lucy';
  looks: Look[] = [...INVENTED, THROWN, ...CHARACTERS];

  private readonly watch: Watch;
  private index = 0;
  private model: Model | null = null;
  private openedAt = 0;
  private feed: MediaStream | null = null;
  /** This connection has shown something. */
  private proven = false;
  private fails = 0;
  private refusals = 0;
  private askedAt = 0;
  private movedAt = 0;
  private lastFrame = 0;
  private attempt = 0;
  private readonly input = document.createElement('canvas');
  private readonly ink = this.input.getContext('2d', { alpha: false })!;
  private readonly output = document.createElement('video');
  private readonly real: CanvasTexture;
  private readonly changed: VideoTexture;
  private readonly wall: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly pictures = new Map<string, Promise<string>>();
  private product: string | null = null;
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
    void this.say(true);
    this.onState();
  }

  /** The photo someone just threw: from now on it is the product. */
  async useProduct(photo: Blob): Promise<void> {
    this.product = await asReference(photo);
    if (this.look.id === 'produs') await this.say(true);
  }

  private async picture(look: Look): Promise<string | null> {
    if (look.id === 'produs') return this.product;
    if (!look.image) return null;
    let p = this.pictures.get(look.image);
    if (!p) {
      p = fetch(look.image).then((r) => {
        if (!r.ok) throw new Error(`${look.image}: HTTP ${r.status}`);
        return r.blob();
      }).then(asReference);
      this.pictures.set(look.image, p);
    }
    return p.catch((err: unknown) => {
      console.warn('[realism] picture', err);
      this.pictures.delete(look.image!);
      return null;
    });
  }

  private async ask(): Promise<Ask> {
    const look = this.look;
    const image = await this.picture(look);
    // Nothing thrown yet, or a model that does not look at pictures: it would invent a product.
    const blind = image ? this.engine === 'eden' : look.id === 'produs';
    const hand = this.handUp && !blind ? look.hand : undefined;
    return { prompt: `${look.always}${hand ? `. ${hand}` : ''}.`, image };
  }

  /** Tells the model what to show now. */
  private async say(fresh: boolean): Promise<void> {
    const { model, look } = this;
    if (!model) return;
    const ask = await this.ask();
    if (model === this.model && look === this.look) model.say(ask, fresh);
  }

  start(): void {
    this.engine = 'lucy';
    this.retry();
  }

  stop(): void {
    this.hangUp();
    this.set('off');
  }

  touch(): void {
    this.askedAt = performance.now();
  }

  /** The other model, when this one is slow or draws badly; after a pause or a top-up, the same one again. */
  swap(): void {
    if (this.state !== 'paused' && this.state !== 'nocredit') this.engine = this.engine === 'lucy' ? 'eden' : 'lucy';
    this.retry();
    this.onState();
  }

  private retry(): void {
    this.emptySince = this.askedAt = performance.now();
    this.fails = this.refusals = 0;
    void this.connect();
  }

  private hangUp(): void {
    this.attempt++;
    this.retryAt = 0;
    this.model?.close();
    this.model = null;
    this.feed?.getTracks().forEach((track) => track.stop());
    this.output.srcObject = null;
  }

  private async connect(): Promise<void> {
    this.hangUp();
    const mine = this.attempt;
    this.proven = false;
    this.set('connecting');
    try {
      if (!(await keyReady())) {
        if (mine === this.attempt) this.set('nokey');
        return;
      }
      const { look, handUp } = this;
      const ask = await this.ask();
      if (mine !== this.attempt) return;
      this.openedAt = this.movedAt = performance.now();
      this.feed = this.input.captureStream(24);
      this.model = openModel(this.engine, this.feed, ask, {
        picture: (stream) => {
          if (mine !== this.attempt) return;
          this.output.srcObject = stream;
          void this.output.play().catch(() => {});
        },
        gone: (why) => mine === this.attempt && this.lost(why),
      });
      // Changed while the picture of the product was loading.
      if (look !== this.look || handUp !== this.handUp) void this.say(true);
    } catch (err) {
      if (mine === this.attempt) this.lost(err);
    }
  }

  private lost(why: unknown): void {
    console.warn(`[realism] ${this.engine}`, why);
    this.hangUp();
    if (why instanceof Refused && why.noCredit) return this.set('nocredit');
    if (why instanceof Refused && ++this.refusals > 1) return this.set('refused');
    if (why instanceof Unreached) {
      this.set('failed');
      this.retryAt = performance.now() + 5000;
      return;
    }
    // One that never showed anything: let the other try.
    if (!this.proven) this.engine = this.engine === 'lucy' ? 'eden' : 'lucy';
    if (++this.fails >= MAX_FAILS) return this.set('paused');
    this.set('failed');
    this.retryAt = performance.now() + 2000;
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

    const here = this.watch.present() > 0;
    if (here) this.emptySince = now;
    const drawn = this.model !== null && this.output.srcObject !== null && this.output.readyState >= 2;
    // Not currentTime: on a live stream it runs on without pictures.
    const frames = this.output.getVideoPlaybackQuality().totalVideoFrames;
    if (frames !== this.lastFrame) {
      this.lastFrame = frames;
      this.movedAt = now;
    }
    if (this.model) this.paid += dt * PRICE[this.engine];
    if (drawn) {
      this.proven = true;
      this.refusals = 0;
      if (now - this.openedAt > 30_000) this.fails = 0;
      this.set('on');
    }
    if (this.model && now - this.movedAt > (this.proven ? FROZEN_MS : PATIENCE_MS[this.engine])) this.lost('no picture');
    if (this.model && now - this.emptySince > EMPTY_MS) {
      this.hangUp();
      this.set('waiting');
    }
    if (this.model && now - this.askedAt > UNATTENDED_MS) {
      this.hangUp();
      this.set('paused');
    }
    if (here && this.state === 'waiting') {
      this.touch();
      void this.connect();
    } else if (here && this.retryAt && now > this.retryAt) void this.connect();
    // A hand must stay up for a moment, and down for longer: every change of words costs the model half a second.
    const up = this.watch.raised();
    if (up === this.handUp) this.handSince = now;
    else if (now - this.handSince > (up ? 220 : 1200)) {
      this.handUp = up;
      this.handSince = now;
      if (this.look.hand) void this.say(false);
    }

    const u = this.wall.material.uniforms;
    u.shown.value = drawn ? Math.min(1, (u.shown.value as number) + dt * 2) : 0;
    u.split.value = this.split ?? -2;
    if (this.sweep < 1) this.sweep = Math.min(1, this.sweep + dt / SWEEP_S);
    u.sweep.value = this.sweep >= 1 ? 9 : this.sweep;
    const c = (u.accent.value as Color).set(this.look.accent);
    this.glow = [0.12 + c.r * 0.3, 0.12 + c.g * 0.3, 0.12 + c.b * 0.3];
  }
}
