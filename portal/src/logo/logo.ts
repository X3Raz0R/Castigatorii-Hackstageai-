/** A brand's portal: its logo in the middle, and people's photos that close round it, circle by circle. */
import { CanvasTexture, Color, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector3, Vector4 } from 'three';
import type { WebGLRenderer } from 'three';
import type { Photo } from '../photos.ts';
import type { Orbit } from '../throws.ts';
import { WindowCamera, target } from '../worlds/world.ts';
import type { Eye, World } from '../worlds/world.ts';
import { NIBI, artwork, keepBrand, keptBrand } from './brand.ts';
import type { Brand } from './brand.ts';
import { CELLS, clearing } from './layout.ts';
import { Memory } from './memory.ts';
import { GROUND, Tile, light } from './tile.ts';

const TURN = Math.PI * 2;
/** A print in the air: as large as this area, whatever its shape. */
const AIR = 0.15;
const FINALE_S = 3;
/** Full, the logo comes back this often, for this long. */
const AGAIN_S = 20;
const STAY_S = 4.5;
/** Between two sample pictures. */
const FILL_EVERY_S = 0.4;
/** `full` when the finale is already behind us. */
const CALM = FINALE_S + 1.3;

const clamp = (p: number): number => Math.min(1, Math.max(0, p));
const smooth = (a: number, b: number, x: number): number => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

interface Spot {
  /** What stands there now. */
  tile: Tile | null;
  /** What is on its way there. */
  coming: Tile | null;
}

interface Flier {
  tile: Tile;
  orbit: Orbit;
  age: number;
}

export class LogoWorld implements World {
  readonly scene = new Scene();
  readonly camera: WindowCamera;
  readonly toned = false;
  readonly glow: [number, number, number] = [1, 1, 1];
  brand: Brand = NIBI;

  private readonly spots: Spot[] = CELLS.map(() => ({ tile: null, coming: null }));
  private readonly memory: Memory;
  private readonly wall: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly mark: Mesh<PlaneGeometry, ShaderMaterial>;
  /** Reach of the logo, and how fast it is changing. */
  private reach = 0.585;
  private speed = 0;
  /** 0..1: the logo over the photos. */
  private over = 0;
  private art = { w: 1, h: 1 };
  /** Seconds since the last place was taken; null while there is room. */
  private full: number | null = null;
  private queue: Photo[] = [];
  private wait = 0;
  private fliers: Flier[] = [];
  private leaving: { tile: Tile; age: number }[] = [];
  private readonly onBrand: () => void;
  private ready = false;

  constructor(onBrand: () => void) {
    this.onBrand = onBrand;
    let store: Storage | null = null;
    try {
      store = localStorage;
    } catch {
      // Forbidden: places last until the next reload.
    }
    this.memory = new Memory(CELLS.length, store);
    const rig = new Group();
    this.scene.add(rig);
    this.camera = new WindowCamera(rig, 1, 3.5, 20);

    const quad = new PlaneGeometry(1, 1);
    this.wall = new Mesh(
      quad,
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: { ...light, wells: { value: new Vector3() }, next: { value: new Vector4() } },
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy * 2.4; gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          ${GROUND}
          uniform vec3 wells; uniform vec4 next;
          varying vec2 vP;
          const float TURN = 6.2831853;
          // The place a point belongs to, as a cell.
          vec4 cellAt(vec2 p, float n, float r0, float r1) {
            float k = floor((1.5707963 - atan(p.y, p.x)) / TURN * n + 0.5);
            return vec4(r0, r1, 1.5707963 - k / n * TURN, 0.5 * TURN / n);
          }
          void main() {
            float r = length(vP);
            vec3 col = ground(vP);
            // Empty places: shallow wells, pressed into the wall.
            bool outer = r > 0.64;
            float show = outer ? wells.x : r > 0.29 ? wells.y : 0.0;
            vec4 c = outer ? cellAt(vP, 14.0, 0.64, 1.03) : cellAt(vP, 9.0, 0.29, 0.64);
            float d = cellD(vP, c);
            float inside = 1.0 - smoothstep(-0.003, 0.001, d);
            float up = cellD(vP + vec2(-0.005, 0.009), c), low = cellD(vP + vec2(0.003, -0.006), c);
            col *= 1.0 - show * inside * (0.12 + 0.26 * smoothstep(-0.03, 0.0, up));
            col += show * inside * pale * 0.3 * smoothstep(-0.006, 0.0, low);
            // The next one breathes.
            if (next.w > 0.0) {
              float n = cellD(vP, next);
              col += pale * show * (0.16 + 0.16 * sin(time * 2.2)) * (1.0 - smoothstep(-0.003, 0.0, n));
            }
            col += (h21(gl_FragCoord.xy + fract(time) * 61.0) - 0.5) * 0.006; // keeps the long gradients from banding
            gl_FragColor = vec4(max(col, 0.0), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.wall.frustumCulled = false;
    this.wall.renderOrder = -20;

    this.mark = new Mesh(
      quad,
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: { ...light, logo: { value: null }, halo: { value: null }, opacity: { value: 1 }, shine: { value: 0 }, carry: { value: 0 }, dark: { value: 1 } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D logo, halo; uniform vec3 pale, deep; uniform float opacity, shine, carry, dark, time;
          varying vec2 vUv;
          void main() {
            // Stored premultiplied, so soft edges stay clean; unpacked before the colour is decoded.
            vec4 t = texture2D(logo, vUv, -0.5);
            vec3 c = t.a > 0.002 ? t.rgb / t.a : vec3(0.0);
            c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
            // A slow gleam goes over it now and then.
            float g = vUv.x + (1.0 - vUv.y) * 0.5 - mod(time, 9.0) * 0.8 + 0.4;
            c += exp(-g * g * 60.0) * 0.16 + c * shine * 0.5;
            float soft = texture2D(halo, vUv).a;
            float drop = texture2D(halo, vUv + vec2(-0.008, 0.018)).a;
            // A logo that cannot be told from the ground stands on its own light or shade.
            vec3 back = mix(mix(deep * 0.25, dark > 0.5 ? vec3(1.0, 0.97, 0.93) : vec3(0.02), carry), pale * 1.5, clamp(shine, 0.0, 1.0) * (1.0 - carry));
            float b = clamp(mix(drop * 0.34, soft * 1.5, max(carry, shine * 0.8)), 0.0, 0.9);
            float a = t.a + b * (1.0 - t.a);
            gl_FragColor = vec4((c * t.a + back * b * (1.0 - t.a)) / max(a, 1e-4), a * opacity);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mark.frustumCulled = false;
    this.scene.add(this.wall, this.mark);
    this.paint();
    void keptBrand().then((b) => {
      if (!b || this.brand !== NIBI) return;
      this.brand = b;
      this.paint();
      onBrand();
    });
    // A name is written in the portal's own letters; they may arrive after us.
    void document.fonts.load("800 40px 'Unbounded Variable'", 'AăâîșțĂȘȚ').then(() => this.paint());
  }

  /** The operator's brand. Without `logo` the one already here stays; null takes it away. No name: ours again. */
  setBrand({ name, color, logo }: { name: string; color: string; logo?: HTMLCanvasElement | null }): void {
    this.brand = name.trim() ? { name: name.trim(), color, logo: logo === undefined ? this.brand.logo : (logo ?? undefined) } : NIBI;
    this.paint();
    keepBrand(this.brand);
    this.onBrand();
  }

  private paint(): void {
    const a = artwork(this.brand);
    const u = this.mark.material.uniforms;
    for (const [key, canvas] of [['logo', a.logo], ['halo', a.halo]] as const) {
      (u[key].value as CanvasTexture | null)?.dispose();
      const t = new CanvasTexture(canvas);
      t.premultiplyAlpha = true;
      t.generateMipmaps = key === 'logo';
      t.minFilter = key === 'logo' ? LinearMipmapLinearFilter : LinearFilter;
      t.anisotropy = 8;
      u[key].value = t;
    }
    u.carry.value = a.carry;
    u.dark.value = a.dark ? 1 : 0;
    this.art = { w: a.w, h: a.h };
    const base = light.base.value.setRGB(...a.ground, 'srgb');
    light.deep.value.copy(base).multiplyScalar(a.dark ? 0.3 : 0.62);
    light.pale.value
      .copy(base)
      .multiplyScalar(1.4)
      .lerp(new Color(1, 0.94, 0.84), a.dark ? 0.06 : 0.25);
    [this.glow[0], this.glow[1], this.glow[2]] = [0.3 + base.r, 0.3 + base.g, 0.3 + base.b];
  }

  // ── photos ──

  get hasSamples(): boolean {
    return this.queue.length > 0 || this.spots.some((s) => (s.coming ?? s.tile)?.photo.sample);
  }

  private get isFull(): boolean {
    return this.spots.every((s) => s.tile);
  }

  /** The whole wall as the relay has it, newest first. Everyone stands where they stood before the reload. */
  restore(newestFirst: Photo[]): void {
    const byId = new Map(newestFirst.map((p) => [p.id, p]));
    for (const [id, at] of this.memory.restore(newestFirst.map((p) => p.id))) this.put(byId.get(id)!, at);
  }

  /** Thrown while something else was on: it stands here too, without a flight. */
  add(photo: Photo): void {
    this.put(photo, this.memory.take(photo.id));
  }

  private put(photo: Photo, at: number): void {
    const s = this.spots[at];
    if (s.tile?.photo.id === photo.id || s.coming?.photo.id === photo.id) return;
    s.coming?.dispose();
    s.coming = new Tile(photo);
    this.settle(s, false);
  }

  remove(id: string): void {
    this.memory.free(id);
    for (const s of this.spots) {
      if (s.tile?.photo.id === id) {
        s.tile.dispose();
        s.tile = null;
        this.full = null;
      }
      if (s.coming?.photo.id === id) {
        s.coming.dispose();
        s.coming = null;
      }
    }
  }

  /** For a demonstration: sample pictures take the places that are left, one by one. */
  fill(samples: Photo[]): void {
    const free = this.spots.filter((s) => !s.tile && !s.coming).length;
    // The festival's own pictures first.
    const best = (p: Photo): number => (p.id.startsWith('sample-nibiru-') ? 0 : 1);
    const pick = [...samples].sort((a, b) => best(a) - best(b));
    this.queue = pick.length ? Array.from({ length: free }, (_, i) => pick[i % pick.length]) : [];
    this.wait = 0;
  }

  clearSamples(): void {
    this.queue = [];
    this.spots.forEach((s, i) => {
      if (s.coming?.photo.sample) {
        s.coming.dispose();
        s.coming = null;
      }
      if (!s.tile?.photo.sample) return;
      // The last ones in are the first ones out.
      this.leaving.push({ tile: s.tile, age: (i + 1 - CELLS.length) * 0.03 });
      s.tile = null;
      this.full = null;
    });
  }

  private settle(s: Spot, live: boolean): void {
    const was = this.isFull;
    const tile = s.coming!;
    s.coming = null;
    s.tile?.dispose();
    s.tile = tile;
    const c = CELLS[this.spots.indexOf(s)];
    tile.pose({ x: c.x, y: c.y, z: 0, w: c.w, h: c.h, rx: 0, ry: 0, rz: 0, morph: 1, lift: 0 }, c);
    tile.renderOrder = 0;
    this.scene.add(tile);
    if (this.isFull && !was) this.full = live ? 0 : CALM;
  }

  // ── the way there ──

  /** A thrown photo: its place is kept from now on. */
  orbit(photo: Photo, from: Vector3, speed: number): Orbit {
    return this.send(photo, this.memory.take(photo.id), from, 1.08 - 0.2 * speed);
  }

  /** It is there: the stage hands it over. */
  arrived(photo: Photo): void {
    const s = this.spots.find((x) => x.coming?.photo.id === photo.id);
    if (s) this.settle(s, true);
  }

  private send(photo: Photo, at: number, from: Vector3, pace: number): Orbit {
    const spot = this.spots[at];
    spot.coming?.dispose();
    const tile = new Tile(photo);
    spot.coming = tile;
    const c = CELLS[at];
    const a0 = Math.atan2(from.y, from.x);
    const r0 = Math.hypot(from.x, from.y);
    // Clockwise, once round the logo and on to its place: between 0.8 and 1.8 turns.
    let sweep = (((a0 - Math.atan2(c.y, c.x)) % TURN) + TURN) % TURN;
    if (sweep < TURN * 0.8) sweep += TURN;
    const last = Math.hypot(c.x, c.y);
    // Over the circle that is being filled, never over the logo. The very last one closes in from there.
    const lane = Math.max(0.6, last);
    const k = Math.sqrt(AIR / photo.aspect);
    const air = { w: Math.min(0.62, k * photo.aspect), h: Math.min(0.62, k) };
    return {
      card: tile,
      seconds: (1.25 + sweep * 0.12) * pace,
      at: c,
      pose: (p) => {
        const q = 1 - (1 - p) ** 1.75;
        const into = smooth(0, 0.24, q);
        const home = smooth(0.8, 1, q);
        const snap = smooth(0.9, 1, p);
        // Polar all the way, so even the last step is part of the circle.
        const a = a0 - sweep * q;
        const r = r0 + (lane - r0) * into + (last - lane) * home;
        const lean = (1 - home) * Math.min(1, into + 0.35);
        const mix = (x: number, y: number): number => x + (y - x) * snap;
        // Lands a touch too large and settles.
        const press = 1 + Math.sin(snap * Math.PI) * 0.1;
        tile.pose(
          {
            x: Math.cos(a) * r,
            y: Math.sin(a) * r,
            z: from.z * (1 - into) + 0.14 * into * (1 - snap),
            w: mix(air.w, c.w) * press,
            h: mix(air.h, c.h) * press,
            // Banks into the turn like a thrown card, but stays readable.
            rx: -0.5 * lean * Math.sin(a) - (1 - into) * 0.5,
            ry: 0.5 * lean * Math.cos(a),
            rz: -0.2 * lean * Math.cos(a) - (1 - into) * 0.25,
            morph: Math.min(0.999, snap),
            lift: 1 - snap,
          },
          c,
        );
      },
    };
  }

  private flySamples(dt: number): void {
    this.wait -= dt;
    if (this.queue.length && this.wait <= 0) {
      this.wait = FILL_EVERY_S;
      const photo = this.queue.shift()!;
      const at = this.spots.findIndex((s) => !s.tile && !s.coming);
      if (at < 0) this.queue = [];
      else {
        // Out of the rim below, so it needs nothing from the stage in front.
        const orbit = this.send(photo, at, new Vector3((Math.random() - 0.5) * 0.5, -1.3, 0.3), 0.95);
        const tile = this.spots[at].coming!;
        tile.renderOrder = 5;
        this.scene.add(tile);
        this.fliers.push({ tile, orbit, age: 0 });
      }
    }
    this.fliers = this.fliers.filter((f) => {
      const s = this.spots.find((x) => x.coming === f.tile);
      if (!s) return false;
      f.age += dt;
      if (f.age < f.orbit.seconds) f.orbit.pose(f.age / f.orbit.seconds);
      else this.settle(s, true);
      return f.age < f.orbit.seconds;
    });
    this.leaving = this.leaving.filter((l) => {
      l.age += dt;
      l.tile.opacity = 1 - clamp(l.age / 0.4);
      if (l.age > 0.4) l.tile.dispose();
      return l.age <= 0.4;
    });
  }

  /** Once: a print's shader, for the stage in front and for in here, so the first throw finds it ready. */
  prepare(renderer: WebGLRenderer): void {
    if (this.ready) return;
    this.ready = true;
    const blank = new DataTexture(new Uint8Array(4), 1, 1);
    const tile = new Tile({ id: '', full: blank, thumb: blank, inset: null, aspect: 1, insetAspect: 1, author: '', sample: true });
    const scene = new Scene();
    scene.add(tile);
    const was = renderer.getRenderTarget();
    for (const on of [null, target(4, 4)]) {
      renderer.setRenderTarget(on);
      renderer.compile(scene, this.camera);
      on?.dispose();
    }
    renderer.setRenderTarget(was);
    // The shaders live as long as one material uses them: this one is kept.
    tile.removeFromParent();
  }

  update(dt: number, t: number, eye: Eye): void {
    this.camera.look(eye.x * 0.16, eye.y * 0.1);
    light.time.value = t % 3600;
    this.flySamples(dt);

    // The logo takes the room there is: smaller with every circle that begins.
    const room = clearing(this.spots.map((s, i) => !!(s.tile ?? (i < CELLS.length - 1 ? s.coming : null))));
    let want = room < 0.5 ? 0.235 : 0.585;
    const over = this.overNow(dt);
    if (this.full !== null) {
      want = 0.6;
      // Back over the photos it is large at once; nobody sees it grow.
      if (this.over <= 0) this.reach = 0.52;
    }
    this.over = over;
    light.wave.value = this.full ?? 99;
    light.veil.value = over;
    this.speed += ((want - this.reach) * 34 - this.speed * 9) * dt;
    this.reach += this.speed * dt;

    const above = this.full !== null || over > 0;
    const u = this.mark.material.uniforms;
    this.mark.renderOrder = above ? 10 : -10;
    this.mark.visible = !above || over > 0.002;
    u.opacity.value = above ? over : 1;
    u.shine.value = this.full === null ? 0 : Math.sin(clamp((this.full - 0.8) / FINALE_S) * Math.PI);
    const size = this.reach * (1 + Math.sin(t * 0.7) * 0.006);
    this.mark.scale.set(this.art.w * size, this.art.h * size, 1);

    const w = this.wall.material.uniforms;
    const wells = w.wells.value as Vector3;
    const ease = 1 - Math.exp(-dt * 3);
    wells.x += (1 - wells.x) * ease;
    wells.y += ((room < 0.5 ? 1 : 0) - wells.y) * ease;
    const free = this.spots.findIndex((s) => !s.tile && !s.coming);
    const c = CELLS[free];
    if (c && free < CELLS.length - 1) (w.next.value as Vector4).set(c.r0, c.r1, c.a, c.half);
    else (w.next.value as Vector4).set(0, 0, 0, 0);
  }

  /** How much of the logo shows over the photos: the finale, then a visit now and then. */
  private overNow(dt: number): number {
    if (this.full === null) return Math.max(0, this.over - dt * 3);
    this.full += dt;
    const f = this.full;
    if (f < CALM) return smooth(0.9, 1.7, f) * (1 - smooth(FINALE_S, CALM - 0.1, f));
    // Someone's photo is arriving: that is what people want to see now.
    if (this.spots.some((s) => s.coming)) {
      if (this.over <= 0) this.full = Math.min(f, CALM + AGAIN_S - 3);
      return Math.max(0, this.over - dt * 2.5);
    }
    const since = f - CALM - AGAIN_S;
    if (since > STAY_S) this.full = CALM;
    return Math.min(this.over + dt * 1.5, smooth(0, 1.2, since) * (1 - smooth(STAY_S - 1.2, STAY_S, since)));
  }
}
