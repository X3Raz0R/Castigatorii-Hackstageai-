/**
 * A brand's portal: its logo in the middle, and people's photos stuck round it
 * like paper notes, crooked and wherever there is room, until the logo is under
 * them. After that every new note goes on top of old ones, so the wall never
 * holds more than two layers however many photos a festival throws at it.
 * When no more come, the notes let go and the brand is there again, with thanks.
 */
import { CanvasTexture, Color, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, Vector3 } from 'three';
import type { WebGLRenderer } from 'three';
import type { Photo } from '../photos.ts';
import type { Orbit } from '../throws.ts';
import { WindowCamera, target } from '../worlds/world.ts';
import type { Eye, World } from '../worlds/world.ts';
import { NIBI, artwork, keepBrand, keptBrand } from './brand.ts';
import type { Brand } from './brand.ts';
import { Note } from './note.ts';
import { DEPTH, Pile, SLOTS, spot } from './pile.ts';
import { GROUND, light } from './tile.ts';

/** In the air a note is this much larger than on the wall. */
const AIR = 1.6;
const FINALE_S = 3;
/** Covered, the logo comes back this often, for this long. */
const AGAIN_S = 20;
const STAY_S = 4.5;
/** However many photos keep coming, the brand is seen again after this long. */
const AT_LEAST_S = 45;
/** Between two sample pictures. */
const FILL_EVERY_S = 0.32;
/** `full` when the finale is already behind us. */
const CALM = FINALE_S + 1.3;
/** A covered note fades in this long. */
const LEAVE_S = 0.6;
/** Nothing thrown for this long: that was the last photo. */
const END_AFTER_S = 20;
/** At the end the notes let go one after another, all of them within this. */
const PEEL_S = 1.5;
const THANKS = 'Mulțumim!';
/** Draw order: notes by their number, those in the air over them, the logo over everything. */
const IN_AIR = 1e6;
const OVER_ALL = 1e7;

const clamp = (p: number): number => Math.min(1, Math.max(0, p));
const smooth = (a: number, b: number, x: number): number => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

interface Stuck {
  note: Note;
  n: number;
}

interface Flier extends Stuck {
  orbit: Orbit;
  age: number;
}

export class NotesWorld implements World {
  readonly scene = new Scene();
  readonly camera: WindowCamera;
  readonly toned = false;
  /** Notes are pressed on a wall, not thrown into water. */
  readonly still = true;
  readonly glow: [number, number, number] = [1, 1, 1];
  brand: Brand = NIBI;

  private readonly pile: Pile;
  /** On the wall. */
  private stuck: Stuck[] = [];
  /** Thrown and on their way, by photo. */
  private readonly coming = new Map<string, Stuck>();
  /** Notes in each place. */
  private readonly inSlot = new Uint16Array(SLOTS);
  private readonly wall: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly mark: Mesh<PlaneGeometry, ShaderMaterial>;
  /** Reach of the logo, and how fast it is changing. */
  private reach = 0.585;
  private speed = 0;
  /** 0..1: the logo over the photos. */
  private over = 0;
  private art = { w: 1, h: 1 };
  /** Seconds since the last place was covered; null while the wall shows through. */
  private full: number | null = null;
  /** Seconds since the logo was last seen whole. */
  private unseen = 0;
  private queue: Photo[] = [];
  private wait = 0;
  private fliers: Flier[] = [];
  private leaving: { note: Note; age: number; fall?: number }[] = [];
  private readonly thanks: Mesh<PlaneGeometry, MeshBasicMaterial>;
  /** Seconds since anything was thrown or stuck on. */
  private idle = 0;
  /** The photos are over: the brand again, and thanks, until someone throws another. */
  private ended = false;
  private endAge = 0;
  /** 0..1: how much of the ending shows. */
  private closing = 0;
  private readonly onBrand: () => void;
  private readonly onGone: (photo: Photo) => void;
  private ready = false;

  /** `onGone`: a guest's photo is covered for good, and nothing here shows it any more. */
  constructor(onBrand: () => void, onGone: (photo: Photo) => void = () => {}) {
    this.onBrand = onBrand;
    this.onGone = onGone;
    let store: Storage | null = null;
    try {
      store = localStorage;
    } catch {
      // Forbidden: places last until the next reload.
    }
    this.pile = new Pile(store);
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
        uniforms: { ...light },
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy * 2.4; gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          ${GROUND}
          varying vec2 vP;
          void main() {
            vec3 col = ground(vP);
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
    this.thanks = new Mesh(quad, new MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false }));
    this.thanks.frustumCulled = false;
    this.thanks.renderOrder = OVER_ALL + 1;
    this.thanks.visible = false;
    this.scene.add(this.wall, this.mark, this.thanks);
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
    this.write(a.dark ? '#fff6ea' : '#17110f');
    const base = light.base.value.setRGB(...a.ground, 'srgb');
    light.deep.value.copy(base).multiplyScalar(a.dark ? 0.3 : 0.62);
    light.pale.value
      .copy(base)
      .multiplyScalar(1.4)
      .lerp(new Color(1, 0.94, 0.84), a.dark ? 0.06 : 0.25);
    [this.glow[0], this.glow[1], this.glow[2]] = [0.3 + base.r, 0.3 + base.g, 0.3 + base.b];
  }

  /** The thanks under the logo, in the portal's own letters and an ink that reads on this ground. */
  private write(ink: string): void {
    const c = document.createElement('canvas');
    const g = c.getContext('2d')!;
    const font = "800 150px 'Unbounded Variable', sans-serif";
    g.font = font;
    c.width = Math.ceil(g.measureText(THANKS).width) + 40;
    c.height = 210;
    g.font = font;
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(THANKS, c.width / 2, c.height / 2);
    const m = this.thanks.material;
    m.map?.dispose();
    m.map = new CanvasTexture(c);
    m.map.colorSpace = SRGBColorSpace;
    m.map.anisotropy = 8;
    m.needsUpdate = true;
    const h = 0.15;
    this.thanks.scale.set(Math.min(0.95, (h * c.width) / c.height), h, 1);
  }

  /** That was the last photo: the notes let go, the last ones on first, and nobody is put up again. */
  private finish(): void {
    this.ended = true;
    this.endAge = 0;
    this.queue = [];
    const step = PEEL_S / Math.max(1, this.stuck.length);
    this.stuck
      .sort((a, b) => b.n - a.n)
      .forEach((s, i) => this.leaving.push({ note: s.note, age: -step * i, fall: s.n % 2 ? 1 : -1 }));
    this.stuck = [];
    this.inSlot.fill(0);
    this.full = null;
    this.pile.clear();
  }

  // ── photos ──

  get hasSamples(): boolean {
    return this.queue.length > 0 || this.fliers.length > 0 || this.stuck.some((s) => s.note.photo.sample);
  }

  /** Notes on the wall right now, for a look from the console. */
  get count(): number {
    return this.stuck.length;
  }

  /** Covered or taken down here before: no need to load it again. */
  had(id: string): boolean {
    return this.pile.had(id);
  }

  private get isFull(): boolean {
    return this.inSlot.every((n) => n > 0);
  }

  /** The whole wall as the relay has it, newest first. Everyone hangs where they hung before the reload. */
  restore(newestFirst: Photo[]): void {
    const byId = new Map(newestFirst.map((p) => [p.id, p]));
    const numbers = [...this.pile.restore(newestFirst.map((p) => p.id))].sort((a, b) => a[1] - b[1]);
    for (const [id, n] of numbers) this.put(byId.get(id)!, n);
  }

  /** Thrown while something else was on: it hangs here too, without a flight. */
  add(photo: Photo): void {
    this.put(photo, this.pile.take(photo.id));
  }

  private put(photo: Photo, n: number): void {
    if (this.stuck.some((s) => s.n === n && s.note.photo.id === photo.id)) return;
    this.drop(photo.id);
    this.stick({ note: this.make(photo, n), n }, false);
  }

  private make(photo: Photo, n: number): Note {
    const s = spot(n);
    return new Note(photo, s.paper, s.seed);
  }

  /** Every note of this photo, at once. */
  private drop(id: string): void {
    this.stuck = this.stuck.filter((s) => {
      if (s.note.photo.id !== id) return true;
      this.inSlot[s.n % SLOTS]--;
      s.note.dispose();
      return false;
    });
    this.coming.get(id)?.note.dispose();
    this.coming.delete(id);
    if (!this.isFull) this.full = null;
  }

  remove(id: string): void {
    this.pile.free(id);
    this.drop(id);
  }

  /** For a demonstration: sample pictures cover what is left of the wall, one by one. */
  fill(samples: Photo[]): void {
    const free = this.inSlot.filter((n) => n === 0).length;
    // The festival's own pictures first.
    const best = (p: Photo): number => (p.id.startsWith('sample-nibiru-') ? 0 : 1);
    const pick = [...samples].sort((a, b) => best(a) - best(b));
    // Already covered: one more round, to show how new ones go over old ones, in to the middle again.
    this.queue = pick.length ? Array.from({ length: free || SLOTS }, (_, i) => pick[i % pick.length]) : [];
    this.wait = 0;
  }

  clearSamples(): void {
    this.queue = [];
    for (const f of this.fliers) f.note.dispose();
    this.fliers = [];
    let i = 0;
    this.stuck = this.stuck
      .sort((a, b) => b.n - a.n)
      .filter((s) => {
        if (!s.note.photo.sample) return true;
        this.inSlot[s.n % SLOTS]--;
        // The last ones on are the first ones off.
        this.leaving.push({ note: s.note, age: -0.012 * i++ });
        return false;
      });
    this.pile.rewind();
    if (!this.isFull) this.full = null;
  }

  /** On the wall from now on. What ends up `DEPTH` notes deep in the same place leaves. */
  private stick(s: Stuck, live: boolean): void {
    const was = this.isFull;
    this.ended = false;
    this.idle = 0;
    const at = spot(s.n);
    const slot = s.n % SLOTS;
    s.note.pose({ x: at.x, y: at.y, z: 0, w: at.w, h: at.h, rx: 0, ry: 0, rz: at.turn, land: 1, lift: 0 });
    s.note.renderOrder = s.n;
    this.scene.add(s.note);
    this.stuck.push(s);
    this.inSlot[slot]++;
    const here = this.stuck.filter((x) => x.n % SLOTS === slot).sort((a, b) => b.n - a.n);
    for (const old of here.slice(DEPTH)) {
      this.stuck.splice(this.stuck.indexOf(old), 1);
      this.inSlot[slot]--;
      this.leaving.push({ note: old.note, age: 0 });
    }
    if (this.isFull && !was) this.full = live ? 0 : CALM;
  }

  // ── the way there ──

  /** A thrown photo: its number is kept from now on. (`Orbit` is the stage's word for any flight it does not steer.) */
  orbit(photo: Photo, from: Vector3, speed: number): Orbit {
    this.coming.get(photo.id)?.note.dispose();
    const n = this.pile.take(photo.id);
    const note = this.make(photo, n);
    this.coming.set(photo.id, { note, n });
    return this.send(note, n, from, 1.08 - 0.2 * speed);
  }

  /** It is there: the stage hands it over. */
  arrived(photo: Photo): void {
    const s = this.coming.get(photo.id);
    if (!s) return;
    this.coming.delete(photo.id);
    // Thrown again: the note it had before comes down.
    for (const old of this.stuck.filter((x) => x.note.photo.id === photo.id)) {
      this.stuck.splice(this.stuck.indexOf(old), 1);
      this.inSlot[old.n % SLOTS]--;
      old.note.dispose();
    }
    this.stick(s, true);
  }

  /** Thrown straight at its place: no way round, it flies there and sticks. */
  private send(note: Note, n: number, from: Vector3, pace: number): Orbit {
    const c = spot(n);
    this.ended = false;
    const far = Math.hypot(c.x - from.x, c.y - from.y);
    // Tumbles towards the side it flies to, and ends as crooked as its place says.
    const side = c.x >= from.x ? 1 : -1;
    return {
      card: note,
      seconds: (0.4 + far * 0.14) * pace,
      at: c,
      pose: (p) => {
        // Fast out of the hand, slower as the wall comes.
        const q = 1 - (1 - p) ** 2.2;
        const snap = smooth(0.7, 1, p);
        const air = 1 - q;
        // Pressed on: a touch too large, then flat.
        const size = (AIR + (1 - AIR) * smooth(0.1, 1, q)) * (1 + Math.sin(snap * Math.PI) * 0.09);
        note.pose({
          x: from.x + (c.x - from.x) * q,
          y: from.y + (c.y - from.y) * q,
          z: from.z * air,
          w: c.w * size,
          h: c.h * size,
          rx: -0.55 * air,
          ry: 0.3 * side * air,
          rz: c.turn - 0.45 * side * air,
          land: Math.min(0.999, snap),
          lift: 1 - snap,
        });
      },
    };
  }

  private flySamples(dt: number): void {
    this.wait -= dt;
    if (this.queue.length && this.wait <= 0) {
      this.wait = FILL_EVERY_S;
      const photo = this.queue.shift()!;
      const n = this.pile.next();
      const note = this.make(photo, n);
      // Out of the rim below, so it needs nothing from the stage in front.
      const orbit = this.send(note, n, new Vector3((Math.random() - 0.5) * 0.5, -1.3, 0.3), 0.95);
      note.renderOrder = IN_AIR + n;
      this.scene.add(note);
      this.fliers.push({ note, n, orbit, age: 0 });
    }
    this.fliers = this.fliers.filter((f) => {
      f.age += dt;
      if (f.age < f.orbit.seconds) f.orbit.pose(f.age / f.orbit.seconds);
      else this.stick(f, true);
      return f.age < f.orbit.seconds;
    });
    this.leaving = this.leaving.filter((l) => {
      l.age += dt;
      l.note.opacity = 1 - clamp(l.age / LEAVE_S);
      if (l.fall && l.age > 0) {
        // Let go: it slides down the wall and turns as it goes.
        l.note.position.y -= dt * (0.15 + l.age * 2.4);
        l.note.rotation.z += dt * l.fall * 1.1;
      }
      if (l.age <= LEAVE_S) return true;
      const { photo } = l.note;
      l.note.dispose();
      // Unless it was thrown again meanwhile, nobody will ask for its pictures.
      if (!photo.sample && !this.coming.has(photo.id) && !this.stuck.some((s) => s.note.photo === photo)) this.onGone(photo);
      return false;
    });
  }

  /** Once: a note's shader, for the stage in front and for in here, so the first throw finds it ready. */
  prepare(renderer: WebGLRenderer): void {
    if (this.ready) return;
    this.ready = true;
    const blank = new DataTexture(new Uint8Array(4), 1, 1);
    const note = new Note({ id: '', full: blank, thumb: blank, inset: null, aspect: 1, insetAspect: 1, author: '', sample: true }, 0, 0);
    const scene = new Scene();
    scene.add(note);
    const was = renderer.getRenderTarget();
    for (const on of [null, target(4, 4)]) {
      renderer.setRenderTarget(on);
      renderer.compile(scene, this.camera);
      on?.dispose();
    }
    renderer.setRenderTarget(was);
    // The shaders live as long as one material uses them: this one is kept.
    note.removeFromParent();
  }

  update(dt: number, t: number, eye: Eye): void {
    this.camera.look(eye.x * 0.16, eye.y * 0.1);
    light.time.value = t % 3600;
    this.flySamples(dt);

    if (this.coming.size > 0 || this.fliers.length > 0 || this.queue.length > 0) this.idle = 0;
    else this.idle += dt;
    if (!this.ended && this.stuck.length > 0 && this.idle > END_AFTER_S) this.finish();
    this.endAge += dt;
    this.closing = clamp(this.closing + (this.ended ? dt / 0.9 : -dt / 0.4));

    let want = 0.585;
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

    // At the end it comes up through the notes that are letting go, and stays.
    const above = this.ended || this.full !== null || over > 0;
    const show = this.ended ? Math.max(over, this.closing) : above ? over : 1;
    const u = this.mark.material.uniforms;
    this.mark.renderOrder = above ? OVER_ALL : -10;
    this.mark.visible = show > 0.002;
    u.opacity.value = show;
    u.shine.value = this.ended ? 0.7 * Math.sin(clamp(this.endAge / 2.4) * Math.PI) : this.full === null ? 0 : Math.sin(clamp((this.full - 0.8) / FINALE_S) * Math.PI);
    const size = this.reach * (1 + Math.sin(t * 0.7) * 0.006);
    this.mark.scale.set(this.art.w * size, this.art.h * size, 1);
    // The logo makes room for the thanks under it.
    const said = smooth(0.25, 1, this.closing);
    this.mark.position.y = 0.07 * said;
    this.thanks.visible = said > 0.002;
    this.thanks.material.opacity = said;
    this.thanks.position.y = Math.max(-0.66, 0.07 - (this.art.h * 0.585) / 2 - 0.02) - (1 - said) * 0.05;
  }

  /** How much of the logo shows over the photos: the finale, then a visit now and then. */
  private overNow(dt: number): number {
    if (this.full === null) {
      this.unseen = 0;
      return Math.max(0, this.over - dt * 3);
    }
    this.full += dt;
    this.unseen += dt;
    const f = this.full;
    if (f < CALM) {
      this.unseen = 0;
      return smooth(0.9, 1.7, f) * (1 - smooth(FINALE_S, CALM - 0.1, f));
    }
    // Someone's photo is arriving: that is what people want to see now. But not for ever.
    if ((this.coming.size > 0 || this.fliers.length > 0) && this.unseen < AT_LEAST_S && this.over <= 0) {
      this.full = Math.min(f, CALM + AGAIN_S - 3);
      return 0;
    }
    const since = f - CALM - AGAIN_S;
    if (since > STAY_S) {
      this.full = CALM;
      this.unseen = 0;
    }
    return Math.min(this.over + dt * 1.5, smooth(0, 1.2, since) * (1 - smooth(STAY_S - 1.2, STAY_S, since)));
  }
}
