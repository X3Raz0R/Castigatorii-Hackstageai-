/** Turns raw landmarks into calm, named people in mirror space: -1..1, y up, flipped like a mirror. */
import type { Body, Face } from './types.ts';

export const MAX_PEOPLE = 6;
const FORGET_S = 0.45;
/** A glimpse shorter than this is not a person yet. */
const PROVE_S = 0.06;
/** A hand must stay up (or down) this long before the product comes (or goes). */
const RAISE_S = 0.07;
const DROP_S = 0.22;
/** Eyes not read for this long begin to fade. */
const EYES_S = 0.2;
/** How eagerly the face is followed. On a film of people dancing, 2 left things 13 px behind in a 1000 px mirror, this leaves under 2. */
const QUICK = 80;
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
  to(v: number, dt: number, beta = this.beta): number {
    if (this.x === null || dt <= 0) return (this.x ??= v);
    const a = (hz: number) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
    this.dx += a(3) * ((v - this.x) / dt - this.dx);
    this.x += a(this.min + beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
  /** Where it will be a moment after the last reading. */
  ahead(s: number): number {
    return (this.x ?? 0) + this.dx * Math.min(AHEAD_S, Math.max(0, s));
  }
}

export interface Hand {
  /** The middle of the fist: three quarters of the way from the wrist to the knuckles, where the fingers close. */
  x: number;
  y: number;
  /** Lean of the forearm from straight up, radians, positive to the right. */
  lean: number;
  up: boolean;
  /** From the wrist to the middle between the index and little finger's knuckles: how big a thing looks in it. */
  size: number;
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
  /** Between the outer corners of the eyes; `eyeR` is half the true way from one to the other, also when the head is turned. */
  eyeX: number;
  eyeY: number;
  eyeR: number;
  /** 1 while the eyes are really seen, 0 soon after the face is gone: nothing worn on them may stay behind. */
  eyes: number;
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
  /** How many readings found them: one alone may be a mistake. */
  reads: number;
  build: Build;
  /** From the head as the body tells it to the head as the face tells it, in head sizes. */
  off: [number, number, number];
  /** How long each hand has been the other way than `up` says. */
  turning: [number, number];
}

const AVERAGE: Build = { top: [0, -1.75], side: [1.4, 0], down: [0, -3.9] };
/** The whole head, hair included, against the face from hairline to chin. */
const HEAD = 1.32;
/** Wrist to knuckles against that head, for most people. */
const HAND = 0.65;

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

type Point = [number, number];
/** The corners of a torso, in order round it: shoulder, shoulder, hip, hip. */
const torso = (b: Body): Point[] => [11, 12, 24, 23].map((i) => [X(b, i), Y(b, i)]);
/** The same with the neck and the upper arms: everything one person covers below the head. */
function trunk(b: Body): Point[] {
  const [p, q, r, s] = torso(b);
  const [wx, wy] = [(p[0] - q[0]) * 0.25, (p[1] - q[1]) * 0.25];
  const up = Math.hypot(wx, wy) * 1.6;
  const [hx, hy] = [(r[0] + s[0]) / 2, (r[1] + s[1]) / 2];
  return [[p[0] + wx, p[1] + wy + up], [q[0] - wx, q[1] - wy + up], [hx - wx * 3, hy - wy * 3], [hx + wx * 3, hy + wy * 3]];
}
const twice = (q: Point[]): number => q.reduce((s, [x, y], i) => s + x * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * y, 0);
const area = (q: Point[]): number => Math.abs(twice(q)) / 2;

/** How much of one body's torso lies on the other body, 0..1. */
function covered(b: Body, of: Body): number {
  const whole = torso(b);
  const q = trunk(of);
  const turn = Math.sign(twice(q));
  // Cut the one along each edge of the other.
  let cut = whole;
  q.forEach(([x0, y0], i) => {
    const [x1, y1] = q[(i + 1) % 4];
    const side = ([x, y]: Point): number => ((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) * turn;
    cut = cut.flatMap((c, n) => {
      const d = cut[(n + 1) % cut.length];
      const [sc, sd] = [side(c), side(d)];
      const out: Point[] = sc >= 0 ? [c] : [];
      if (sc >= 0 !== sd >= 0) out.push([c[0] + ((d[0] - c[0]) * sc) / (sc - sd), c[1] + ((d[1] - c[1]) * sc) / (sc - sd)]);
      return out;
    });
  });
  return area(cut) / Math.max(1e-4, area(whole));
}

/**
 * The pose model sometimes finds a second, smaller body inside a big one that leaves the picture.
 * A real neighbour shows a head clear of the other's head and above the other's shoulders.
 */
function ghost(b: Body, of: Body, head: Spot, ofHead: Spot): boolean {
  const on = covered(b, of);
  // An arm is sometimes taken for somebody: whoever looks over a shoulder has the whole head above it.
  if (head.y < (Y(of, 11) + Y(of, 12)) / 2 + head.r) return on > 0.35;
  return on > 0.6 && Math.hypot(head.x - ofHead.x, head.y - ofHead.y) < (head.r + ofHead.r) * 0.75;
}

interface Spot {
  x: number;
  y: number;
  r: number;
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
  const standing = (b: Body) => (Y(b, 23) + Y(b, 24) - Y(b, 11) - Y(b, 12)) / 2 < Math.hypot(X(b, 11) - X(b, 12), Y(b, 11) - Y(b, 12)) * 0.5;
  let good = bodies.filter((b) => SEEN(b, 11) > 0.4 && SEEN(b, 12) > 0.4 && Math.hypot(X(b, 11) - X(b, 12), Y(b, 11) - Y(b, 12)) > 0.03 && standing(b));
  // Whoever stands close has hips below the picture: that must not count against them, and a body inside a body is the smaller one.
  const trust = (b: Body) => [0, 7, 8, 11, 12, 13, 14].reduce((s, i) => s + SEEN(b, i), 0) + Math.sqrt(area(torso(b))) * 4;
  good.sort((a, b) => trust(b) - trust(a));
  const fit = (b: Body, f: Face): number | null => {
    const h = headOf(b);
    const d = Math.hypot(faceX(f) - (X(b, 0) + h.x) / 2, faceY(f) - (Y(b, 0) + h.y) / 2) / (f.size * 2);
    const ratio = Math.abs(Math.log(faceR(f) / h.r));
    return d < 1.5 && ratio < 1.4 ? d + ratio * 0.3 : null;
  };
  const own = pair(good.length, faces.length, (i, j) => fit(good[i], faces[j]));
  const real: number[] = [];
  good.forEach((b, i) => {
    const of = real.find((k) => ghost(b, good[k], headOf(b), headOf(good[k])));
    // A face that would fit the other body just as well proves nothing, unless that one has its own.
    const proven = of !== undefined && own[i] >= 0 && (own[of] >= 0 || fit(good[of], faces[own[i]]) === null);
    if (of === undefined || proven) real.push(i);
  });
  good = real.map((i) => good[i]);
  const heads = good.map(headOf);
  const on = pair(good.length, faces.length, (i, j) => fit(good[i], faces[j]));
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
    this.known = this.known.filter((p) => p.missing < FORGET_S && !(p.missing > 0 && (p.reads < 2 || p.age < PROVE_S * 2)));
    for (const p of this.known) this.place(p);
    this.list = this.known.filter((p) => p.age >= PROVE_S && p.reads > 1);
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
      if ((s.body && newBodies) || (s.face && newFaces)) p.reads++;
      this.readHead(p, s, newBodies, newFaces);
      this.readBody(p, s, newBodies);
    });
  }

  private born(slot: number, s: Sight): Known {
    const down = { x: s.x, y: s.y - s.r * 3, lean: 0, up: false, size: s.r * HAND };
    return {
      id: this.nextId++,
      slot,
      age: 0,
      missing: 0,
      top: [0, 0],
      side: [0, 0],
      down: [0, 0],
      light: 0.5,
      head: { x: s.x, y: s.y, r: s.r, yaw: 0, pitch: 0, roll: 0, mouth: 0, blinkL: 0, blinkR: 0, smile: 0.3, eyeX: s.x, eyeY: s.y, eyeR: s.r * 0.5, eyes: 0 },
      hands: [down, { ...down }],
      calm: new Map(),
      bodyLate: 0,
      headLate: 0,
      faceGone: 9,
      reads: 0,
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
    const gone = p.faceGone;
    if (f) {
      if (!newFaces) return;
      p.faceGone = f.late;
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
    // The face is read finely enough to follow at once; the body model's idea of a head trembles.
    this.calm(p, 'headx', 1.5).to(to.x, dt, f ? QUICK : 3);
    this.calm(p, 'heady', 1.5).to(to.y, dt, f ? QUICK : 3);
    this.calm(p, 'headr', 1, 0.6).to(to.r, dt);
    this.calm(p, 'yaw', 1.6).to(to.yaw, dt, f ? 6 : 0.6);
    this.calm(p, 'pitch', 1.6).to(to.pitch, dt, f ? 6 : 0.6);
    this.calm(p, 'roll', 1.6).to(to.roll, dt, f ? 10 : 0.6);
    if (f) {
      // Seen again after a while: start afresh instead of sliding over from where they were.
      if (gone > EYES_S) for (const n of ['eyeX', 'eyeY', 'eyeR']) p.calm.delete(n);
      this.calm(p, 'eyeX', 1, QUICK).to(1 - 2 * f.eyeX, dt);
      this.calm(p, 'eyeY', 1, QUICK).to(1 - 2 * f.eyeY, dt);
      // Turned away the eyes come closer together in the picture, the glasses do not shrink.
      this.calm(p, 'eyeR', 1, 3).to((f.eyeSpan * 2) / Math.max(0.5, Math.cos(f.yaw)), dt);
    }
    this.calm(p, 'mouth', 5, 1).to(f ? f.mouth : 0, dt);
    this.calm(p, 'smile', 2, 1).to(f ? f.smile : 0.3, dt);
    // In a mirror your left eye is on the left.
    this.calm(p, 'blinkL', 8, 3).to(f ? f.blinkL : 0, dt);
    this.calm(p, 'blinkR', 8, 3).to(f ? f.blinkR : 0, dt);
  }

  private readBody(p: Known, s: Sight, newBodies: boolean): void {
    const b = s.body;
    const feed = (name: string, v: number, dt: number, min?: number, beta = 6): number => this.calm(p, name, min, beta).to(v, dt);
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
      feed(`hand${i}x`, x, dt, 2.4, 12);
      feed(`hand${i}y`, y, dt, 2.4, 12);
      // A hand pointing at the camera looks short, but what it holds does not shrink with it.
      const long = Math.hypot((X(b, wr + 2) + X(b, wr + 4)) / 2 - X(b, wr), (Y(b, wr + 2) + Y(b, wr + 4)) / 2 - Y(b, wr));
      feed(`size${i}`, clamp(long, s.r * HAND * 0.75, s.r * HAND * 1.5), dt, 0.5, 0.3);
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
        eyeX: at('eyeX', hl),
        eyeY: at('eyeY', hl),
        eyeR: at('eyeR', 0),
        eyes: p.calm.has('eyeX') ? clamp(1 - (p.faceGone - EYES_S) / 0.15, 0, 1) : 0,
      };
    }
    const [lx, ly, rx, ry] = ['lx', 'ly', 'rx', 'ry'].map((n) => at(n, bl));
    p.top = [(lx + rx) / 2, (ly + ry) / 2];
    p.side = [(rx - lx) / 2, (ry - ly) / 2];
    p.down = [at('hx', bl) - p.top[0], at('hy', bl) - p.top[1]];
    p.light = at('light', 0);
    if (p.calm.has('hand0x')) {
      p.hands = [0, 1].map((i): Hand => ({ x: at(`hand${i}x`, bl), y: at(`hand${i}y`, bl), lean: at(`lean${i}`, 0), up: p.hands[i].up, size: at(`size${i}`, 0) })) as [Hand, Hand];
    }
  }
}

/** No hand of yours: none near. */
export const NO_HAND = -1;
/** No hand of yours: one well within reach went to someone nearer, so whatever skin is there is theirs. */
export const THEIR_HAND = -2;

/**
 * Gives each hand the hand model found to the person and side whose guessed hand is nearest,
 * so that the whole comes out best, never further than `reach` shoulder widths.
 * All in mirror space. Returns, per person, per side: the hand's index, NO_HAND or THEIR_HAND.
 */
export function handsOf(found: { x: number; y: number }[], people: { hands: { x: number; y: number }[]; width: number }[], reach = 1): [number, number][] {
  const sides = people.flatMap((p) => [0, 1].map((i) => ({ at: p.hands[i], far: p.width * reach })));
  const near = (s: number, h: number): number | null => {
    const d = Math.hypot(found[h].x - sides[s].at.x, found[h].y - sides[s].at.y);
    return d < sides[s].far ? d / sides[s].far : null;
  };
  const pick = pair(sides.length, found.length, near);
  const one = (s: number): number => (pick[s] >= 0 ? pick[s] : found.some((_, h) => (near(s, h) ?? 1) < 0.5) ? THEIR_HAND : NO_HAND);
  return people.map((_, n) => [one(n * 2), one(n * 2 + 1)]);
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
