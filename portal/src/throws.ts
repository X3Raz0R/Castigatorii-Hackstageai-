/** The wow moment: a photo is hurled through the ring, tumbles, settles, then joins the others. */
import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { Shot } from '../../shared/v2.ts';
import { Card, fitInCircle } from './card.ts';
import { getPhoto } from './photos.ts';
import type { Photo } from './photos.ts';
import { sound } from './sound.ts';
import type { Stage } from './stage.ts';

/** Where a photo goes after its moment. Read every frame, because the place may move. */
export interface Place {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  turn: number;
}

export interface ThrowHost {
  /** First pixels are on the screen. */
  landed(shot: Shot): void;
  /** Photo on show, or null when the ring is free again. */
  showing(photo: Photo | null): void;
  /** Keeps a place for it in the collage. */
  place(photo: Photo): () => Place;
  joined(photo: Photo): void;
  holdSeconds(): number;
}

interface Flight {
  shot: Shot;
  photo: Photo;
  card: Card;
  shadow: Mesh<PlaneGeometry, ShaderMaterial>;
  speed: number;
  age: number;
  seen: boolean;
  through: boolean;
  pos: Vector3;
  vel: Vector3;
  rot: Vector3;
  spin: Vector3;
  w: number;
  h: number;
  /** It comes to rest a little crooked, like a print dropped on a table. */
  lean: number;
  /** Set once it starts to leave. */
  exit: { at: number; from: Place; to: () => Place } | null;
}

const EXIT_S = 0.95;
/** A second throw waits at least this long, so the first one is still read. */
const MIN_HOLD = 1.7;
/** The same throw repeated by a phone that missed the confirmation. */
const REPEAT_MS = 4000;

const shadowGeometry = new PlaneGeometry(1, 1);

function makeShadow(): Mesh<PlaneGeometry, ShaderMaterial> {
  return new Mesh(
    shadowGeometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { size: { value: new Vector2(1, 1) }, soft: { value: 0.2 }, amount: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; varying vec2 vW; uniform vec2 size; void main() { vP = position.xy * size; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec2 vW; uniform vec2 size; uniform float soft, amount;
        void main() {
          vec2 q = abs(vP) - (size * 0.5 - soft);
          float d = length(max(q, 0.0)) / soft;
          float a = amount * pow(1.0 - clamp(d, 0.0, 1.0), 2.0) * step(length(vW), 1.0);
          gl_FragColor = vec4(0.02, 0.012, 0.014, a);
        }`,
    }),
  );
}

const ease = (p: number): number => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);

export class Throws {
  private readonly stage: Stage;
  private readonly host: ThrowHost;
  private readonly queue: { shot: Shot; speed: number; photo: Photo | null; since: number }[] = [];
  private active: Flight | null = null;
  private readonly leaving: Flight[] = [];
  private readonly landedAt = new Map<string, number>();
  private order = 0;

  constructor(stage: Stage, host: ThrowHost) {
    this.stage = stage;
    this.host = host;
  }

  get showing(): Shot | null {
    return this.active?.shot ?? null;
  }

  add(shot: Shot, speed: number): void {
    if (this.active?.shot.id === shot.id || Date.now() - (this.landedAt.get(shot.id) ?? 0) < REPEAT_MS) {
      this.host.landed(shot);
      return;
    }
    if (this.queue.some((q) => q.shot.id === shot.id)) return;
    const entry: (typeof this.queue)[number] = { shot, speed, photo: null, since: performance.now() };
    this.queue.push(entry);
    getPhoto(shot).then(
      (p) => {
        entry.photo = p;
      },
      (err: unknown) => {
        console.error('[portal] photo could not be loaded', err);
        const i = this.queue.indexOf(entry);
        if (i >= 0) this.queue.splice(i, 1);
      },
    );
  }

  /** Key X: gone at once, from the screen and from the queue. */
  remove(shotId: string): void {
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].shot.id === shotId) this.queue.splice(i, 1);
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      if (this.leaving[i].shot.id === shotId) this.drop(this.leaving.splice(i, 1)[0]);
    }
    if (this.active?.shot.id === shotId) {
      this.drop(this.active);
      this.active = null;
      this.host.showing(null);
    }
  }

  private drop(f: Flight): void {
    f.card.dispose();
    f.shadow.removeFromParent();
    f.shadow.material.dispose();
  }

  private launch(shot: Shot, photo: Photo, speed: number): void {
    const { w, h } = fitInCircle(photo.aspect, 0.9);
    const card = new Card(photo, true, { radius: 0.008, border: 0.021 });
    const shadow = makeShadow();
    card.setSize(w, h);
    card.renderOrder = 20 + (this.order % 10) * 2;
    shadow.renderOrder = card.renderOrder - 1;
    this.order++;
    const { halfH, shiftY } = this.stage.view;
    const z = 0.95;
    // Just under the window's lower edge at that depth, so the next frame already shows it.
    const floor = (-halfH + shiftY) * ((3.5 - z) / 3.5);
    const side = (Math.random() - 0.5) * 0.5;
    const turns = speed > 0.55 ? 2 : 1;
    this.active = {
      shot,
      photo,
      card,
      shadow,
      speed,
      age: 0,
      seen: false,
      through: false,
      pos: new Vector3(side, floor - h * 0.28, z),
      vel: new Vector3(-side * 1.5, 5.4 + speed * 4.2, -2.2 - speed * 2.6),
      rot: new Vector3(-Math.PI * 2 * turns + 0.5, side * 1.6, -side * 2.4),
      spin: new Vector3(8 + speed * 5, 0, side * 2),
      w,
      h,
      lean: (this.order % 2 ? 1 : -1) * 0.085,
      exit: null,
    };
    this.stage.scene.add(shadow, card);
    sound.whoosh(speed);
  }

  private startExit(f: Flight): void {
    f.exit = {
      at: f.age,
      from: { x: f.pos.x, y: f.pos.y, z: f.pos.z, w: f.w, h: f.h, turn: f.rot.z },
      to: this.host.place(f.photo),
    };
    this.leaving.push(f);
    this.active = null;
    if (!this.queue.some((q) => q.photo)) this.host.showing(null);
  }

  private fly(f: Flight, dt: number): void {
    // Small fixed steps: the same landing at 30 and at 144 fps.
    for (let left = dt; left > 0; left -= 1 / 240) {
      const s = Math.min(left, 1 / 240);
      const pull = (k: number, c: number, x: number, v: number, to: number): number => v + (k * (to - x) - c * v) * s;
      f.vel.x = pull(60, 12, f.pos.x, f.vel.x, 0);
      f.vel.y = pull(88, 10.5, f.pos.y, f.vel.y, 0);
      f.vel.z = pull(95, 9, f.pos.z, f.vel.z, 0.12);
      f.spin.x = pull(46, 10.2, f.rot.x, f.spin.x, 0);
      f.spin.y = pull(60, 9, f.rot.y, f.spin.y, 0);
      f.spin.z = pull(60, 9, f.rot.z, f.spin.z, f.lean);
      f.pos.addScaledVector(f.vel, s);
      f.rot.addScaledVector(f.spin, s);
      if (!f.through && f.pos.z < 0.02) {
        f.through = true;
        this.stage.impact(f.pos.x, Math.max(-0.6, f.pos.y), f.speed);
        sound.thud(f.speed);
      }
    }
  }

  private pose(f: Flight): void {
    f.card.position.copy(f.pos);
    f.card.rotation.set(f.rot.x, f.rot.y, f.rot.z);
    f.card.setSize(f.w, f.h);
    const lift = Math.max(0, f.pos.z + 0.05);
    f.shadow.position.set(f.pos.x + lift * 0.12, f.pos.y - lift * 0.35 - 0.02, 0.001);
    f.shadow.rotation.z = f.rot.z;
    const soft = 0.1 + lift * 0.3;
    const sw = f.w + soft * 1.2;
    const sh = f.h * Math.abs(Math.cos(f.rot.x)) + soft * 1.2;
    f.shadow.scale.set(sw, sh, 1);
    (f.shadow.material.uniforms.size.value as Vector2).set(sw, sh);
    f.shadow.material.uniforms.soft.value = soft;
    f.shadow.material.uniforms.amount.value = 0.62 / (1 + lift * 2.4);
  }

  update(dt: number): void {
    // The first one that is ready: a photo that never arrives must not hold up the others.
    const next = this.queue.find((q) => q.photo);
    const held = this.active ? this.active.age : 0;
    const hold = next ? MIN_HOLD : this.host.holdSeconds();
    if (this.active && held > hold) this.startExit(this.active);
    if (next?.photo && !this.active) {
      this.queue.splice(this.queue.indexOf(next), 1);
      this.launch(next.shot, next.photo, next.speed);
    }

    const f = this.active;
    if (f) {
      if (f.seen) {
        f.age += dt;
        this.fly(f, dt);
      }
      this.pose(f);
      if (!f.seen) {
        // This frame draws it; by the next one it has been presented.
        f.seen = true;
        let told = false;
        const tell = (): void => {
          if (told) return;
          told = true;
          this.landedAt.set(f.shot.id, Date.now());
          this.host.landed(f.shot);
          if (this.active === f) this.host.showing(f.photo);
        };
        requestAnimationFrame(tell);
        setTimeout(tell, 40); // a covered window gets no animation frames
      }
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const l = this.leaving[i];
      const exit = l.exit!;
      l.age += dt;
      const p = Math.min(1, (l.age - exit.at) / EXIT_S);
      const e = ease(p);
      const to = exit.to();
      const mix = (a: number, b: number): number => a + (b - a) * e;
      l.pos.set(mix(exit.from.x, to.x), mix(exit.from.y, to.y), mix(exit.from.z, to.z) + Math.sin(p * Math.PI) * 0.18);
      l.w = mix(exit.from.w, to.w);
      l.h = mix(exit.from.h, to.h);
      l.rot.set(0, 0, mix(exit.from.turn, to.turn));
      const small = Math.min(l.w, l.h);
      l.card.set('radius', Math.min(0.008, small * 0.06));
      l.card.set('border', Math.min(0.021, small * 0.035));
      this.pose(l);
      l.shadow.material.uniforms.amount.value *= 1 - e;
      if (p >= 1) {
        this.leaving.splice(i, 1);
        this.drop(l);
        this.host.joined(l.photo);
      }
    }
  }
}
