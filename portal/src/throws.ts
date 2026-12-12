/**
 * The wow moment: a photo is hurled up at the ring, snaps straight and fills it
 * edge to edge. It stays, exactly as it was taken, until the next one.
 */
import { Vector3 } from 'three';
import type { Shot } from '../../shared/v2.ts';
import { Card, fitInCircle } from './card.ts';
import { fill } from './fill.ts';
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
  /** Keeps a place for it in the collage; null when it should simply dissolve. */
  place(photo: Photo): (() => Place) | null;
  joined(photo: Photo): void;
  holdSeconds(): number;
}

interface Flight {
  shot: Shot;
  photo: Photo;
  card: Card;
  /** The second camera of a Double. */
  inset: Card | null;
  speed: number;
  age: number;
  seen: boolean;
  from: Vector3;
  spin: number;
  roll: number;
  yaw: number;
  /** Size in the air and size that fills the ring. */
  air: { w: number; h: number };
  full: { w: number; h: number; y: number };
  struck: boolean;
  exit: { at: number; kind: 'dissolve' | 'pushed' | 'place'; to?: () => Place } | null;
}

/** Gesture to impact, slowest toss and hardest throw. */
const FLY_S = [0.58, 0.4];
/** From the impact until the photo fills the ring. */
const FILL_S = 0.26;
const EXIT_S = { dissolve: 1.1, pushed: 0.34, place: 0.95 };
/** A second throw waits at least this long, so the first one is still seen. */
const MIN_HOLD = 1.9;
/** Round inset: radius and centre, inside the ring at the lower left. */
const INSET_R = 0.2;
const INSET_AT = -0.52;

const inOut = (p: number): number => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
/** Past the mark and back. */
const punch = (p: number): number => 1 + 2.1 * (p - 1) ** 3 + 1.1 * (p - 1) ** 2;
const clamp = (p: number): number => Math.min(1, Math.max(0, p));

interface Waiting {
  shot: Shot;
  speed: number;
  photo: Photo | null;
}

export class Throws {
  /** Repeats of one gesture carry the same speed; a new gesture has another. */
  private readonly stage: Stage;
  private readonly host: ThrowHost;
  private readonly queue: Waiting[] = [];
  private active: Flight | null = null;
  private readonly leaving: Flight[] = [];
  private readonly landedAt = new Map<string, { speed: number }>();
  private order = 0;

  constructor(stage: Stage, host: ThrowHost) {
    this.stage = stage;
    this.host = host;
  }

  get showing(): Shot | null {
    return this.active?.shot ?? null;
  }

  add(shot: Shot, speed: number): void {
    const last = this.landedAt.get(shot.id);
    if ((this.active?.shot.id === shot.id && this.active.speed === speed) || last?.speed === speed) {
      this.host.landed(shot);
      return;
    }
    if (this.queue.some((q) => q.shot.id === shot.id)) return;
    const entry: Waiting = { shot, speed, photo: null };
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
      this.pushOut();
      this.host.showing(null);
    }
  }

  /** The operator changed the scene: the photo makes room. */
  release(): void {
    const f = this.active;
    if (!f) return;
    this.active = null;
    this.pushOut();
    this.leave(f);
    this.host.showing(null);
  }

  /** The photo that was waiting to be knocked out goes now. */
  private pushOut(): void {
    for (const old of this.leaving) if (old.exit?.kind === 'pushed' && !Number.isFinite(old.exit.at)) old.exit.at = old.age;
  }

  private drop(f: Flight): void {
    f.card.dispose();
    f.inset?.dispose();
  }

  private leave(f: Flight): void {
    const to = this.host.place(f.photo);
    f.exit = to ? { at: f.age, kind: 'place', to } : { at: f.age, kind: 'dissolve' };
    this.leaving.push(f);
  }

  private launch(shot: Shot, photo: Photo, speed: number): void {
    const card = new Card({ ...photo, inset: null }, true, { radius: 0.015, border: 0 });
    card.renderOrder = 20 + (this.order++ % 10) * 2;
    let inset: Card | null = null;
    if (photo.inset) {
      const p = { ...photo, full: photo.inset, thumb: photo.inset, aspect: photo.insetAspect, inset: null };
      inset = new Card(p, true, { radius: INSET_R, border: 0.007 });
      inset.renderOrder = card.renderOrder + 1;
      inset.set('flat2d', 1);
      inset.visible = false;
      this.stage.scene.add(inset);
    }
    const air = fitInCircle(photo.aspect, 0.82);
    const z = 1.1;
    // Just under the window's lower edge at that depth, so the next frame already shows it.
    const near = (3.5 - z) / 3.5;
    const floor = -this.stage.view.halfH * near;
    const side = (Math.random() - 0.5) * 0.5;
    const edge = this.stage.phoneEdge;
    // Or out of the mirrored phone, half of it still behind the phone's window.
    const from = edge === null ? new Vector3(side, floor - air.h * 0.28, z) : new Vector3(edge * near, floor * 0.42, z);
    this.active = {
      shot,
      photo,
      card,
      inset,
      speed,
      age: 0,
      seen: false,
      from,
      spin: -Math.PI * 2 + 0.5,
      roll: edge === null ? -side * 2.2 : -0.55,
      yaw: side * 1.5,
      air,
      full: fill(photo.aspect),
      struck: false,
      exit: null,
    };
    this.stage.scene.add(card);
    sound.whoosh(speed);
  }

  private flyFor(f: Flight): number {
    return FLY_S[0] + (FLY_S[1] - FLY_S[0]) * f.speed;
  }

  private pose(f: Flight): void {
    const T = this.flyFor(f);
    const p = clamp(f.age / T);
    const { card } = f;
    // Fast off the hand, a little slower as it reaches the ring.
    const e = 1 - (1 - p) ** 2.1;
    const turn = 1 - (1 - p) ** 1.7;
    card.position.set(f.from.x * (1 - e), f.from.y * (1 - e), 0.004 + (f.from.z - 0.004) * (1 - p ** 1.5));
    card.rotation.set(f.spin * (1 - turn), f.yaw * (1 - turn), f.roll * (1 - turn));
    card.setSize(f.air.w, f.air.h);
    if (p < 1) return;

    if (!f.struck) {
      f.struck = true;
      this.stage.impact(0, 0, f.speed);
      sound.thud(f.speed);
      // Whatever was in the ring is knocked out of it now.
      this.pushOut();
    }
    const q = clamp((f.age - T) / FILL_S);
    const k = punch(q);
    const w = f.air.w + (f.full.w - f.air.w) * k;
    card.set('clip', 1);
    card.set('flat2d', q);
    card.set('radius', 0.015 * (1 - q));
    card.setSize(w, w / f.photo.aspect);
    card.position.set(0, f.full.y * k, 0.004);
    card.rotation.set(0, 0, 0);
    if (f.inset) {
      const r = clamp((f.age - T - FILL_S - 0.12) / 0.3);
      f.inset.visible = r > 0;
      const s = Math.max(0.001, INSET_R * 2 * punch(r));
      f.inset.setSize(s, s);
      f.inset.set('radius', s / 2);
      f.inset.position.set(INSET_AT, INSET_AT, 0.006);
    }
  }

  /** False once it is gone. */
  private go(f: Flight): boolean {
    const exit = f.exit!;
    if (exit.kind === 'pushed' && !Number.isFinite(exit.at)) return true;
    const p = clamp((f.age - exit.at) / EXIT_S[exit.kind]);
    const { card, inset } = f;
    if (exit.kind === 'pushed') {
      card.position.y = f.full.y + p * p * (1 + f.full.h / 2 + 0.1);
      if (inset) inset.position.y = INSET_AT + p * p * 2.2;
      inset?.set('clip', 1);
    } else if (exit.kind === 'dissolve') {
      const k = 1 + 0.05 * inOut(p);
      card.setSize(f.full.w * k, f.full.h * k);
      card.set('opacity', 1 - inOut(p));
      inset?.set('opacity', 1 - clamp(p * 2.5));
    } else {
      const e = inOut(p);
      const to = exit.to!();
      const mix = (a: number, b: number): number => a + (b - a) * e;
      card.setSize(mix(f.full.w, to.w), mix(f.full.h, to.h));
      card.position.set(mix(0, to.x), mix(f.full.y, to.y), 0.004 + Math.sin(p * Math.PI) * 0.05);
      card.rotation.z = mix(0, to.turn);
      card.set('radius', 0.02 * e);
      inset?.set('opacity', 1 - clamp(p * 4));
    }
    return p < 1;
  }

  update(dt: number): void {
    // The first one that is ready: a photo that never arrives must not hold up the others.
    const next = this.queue.find((q) => q.photo);
    const f0 = this.active;
    if (f0 && next && f0.age > MIN_HOLD) {
      // It stays behind the new one until that one hits.
      f0.exit = { at: Infinity, kind: 'pushed' };
      this.leaving.push(f0);
      this.active = null;
    } else if (f0 && f0.age > this.host.holdSeconds()) this.release();
    if (next?.photo && !this.active) {
      this.queue.splice(this.queue.indexOf(next), 1);
      this.launch(next.shot, next.photo, next.speed);
    }

    const f = this.active;
    if (f) {
      if (f.seen) f.age += dt;
      this.pose(f);
      if (!f.seen) {
        // This frame draws it; by the next one it has been presented.
        f.seen = true;
        let told = false;
        const tell = (): void => {
          if (told) return;
          told = true;
          this.landedAt.set(f.shot.id, { speed: f.speed });
          this.host.landed(f.shot);
          if (this.active === f) this.host.showing(f.photo);
        };
        requestAnimationFrame(tell);
        setTimeout(tell, 40); // a covered window gets no animation frames
      }
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const l = this.leaving[i];
      l.age += dt;
      if (this.go(l)) continue;
      this.leaving.splice(i, 1);
      this.drop(l);
      this.host.joined(l.photo);
    }
  }
}

