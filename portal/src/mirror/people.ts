/** Turns raw landmarks into calm, named people in mirror space: -1..1, y up, flipped like a mirror. */
import type { Body, Face } from './types.ts';

export const MAX_PEOPLE = 6;
const FORGET_S = 0.45;
/** A glimpse shorter than this is not a person yet. */
const PROVE_S = 0.06;
/** A hand must stay up (or down) this long before the product comes (or goes). */
const RAISE_S = 0.07;
const DROP_S = 0.22;
/** Never guess further ahead than this. */
const AHEAD_S = 0.12;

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
    this.dx += a(1.5) * ((v - this.x) / dt - this.dx);
    this.x += a(this.min + this.beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
  /** Where it will be a moment after the last reading. */
  ahead(s: number): number {
    return (this.x ?? 0) + this.dx * Math.min(AHEAD_S, Math.max(0, s));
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

/** Shoulders and hips as seen from the head, in head sizes. */
interface Build {
  top: [number, number];
  side: [number, number];
  down: [number, number];
}

interface Known extends Person {
  calm: Map<string, Calm>;
  /** Seconds between the last reading and the picture shown. */
  bodyLate: number;
  headLate: number;
  faceGone: number;
  build: Build;
  /** From the head as the body tells it to the head as the face tells it, in head sizes. */
  off: [number, number, number];
  /** How long each hand has been the other way than `up` says. */
  turning: [number, number];
}

const AVERAGE: Build = { top: [0, -1.75], side: [1.4, 0], down: [0, -3.9] };
/** The whole head, hair included, against the face from hairline to chin. */
const HEAD = 1.32;

const X = (b: Body, i: number) => 1 - 2 * b.pose[i * 4];
const Y = (b: Body, i: number) => 1 - 2 * b.pose[i * 4 + 1];
const SEEN = (b: Body, i: number) => b.pose[i * 4 + 3];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The head as the body model sees it. */
function headOf(b: Body): { x: number; y: number; r: number; ears: number } {
  const ears = Math.hypot(X(b, 7) - X(b, 8), Y(b, 7) - Y(b, 8));
  const x = (X(b, 7) + X(b, 8)) / 2;
  const y = (Y(b, 7) + Y(b, 8)) / 2;
  const width = Math.hypot(X(b, 11) - X(b, 12), Y(b, 11) - Y(b, 12));
  const long = Math.hypot((X(b, 11) + X(b, 12) - X(b, 23) - X(b, 24)) / 2, (Y(b, 11) + Y(b, 12) - Y(b, 23) - Y(b, 24)) / 2);
  // From the side both ears and shoulders fall together; the back keeps its length.
  const r = Math.max(ears * 0.95, width * 0.36, SEEN(b, 23) > 0.6 && SEEN(b, 24) > 0.6 ? long * 0.28 : 0);
  return { x, y: y + r * 0.15, r, ears };
}

const faceX = (f: Face) => 1 - 2 * f.x;
const faceY = (f: Face) => 1 - 2 * f.y;
const faceR = (f: Face) => f.size * 2 * HEAD;

/**
 * Pairs things up so that the whole comes out best, not the first one: as many
 * pairs as possible, then the smallest sum. `null` cost: never together.
 * Returns the column for each row, or -1.
 */
export function pair(rows: number, cols: number, cost: (row: number, col: number) => number | null): number[] {
  const table = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => cost(r, c)));
  const left = new Map<string, { sum: number; pick: number[] }>();
  const best = (r: number, used: number): { sum: number; pick: number[] } => {
    if (r === rows) return { sum: 0, pick: [] };
    const key = `${r},${used}`;
    const had = left.get(key);
    if (had) return had;
    const rest = best(r + 1, used);
    let out = { sum: rest.sum + 1000, pick: [-1, ...rest.pick] };
    for (let c = 0; c < cols; c++) {
      const v = table[r][c];
      if (v === null || used & (1 << c)) continue;
      const next = best(r + 1, used | (1 << c));
      if (next.sum + v < out.sum) out = { sum: next.sum + v, pick: [c, ...next.pick] };
    }
    left.set(key, out);
    return out;
  };
  return best(0, 0).pick;
}

interface Sight {
  body: Body | null;
  face: Face | null;
  x: number;
  y: number;
  r: number;
}

/** Who is in the picture: every face on its own body, nobody twice, and a face alone is a person too. */
export function sights(bodies: Body[], faces: Face[]): Sight[] {
  const good = bodies.filter((b) => SEEN(b, 11) > 0.4 && SEEN(b, 12) > 0.4 && Math.hypot(X(b, 11) - X(b, 12), Y(b, 11) - Y(b, 12)) > 0.03);
  const trust = (b: Body) => [0, 7, 8, 11, 12, 13, 14, 23, 24].reduce((s, i) => s + SEEN(b, i), 0);
  good.sort((a, b) => trust(b) - trust(a));
  const heads = good.map(headOf);
  const on = pair(good.length, faces.length, (i, j) => {
    const size = faces[j].size * 2;
    const d = Math.hypot(faceX(faces[j]) - (X(good[i], 0) + heads[i].x) / 2, faceY(faces[j]) - (Y(good[i], 0) + heads[i].y) / 2) / size;
    const ratio = Math.abs(Math.log(faceR(faces[j]) / heads[i].r));
    return d < 1.5 && ratio < 1.4 ? d + ratio * 0.3 : null;
  });
  const out: Sight[] = [];
  const taken = new Set(on);
  const add = (body: Body | null, face: Face | null, x: number, y: number, r: number): void => {
    // Two heads cannot sit in one place: the second is the same person seen again.
    if (!out.some((o) => Math.hypot(o.x - x, o.y - y) < Math.min(o.r, r) * 0.75)) out.push({ body, face, x, y, r });
  };
  const faced = (f: Face, b: Body | null): void => add(b, f, faceX(f), faceY(f) + faceR(f) * 0.17, faceR(f));
  on.forEach((j, i) => j >= 0 && faced(faces[j], good[i]));
  faces.forEach((f, j) => !taken.has(j) && faced(f, null));
  on.forEach((j, i) => j < 0 && add(good[i], null, heads[i].x, heads[i].y, heads[i].r));
  return out;
}

export class People {
  list: Person[] = [];
  private known: Known[] = [];
  private nextId = 1;
  private lastBodies: Body[] | null = null;
  private lastFaces: Face[] | null = null;

  /** The same array as last time means nothing newer was read: everyone just moves on a little. */
  update(bodies: Body[], faces: Face[], dt: number): Person[] {
    const newBodies = bodies !== this.lastBodies;
    const newFaces = faces !== this.lastFaces;
    this.lastBodies = bodies;
    this.lastFaces = faces;
    for (const p of this.known) {
      p.age += dt;
      p.bodyLate += dt;
      p.headLate += dt;
      p.faceGone += dt;
      if (p.missing > 0) p.missing += dt;
    }
    if (newBodies || newFaces) this.meet(sights(bodies, faces), newBodies, newFaces, dt);
    this.known = this.known.filter((p) => p.missing < FORGET_S && !(p.missing > 0 && p.age < PROVE_S * 2));
    for (const p of this.known) this.place(p);
    this.list = this.known.filter((p) => p.age >= PROVE_S);
    return this.list;
  }

  private meet(seen: Sight[], newBodies: boolean, newFaces: boolean, dt: number): void {
    const known = this.known;
    const who = pair(seen.length, known.length, (i, j) => {
      const s = seen[i];
      const p = known[j];
      const d = Math.hypot(p.head.x - s.x, p.head.y - s.y);
      return d < Math.max(0.3, s.r * 2.5) ? d + Math.abs(Math.log(p.head.r / s.r)) * 0.1 : null;
    });
    const found = new Set(who);
    known.forEach((p, j) => {
      if (!found.has(j) && p.missing === 0) p.missing = dt;
    });
    seen.forEach((s, i) => {
      let p = known[who[i]];
      if (!p) {
        let slot = Array.from({ length: MAX_PEOPLE }, (_, n) => n).find((n) => !this.known.some((k) => k.slot === n));
        if (slot === undefined) {
          // Full: whoever left makes room.
          const gone = this.known.filter((k) => k.missing > 0).sort((a, b) => b.missing - a.missing)[0];
          if (!gone) return;
          this.known = this.known.filter((k) => k !== gone);
          slot = gone.slot;
        }
        p = this.born(slot, s);
        this.known.push(p);
      }
      p.missing = 0;
      this.readHead(p, s, newBodies, newFaces);
      this.readBody(p, s, newBodies);
    });
  }

  private born(slot: number, s: Sight): Known {
    const down = { x: s.x, y: s.y - s.r * 3, lean: 0, up: false };
    return {
      id: this.nextId++,
      slot,
      age: 0,
      missing: 0,
      top: [0, 0],
      side: [0, 0],
      down: [0, 0],
      light: 0.5,
      head: { x: s.x, y: s.y, r: s.r, yaw: 0, pitch: 0, roll: 0, mouth: 0, blinkL: 0, blinkR: 0, smile: 0.3 },
      hands: [down, { ...down }],
      calm: new Map(),
      bodyLate: 0,
      headLate: 0,
      faceGone: 9,
      build: { ...AVERAGE },
      off: [0, 0, 1],
      turning: [0, 0],
    };
  }

  private calm(p: Known, name: string, min?: number, beta?: number): Calm {
    let f = p.calm.get(name);
    if (!f) p.calm.set(name, (f = new Calm(min, beta)));
    return f;
  }

  private readHead(p: Known, s: Sight, newBodies: boolean, newFaces: boolean): void {
    const { body: b, face: f } = s;
    if (f && b) {
      // Remember how the two disagree, so nothing jumps when the face turns away.
      const h = headOf(b);
      const k = p.age < 0.2 ? 1 : 0.2;
      p.off[0] += ((s.x - h.x) / s.r - p.off[0]) * k;
      p.off[1] += ((s.y - h.y) / s.r - p.off[1]) * k;
      p.off[2] += (s.r / h.r - p.off[2]) * k;
    }
    let to: { x: number; y: number; r: number; yaw: number; pitch: number; roll: number; late: number };
    if (f) {
      p.faceGone = 0;
      if (!newFaces) return;
      to = { x: s.x, y: s.y, r: s.r, yaw: -f.yaw, pitch: f.pitch, roll: -f.roll, late: f.late };
    } else {
      // A face missed once or twice is not a head that turned away.
      if (!b || !newBodies || p.faceGone < 0.15) return;
      const h = headOf(b);
      for (const i of [0, 1]) p.off[i] *= 0.95;
      p.off[2] += (1 - p.off[2]) * 0.01;
      const [l, r] = X(b, 2) <= X(b, 5) ? [2, 5] : [5, 2];
      const r1 = h.r * p.off[2];
      to = {
        x: h.x + p.off[0] * r1,
        y: h.y + p.off[1] * r1,
        r: r1,
        yaw: clamp(((X(b, 0) - h.x) / Math.max(h.ears, h.r * 0.75)) * 1.5, -1.35, 1.35),
        pitch: 0,
        roll: clamp(Math.atan2(Y(b, r) - Y(b, l), X(b, r) - X(b, l) + h.r * 0.2), -0.6, 0.6),
        late: b.late,
      };
    }
    const dt = Math.max(0.008, p.headLate - to.late);
    p.headLate = to.late;
    this.calm(p, 'headx', 2.2, 2).to(to.x, dt);
    this.calm(p, 'heady', 2.2, 2).to(to.y, dt);
    this.calm(p, 'headr', 1, 0.6).to(to.r, dt);
    this.calm(p, 'yaw', 1.6, 0.6).to(to.yaw, dt);
    this.calm(p, 'pitch', 1.6, 0.6).to(to.pitch, dt);
    this.calm(p, 'roll', 1.6, 0.6).to(to.roll, dt);
    this.calm(p, 'mouth', 5, 1).to(f ? f.mouth : 0, dt);
    this.calm(p, 'smile', 2, 1).to(f ? f.smile : 0.3, dt);
    // In a mirror your left eye is on the left.
    this.calm(p, 'blinkL', 8, 3).to(f ? f.blinkL : 0, dt);
    this.calm(p, 'blinkR', 8, 3).to(f ? f.blinkR : 0, dt);
  }

  private readBody(p: Known, s: Sight, newBodies: boolean): void {
    const b = s.body;
    const feed = (name: string, v: number, dt: number, min?: number, beta?: number): number => this.calm(p, name, min, beta).to(v, dt);
    if (!b) {
      // Only a face: the shoulders hang where this person had them last, or where most people have them.
      if (!s.face || (!newBodies && p.calm.has('lx'))) return;
      const dt = Math.max(0.008, p.bodyLate - s.face.late);
      p.bodyLate = s.face.late;
      const { top, side, down } = p.build;
      const [mx, my] = [s.x + top[0] * s.r, s.y + top[1] * s.r];
      feed('lx', mx - side[0] * s.r, dt);
      feed('ly', my - side[1] * s.r, dt);
      feed('rx', mx + side[0] * s.r, dt);
      feed('ry', my + side[1] * s.r, dt);
      feed('hx', mx + down[0] * s.r, dt);
      feed('hy', my + down[1] * s.r, dt);
      feed('light', s.face.shirtLight, dt, 0.6, 0);
      for (const i of [0, 1]) this.raise(p, i, false, dt);
      return;
    }
    if (!newBodies) return;
    const dt = Math.max(0.008, p.bodyLate - b.late);
    p.bodyLate = b.late;
    // Whoever turns round still has a chest that reads from left to right.
    const [l, r] = X(b, 11) <= X(b, 12) ? [11, 12] : [12, 11];
    const [lx, ly, rx, ry] = [X(b, l), Y(b, l), X(b, r), Y(b, r)];
    const [mx, my] = [(lx + rx) / 2, (ly + ry) / 2];
    // Hips below the picture are a guess: keep them believable.
    let dx = (X(b, l + 12) + X(b, r + 12)) / 2 - mx;
    let dy = (Y(b, l + 12) + Y(b, r + 12)) / 2 - my;
    const long = Math.hypot(dx, dy) || 1e-3;
    const seen = Math.hypot(rx - lx, ry - ly);
    const width = clamp(long * 0.5, seen, Math.max(seen, s.r * 2.4));
    const k = clamp(long, width * 1.05, width * 1.9) / long;
    [dx, dy] = dy > -width * 0.5 ? [0, -width * 1.35] : [dx * k, dy * k];
    // From the side the shoulder line shrinks, the shirt does not. What is left of the
    // line then points anywhere, so the shirt hangs square to the back instead.
    const trust = clamp((seen / width - 0.45) / 0.4, 0, 1);
    const back = Math.hypot(dx, dy);
    const [ax, ay] = [((rx - lx) / seen) * trust - (dy / back) * (1 - trust), ((ry - ly) / seen) * trust + (dx / back) * (1 - trust)];
    const line = Math.hypot(ax, ay) || 1;
    const [sx, sy] = [(ax / line) * (width / 2), (ay / line) * (width / 2)];
    feed('lx', mx - sx, dt);
    feed('ly', my - sy, dt);
    feed('rx', mx + sx, dt);
    feed('ry', my + sy, dt);
    feed('hx', mx + dx, dt);
    feed('hy', my + dy, dt);
    feed('light', b.shirtLight, dt, 0.6, 0);
    if (s.face) p.build = { top: [(mx - s.x) / s.r, (my - s.y) / s.r], side: [sx / s.r, sy / s.r], down: [dx / s.r, dy / s.r] };

    for (const i of [0, 1]) {
      const [sh, el, wr] = [11 + i, 13 + i, 15 + i];
      const hand = (of: typeof X) => (of(b, wr) + of(b, wr + 2) * 1.5 + of(b, wr + 4) * 1.5) / 4;
      const [x, y] = [hand(X), hand(Y)];
      feed(`hand${i}x`, x, dt, 2.4, 2.4);
      feed(`hand${i}y`, y, dt, 2.4, 2.4);
      const was = p.hands[i].up;
      feed(`lean${i}`, Math.atan2(X(b, wr) - X(b, el), Math.max(0.02, Y(b, wr) - Y(b, el))), dt, 1.4, 0.4);
      const steep = (y - Y(b, el)) / Math.max(1e-3, Math.hypot(x - X(b, el), y - Y(b, el)));
      const high = (y - Y(b, sh)) / width;
      const inside = Math.abs(x) < 1.05 && y < 1.05;
      this.raise(p, i, inside && SEEN(b, wr) > (was ? 0.3 : 0.5) && raised(steep, high, was), dt);
    }
  }

  private raise(p: Known, i: number, want: boolean, dt: number): void {
    const h = p.hands[i];
    p.turning[i] = want === h.up ? 0 : p.turning[i] + dt;
    if (p.turning[i] < (want ? RAISE_S : DROP_S)) return;
    h.up = want;
    p.turning[i] = 0;
  }

  /** Everything where it is in the picture shown, which may be a little newer than the readings. */
  private place(p: Known): void {
    const at = (name: string, late: number): number => this.calm(p, name).ahead(late);
    // Whoever is gone for a moment stays put instead of sliding on.
    const [hl, bl] = p.missing > 0 ? [0, 0] : [p.headLate, p.bodyLate];
    const eyes = (n: string) => clamp(at(n, 0), 0, 1);
    if (p.calm.has('headx')) {
      p.head = {
        x: at('headx', hl),
        y: at('heady', hl),
        r: at('headr', 0),
        yaw: at('yaw', hl),
        pitch: at('pitch', hl),
        roll: at('roll', hl),
        mouth: eyes('mouth'),
        blinkL: eyes('blinkL'),
        blinkR: eyes('blinkR'),
        smile: eyes('smile'),
      };
    }
    const [lx, ly, rx, ry] = ['lx', 'ly', 'rx', 'ry'].map((n) => at(n, bl));
    p.top = [(lx + rx) / 2, (ly + ry) / 2];
    p.side = [(rx - lx) / 2, (ry - ly) / 2];
    p.down = [at('hx', bl) - p.top[0], at('hy', bl) - p.top[1]];
    p.light = at('light', 0);
    if (p.calm.has('hand0x')) {
      p.hands = [0, 1].map((i): Hand => ({ x: at(`hand${i}x`, bl), y: at(`hand${i}y`, bl), lean: at(`lean${i}`, 0), up: p.hands[i].up })) as [Hand, Hand];
    }
  }
}

/**
 * A bent arm holds something up as soon as the hand is at shoulder height; an arm
 * stretched sideways only when it is clearly above. Easier to keep than to start.
 * @param steep 1: the forearm points straight up, 0: it lies flat
 * @param high how far the hand is above the shoulder, in shoulder widths
 */
export function raised(steep: number, high: number, was: boolean): boolean {
  const bent = clamp((steep - 0.35) / 0.35, 0, 1);
  return high > 0.4 - 0.62 * bent - (was ? 0.28 : 0);
}
