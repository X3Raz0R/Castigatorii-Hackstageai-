/** Turns raw landmarks into calm, named people in mirror space: -1..1, y up, flipped like a mirror. */
import type { Body, Face } from './types.ts';

export const MAX_PEOPLE = 4;
const FORGET_S = 0.45;

/** One euro filter: still when you stand still, quick when you move. */
export class Calm {
  private x: number | null = null;
  private dx = 0;
  private readonly min: number;
  private readonly beta: number;
  constructor(min = 1.6, beta = 1.2) {
    this.min = min;
    this.beta = beta;
  }
  to(v: number, dt: number): number {
    if (this.x === null || dt <= 0) return (this.x ??= v);
    const a = (hz: number) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
    this.dx += a(1) * ((v - this.x) / dt - this.dx);
    this.x += a(this.min + this.beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
}

export interface Hand {
  x: number;
  y: number;
  /** Lean of the forearm from straight up, radians, positive to the right. */
  lean: number;
  up: boolean;
}

export interface Head {
  x: number;
  y: number;
  r: number;
  yaw: number;
  pitch: number;
  roll: number;
  mouth: number;
  blinkL: number;
  blinkR: number;
  smile: number;
}

export interface Person {
  /** Keeps its number while in view, so a head stays on its own shoulders. */
  id: number;
  slot: number;
  age: number;
  missing: number;
  /** Middle of the shoulders, half the shoulder line, the way down to the hips. */
  top: [number, number];
  side: [number, number];
  down: [number, number];
  light: number;
  head: Head;
  hands: [Hand, Hand];
}

interface Known extends Person {
  calm: Map<string, Calm>;
}

const X = (b: Body, i: number) => 1 - 2 * b.pose[i * 4];
const Y = (b: Body, i: number) => 1 - 2 * b.pose[i * 4 + 1];
const SEEN = (b: Body, i: number) => b.pose[i * 4 + 3];

export class People {
  list: Person[] = [];
  private nextId = 1;

  update(bodies: Body[], faces: Face[], dt: number): Person[] {
    const known = this.list as Known[];
    for (const p of known) p.missing += dt;
    const freeFaces = [...faces];
    const real = bodies.filter((b) => SEEN(b, 11) > 0.4 && SEEN(b, 12) > 0.4 && Math.hypot(X(b, 11) - X(b, 12), Y(b, 11) - Y(b, 12)) > 0.05);
    const free = new Set(known);
    for (const b of real) {
      const mx = (X(b, 11) + X(b, 12)) / 2;
      const my = (Y(b, 11) + Y(b, 12)) / 2;
      const width = Math.hypot(X(b, 11) - X(b, 12), Y(b, 11) - Y(b, 12));
      let who: Known | null = null;
      let best = Math.max(0.35, width * 1.2);
      for (const p of free) {
        const d = Math.hypot(p.top[0] - mx, p.top[1] - my);
        if (d < best) [best, who] = [d, p];
      }
      if (who) free.delete(who);
      else {
        const slot = [0, 1, 2, 3].find((s) => !known.some((p) => p.slot === s));
        if (slot === undefined) continue;
        who = { id: this.nextId++, slot, age: 0, calm: new Map() } as unknown as Known;
        known.push(who);
      }
      who.missing = 0;
      who.age += dt;
      this.fill(who, b, freeFaces, dt);
    }
    this.list = known.filter((p) => p.missing < FORGET_S);
    return this.list;
  }

  private fill(p: Known, b: Body, faces: Face[], dt: number): void {
    const c = (name: string, v: number, min?: number, beta?: number): number => {
      let f = p.calm.get(name);
      if (!f) p.calm.set(name, (f = new Calm(min, beta)));
      return f.to(v, dt);
    };
    // Whoever turns round still has a chest that reads from left to right.
    const [l, r] = X(b, 11) <= X(b, 12) ? [11, 12] : [12, 11];
    const [hl, hr] = [l + 12, r + 12];
    const lx = c('lx', X(b, l));
    const ly = c('ly', Y(b, l));
    const rx = c('rx', X(b, r));
    const ry = c('ry', Y(b, r));
    const width = Math.hypot(rx - lx, ry - ly);
    p.top = [(lx + rx) / 2, (ly + ry) / 2];
    p.side = [(rx - lx) / 2, (ry - ly) / 2];
    let dx = c('hx', (X(b, hl) + X(b, hr)) / 2) - p.top[0];
    let dy = c('hy', (Y(b, hl) + Y(b, hr)) / 2) - p.top[1];
    // Hips below the picture are a guess: keep them believable.
    const long = Math.hypot(dx, dy) || 1e-3;
    const k = Math.max(width * 1.05, Math.min(width * 1.9, long)) / long;
    dx *= k;
    dy *= k;
    p.down = dy > -width * 0.5 ? [0, -width * 1.35] : [dx, dy];
    p.light = c('light', b.shirtLight, 0.6, 0);

    const ears = Math.hypot(X(b, 7) - X(b, 8), Y(b, 7) - Y(b, 8));
    const hx = (X(b, 7) + X(b, 8)) / 2;
    const hy = (Y(b, 7) + Y(b, 8)) / 2;
    const at = faces.findIndex((f) => Math.hypot(1 - 2 * f.x - X(b, 0), 1 - 2 * f.y - Y(b, 0)) < Math.max(0.1, f.size * 2.2));
    const f = at >= 0 ? faces.splice(at, 1)[0] : null;
    const eyeRoll = Math.atan2(Y(b, r === 12 ? 5 : 2) - Y(b, r === 12 ? 2 : 5), Math.abs(X(b, 2) - X(b, 5)) + 1e-3);
    const size = f ? f.size * 2 * 1.32 : Math.max(ears * 0.95, width * 0.36);
    const old = p.head;
    p.head = {
      x: c('headx', f ? 1 - 2 * f.x : hx, 2.2, 2),
      y: c('heady', (f ? 1 - 2 * f.y : hy) + size * 0.2, 2.2, 2),
      r: c('headr', size, 1, 0.6),
      yaw: c('yaw', f ? -f.yaw : Math.max(-1, Math.min(1, ((X(b, 0) - hx) / Math.max(ears, 0.02)) * 1.2)), 1.6, 0.6),
      pitch: c('pitch', f ? f.pitch : 0, 1.6, 0.6),
      roll: c('roll', f ? -f.roll : eyeRoll, 1.6, 0.6),
      mouth: f ? f.mouth : (old?.mouth ?? 0) * 0.8,
      // In a mirror your left eye is on the left.
      blinkL: f ? f.blinkL : 0,
      blinkR: f ? f.blinkR : 0,
      smile: f ? f.smile : (old?.smile ?? 0.3),
    };

    p.hands = [11, 12].map((sh, i): Hand => {
      const [el, wr, pinky, index] = [sh + 2, sh + 4, sh + 6, sh + 8];
      const was = p.hands?.[i];
      const x = c(`hand${i}x`, (X(b, wr) + X(b, pinky) * 1.5 + X(b, index) * 1.5) / 4, 2.4, 2.4);
      const y = c(`hand${i}y`, (Y(b, wr) + Y(b, pinky) * 1.5 + Y(b, index) * 1.5) / 4, 2.4, 2.4);
      const lean = c(`lean${i}`, Math.atan2(X(b, wr) - X(b, el), Math.max(0.02, Y(b, wr) - Y(b, el))), 1.4, 0.4);
      // Raised: the hand is over the elbow and near the shoulder or higher. Easier to keep than to start.
      const reach = width * (was?.up ? 0.55 : 0.25);
      const up = SEEN(b, wr) > 0.5 && Y(b, wr) > Y(b, el) + width * 0.1 && Y(b, wr) > Y(b, sh) - reach && Math.abs(x) < 1.05 && y < 1.05;
      return { x, y, lean, up };
    }) as [Hand, Hand];
  }
}
