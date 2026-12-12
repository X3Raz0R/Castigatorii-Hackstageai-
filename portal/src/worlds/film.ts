/** A real recording that fills the ring and answers to the viewer's eye like a window does. */
import { CanvasTexture, LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Texture, Vector2, Vector4, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import { painted, seeded } from './kit.ts';
import type { Eye, World } from './world.ts';

export interface FilmSpec {
  /** Served by the relay; scripts/models.mjs fetches it. */
  src: string;
  name: string;
  /** Part of the picture's height that fits in the ring, and the middle of that part (0..1, from the lower left). */
  share: number;
  at: [number, number];
  gain: number;
  /** Height of the horizon in the recording, 0..1 from below: under it things come closer. */
  horizon: number;
  /** How far the camera's own slow slide carries the distance from the first picture to the last, in parts of the
   *  picture. Taken out again, so the end melts into the start without a double image. */
  drift: [number, number];
}

/** The end of the recording melts into its start over this many seconds. */
const MELT_S = 1.2;
/** How far the distance moves when the viewer does, in parts of the picture's height; what is near moves less. */
const FAR = 0.05;
const NEAR = 0.012;

const shader = /* glsl */ `
  uniform sampler2D a, b, sky;
  uniform float melt, shown, gain, horizon;
  uniform vec4 crop; // middle, half size, in parts of the picture
  uniform vec2 eye;
  uniform vec4 drift; // of a, of b
  varying vec2 vP;
  vec3 light(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
  void main() {
    vec2 uv = crop.xy + vP * crop.zw;
    float far = mix(${NEAR}, ${FAR}, smoothstep(horizon - 0.42, horizon, uv.y));
    uv -= eye * vec2(far * crop.z / crop.w, far * 0.55);
    vec3 film = light(mix(texture2D(a, uv + drift.xy).rgb, texture2D(b, uv + drift.zw).rgb, melt)) * gain;
    vec3 none = light(texture2D(sky, vP * 0.5 + 0.5 - eye * 0.012).rgb);
    vec3 c = mix(none, film, shown);
    float r = length(vP);
    c *= 1.0 - 0.55 * smoothstep(0.68, 1.02, r);
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** Sixteen patches of the picture, read back twice a second: what light falls on the ring. */
const meter = /* glsl */ `
  uniform sampler2D a;
  varying vec2 vP;
  void main() {
    vec3 c = vec3(0.0);
    for (int i = 0; i < 49; i++) c += pow(texture2D(a, vP * 0.5 + 0.5 + (vec2(i % 7, i / 7) / 6.0 - 0.5) * 0.22).rgb, vec3(2.2));
    gl_FragColor = vec4(sqrt(c / 49.0), 1.0);
  }
`;
const flat = /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const ease = (k: number): number => k * k * (3 - 2 * k);

/** One of the two copies that take turns. */
class Reel {
  readonly video = document.createElement('video');
  readonly texture = new Texture<HTMLVideoElement>(this.video);
  private drawn = -1;
  private calledAt = 0;

  constructor(src: string) {
    const { video, texture } = this;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.disableRemotePlayback = true;
    texture.generateMipmaps = false;
    texture.minFilter = texture.magFilter = LinearFilter;
    video.src = src;
    const onFrame = (): void => {
      this.calledAt = performance.now();
      this.upload();
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
  }

  private upload(): void {
    const { video, texture } = this;
    if (video.readyState < 2 || video.currentTime === this.drawn) return;
    this.drawn = video.currentTime;
    video.width = video.videoWidth; // three.js sizes the texture from these
    video.height = video.videoHeight;
    texture.needsUpdate = true;
  }

  get ready(): boolean {
    return this.drawn >= 0;
  }

  get left(): number {
    const { duration, currentTime } = this.video;
    return Number.isFinite(duration) ? duration - currentTime : Infinity;
  }

  play(): void {
    if (this.video.paused && !this.video.ended) void this.video.play().catch(() => {});
    // A covered window gets no frame calls, but phones may still be watching it.
    if (performance.now() - this.calledAt > 300) this.upload();
  }

  rewind(): void {
    this.video.pause();
    this.video.currentTime = 0;
  }
}

export class Film implements World {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera();
  readonly toned = false;
  readonly glow: [number, number, number] = [0.12, 0.12, 0.2];
  readonly spec: FilmSpec;
  /** 'missing' when the file is not on this laptop: the sky stays. */
  state: 'loading' | 'playing' | 'missing' = 'loading';
  private readonly onState: () => void;
  private readonly screen: Mesh<PlaneGeometry, ShaderMaterial>;
  private reels: [Reel, Reel] | null = null;
  private shown = 0;
  private aim: [number, number, number] = [0.12, 0.12, 0.2];
  private measuredAt = 0;
  private readonly patches = new WebGLRenderTarget(4, 4, { depthBuffer: false });
  private readonly seen = new Uint8Array(64);
  private readonly meter = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({ depthTest: false, toneMapped: false, vertexShader: flat, fragmentShader: meter, uniforms: { a: { value: null } } }),
  );

  constructor(spec: FilmSpec, onState: () => void) {
    this.spec = spec;
    this.onState = onState;
    this.meter.frustumCulled = false;
    this.screen = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader: flat,
        fragmentShader: shader,
        uniforms: {
          a: { value: null },
          b: { value: null },
          sky: { value: this.paintSky() },
          melt: { value: 0 },
          shown: { value: 0 },
          gain: { value: spec.gain },
          horizon: { value: spec.horizon },
          crop: { value: new Vector4(0.5, 0.5, 0.5, 0.5) },
          eye: { value: new Vector2() },
          drift: { value: new Vector4() },
        },
      }),
    );
    this.screen.frustumCulled = false;
    this.scene.add(this.screen);
    void this.load();
  }

  /** Kept whole in memory: the loop never waits for the disk or the relay. */
  private async load(): Promise<void> {
    try {
      const res = await fetch(this.spec.src);
      const blob = await res.blob();
      if (!res.ok || !blob.type.startsWith('video/')) throw new Error(`HTTP ${res.status}`);
      const src = URL.createObjectURL(blob);
      this.reels = [new Reel(src), new Reel(src)];
      for (const r of this.reels) {
        r.video.onerror = () => {
          this.reels = null;
          this.set('missing');
        };
      }
      this.set('playing');
    } catch (err) {
      console.warn('[film]', this.spec.src, err, 'npm run models');
      this.set('missing');
    }
  }

  private set(state: Film['state']): void {
    this.state = state;
    this.onState();
  }

  private paintSky(): CanvasTexture {
    const draw = (g: CanvasRenderingContext2D): void => {
      const s = g.createLinearGradient(0, 0, 0, 1024);
      s.addColorStop(0, '#0b0d1c');
      s.addColorStop(0.62, '#1c1a33');
      s.addColorStop(1, '#4a2c3c');
      g.fillStyle = s;
      g.fillRect(0, 0, 1024, 1024);
      const r = seeded(7);
      g.fillStyle = '#f7f0f2';
      for (let i = 0; i < 150; i++) {
        g.globalAlpha = 0.15 + r() * 0.6;
        g.beginPath();
        g.arc(r() * 1024, r() * 700, 0.6 + r() * 1.5, 0, 7);
        g.fill();
      }
      g.globalAlpha = this.state === 'missing' ? 1 : 0;
      g.textAlign = 'center';
      g.font = "560 92px 'Unbounded Variable', sans-serif";
      g.fillText(this.spec.name, 512, 540, 820);
      g.globalAlpha = 1;
    };
    const t = painted(1024, 1024, draw);
    // Again once the font is here and the recording is known to be missing.
    this.repaint = () => {
      draw((t.image as HTMLCanvasElement).getContext('2d')!);
      t.needsUpdate = true;
    };
    t.colorSpace = ''; // the shader turns it to light itself, like the recording
    return t;
  }
  private repaint = (): void => {};
  private named = false;

  update(dt: number, _t: number, eye: Eye): void {
    const u = this.screen.material.uniforms;
    (u.eye.value as Vector2).set(eye.x, eye.y);
    if (this.state === 'missing' && !this.named) {
      this.named = true;
      void document.fonts.load("560 92px 'Unbounded Variable'").finally(() => this.repaint());
    }
    this.shown = Math.max(0, Math.min(1, this.shown + (this.reels?.[0].ready ? dt : -dt) / 0.8));
    u.shown.value = ease(this.shown);
    if (this.reels) this.run(this.reels, u);
    const k = 1 - Math.exp(-dt * 2.5);
    for (const i of [0, 1, 2]) this.glow[i] += (this.aim[i] - this.glow[i]) * k;
  }

  private run(reels: [Reel, Reel], u: ShaderMaterial['uniforms']): void {
    const [now, next] = reels;
    now.play();
    let melt = 0;
    if (now.left < MELT_S) {
      next.play();
      // Until the other copy has a picture, the last frame of this one stays.
      if (next.ready && next.video.currentTime > 0) melt = ease(Math.max(0, Math.min(1, 1 - now.left / MELT_S)));
      if (now.video.ended || now.left < 0.04) {
        this.reels = [next, now];
        now.rewind();
      }
    }
    const [front, back] = this.reels!;
    u.a.value = front.texture;
    u.b.value = back.ready ? back.texture : front.texture;
    u.melt.value = front === now ? melt : 0;

    const slid = (r: Reel): number => (Number.isFinite(r.video.duration) ? r.video.currentTime / r.video.duration : 0) - 0.5;
    const [dx, dy] = this.spec.drift;
    (u.drift.value as Vector4).set(dx * slid(front), dy * slid(front), dx * slid(back), dy * slid(back));

    const { videoWidth: w, videoHeight: h } = front.video;
    if (w) {
      const { share, at } = this.spec;
      (u.crop.value as Vector4).set(at[0], at[1], (share / 2) * (h / w), share / 2);
    }
  }

  /** The ring takes its light from the picture. Asked on the graphics card: copying the video out costs a dozen frames. */
  prepare(renderer: WebGLRenderer): void {
    const now = performance.now();
    if (!this.reels?.[0].ready || now - this.measuredAt < 500) return;
    this.measuredAt = now;
    this.meter.material.uniforms.a.value = this.reels[0].texture;
    renderer.setRenderTarget(this.patches);
    renderer.render(this.meter, this.camera);
    renderer.setRenderTarget(null);
    renderer.readRenderTargetPixelsAsync(this.patches, 0, 0, 4, 4, this.seen).then(
      () => {
        const sum = [0, 0, 0];
        this.seen.forEach((v, i) => {
          if (i % 4 < 3) sum[i % 4] += (v / 255) ** 2 / 16;
        });
        // The lip shows little of it, so a dark street still gets a visible tint.
        const top = Math.max(...sum, 1e-4);
        const level = Math.min(1, 0.25 + top * this.spec.gain * 2.2);
        this.aim = sum.map((v) => (v / top) * level) as [number, number, number];
      },
      () => {},
    );
  }
}

export const BOULEVARD: FilmSpec = { src: '/film/boulevard.mp4', name: 'Bulevard', share: 0.8, at: [0.5, 0.45], gain: 1.7, horizon: 0.3, drift: [-0.04, 0.052] };
export const FESTIVAL: FilmSpec = { src: '/film/festival.mp4', name: 'Festival', share: 0.9, at: [0.47, 0.5], gain: 0.88, horizon: 0.55, drift: [0, 0] };
