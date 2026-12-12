/**
 * Where the notes round the logo go, and which photo is on which. They are stuck
 * on in loose circles from the rim inwards, leaning the way the circle runs, none
 * quite in line and none beside the last one, until the logo is under them; the
 * next ones go on top, and what lies deepest leaves.
 * A note's number says everything about it, so a reload finds the same wall.
 */

/**
 * The circles, from the rim (the first reaches under it) to the middle: how far out,
 * how many notes, and how many places on each next note lands, so never beside the
 * one before. `step` shares no divisor with `count`, or places would stay empty.
 */
const RINGS = [
  { r: 0.9, count: 30, step: 11 },
  { r: 0.68, count: 25, step: 9 },
  { r: 0.46, count: 18, step: 7 },
  { r: 0.25, count: 11, step: 4 },
  { r: 0.07, count: 4, step: 1 },
];
/** Notes that cover the opening once. */
export const SLOTS = RINGS.reduce((sum, ring) => sum + ring.count, 0);
/** Every place of one round, in the order they are taken: which circle, and where on it. */
const PLACES = RINGS.flatMap((ring, k) => Array.from({ length: ring.count }, (_, i) => ({ k, on: (i * ring.step) % ring.count })));
// In the middle four notes in a row would hide each other: they take turns with the circle round them.
PLACES.splice(-4).forEach((place, i) => PLACES.splice(SLOTS - 12 + i * 4, 0, place));
/** Notes one on another in the same place; a third one sends the lowest away. */
export const DEPTH = 2;
/** How far a note leans with its circle, in radians. 0.79 would be fully along it, like tiles. */
const LEAN = 0.55;
/** By hand, so never exact: how far off the circle, along it, and how crooked, from end to end. */
const OFF = 0.07;
const ALONG = 0.07;
const CROOKED = 0.36;
/** Papers to choose from in note.ts. */
export const PAPERS = 8;

export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Stuck on by hand: never straight. */
  turn: number;
  paper: number;
  /** 0..1, its own: which corner lifts, how the paper is grained. */
  seed: number;
}

/** 0..1, always the same for the same note and question. */
function chance(n: number, k: number): number {
  let a = (Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b)) >>> 0;
  a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d);
  a = Math.imul(a ^ (a >>> 12), 0x297a2d39);
  return ((a ^ (a >>> 15)) >>> 0) / 4294967296;
}

/** The place of the n-th note ever stuck on. */
export function spot(n: number): Spot {
  const { k, on } = PLACES[n % SLOTS];
  const ring = RINGS[k];
  // Every other circle starts half a place on, so no seams run from the rim to the middle.
  const a = Math.PI / 2 - ((on + (k % 2) / 2) / ring.count) * Math.PI * 2;
  const r = ring.r + (chance(n, 0) - 0.5) * OFF;
  const along = (chance(n, 1) - 0.5) * ALONG;
  const w = 0.25 + chance(n, 2) * 0.065;
  // Upright at the top, the bottom and the sides, leaning most between them: along the circle, and no face upside down.
  const lean = -Math.sin(2 * a) * LEAN * Math.min(1, ring.r / 0.46);
  return {
    x: Math.cos(a) * r - Math.sin(a) * along,
    y: Math.sin(a) * r + Math.cos(a) * along,
    w,
    h: w * (1.06 + chance(n, 3) * 0.1),
    turn: lean + (chance(n, 4) - 0.5) * CROOKED,
    paper: Math.floor(chance(n, 5) * PAPERS),
    seed: chance(n, 6),
  };
}

/** Is that point of the wall under this note? */
export function covers(s: Spot, x: number, y: number): boolean {
  const [dx, dy] = [x - s.x, y - s.y];
  const [c, k] = [Math.cos(s.turn), Math.sin(s.turn)];
  return Math.abs(dx * c + dy * k) < s.w / 2 && Math.abs(dy * c - dx * k) < s.h / 2;
}

interface Kept {
  id: string;
  n: number;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'nibi.logo.pile';
const KEEP_GONE = 2000;

/** Which photo has which number. Kept on this laptop, so a reload finds everyone where they were. */
export class Pile {
  private kept: Kept[] = [];
  /** Photos that already had their turn. */
  private gone: string[] = [];
  private n = 0;
  private readonly store: Store | null;

  constructor(store: Store | null) {
    this.store = store;
    try {
      const was = JSON.parse(store?.getItem(KEY) ?? 'null') as { kept: Kept[]; gone: string[] } | null;
      this.kept = was?.kept ?? [];
      this.gone = was?.gone ?? [];
    } catch {
      // Nothing worth keeping.
    }
    this.rewind();
  }

  private save(): void {
    if (this.gone.length > KEEP_GONE) this.gone = this.gone.slice(-KEEP_GONE);
    try {
      this.store?.setItem(KEY, JSON.stringify({ kept: this.kept, gone: this.gone }));
    } catch {
      // Storage full or forbidden: the places still hold until the next reload.
    }
  }

  numberOf(id: string): number | null {
    return this.kept.find((k) => k.id === id)?.n ?? null;
  }

  /** Covered or taken down: not to be put up again. */
  had(id: string): boolean {
    return this.gone.includes(id);
  }

  /** A number for a note nobody needs to remember (a sample picture). */
  next(): number {
    return this.n++;
  }

  /** Back to the note after the last photo: numbers given to forgotten notes are free again. */
  rewind(): void {
    this.n = 1 + Math.max(-1, ...this.kept.map((k) => k.n));
  }

  /** The next number: a photo thrown again is a new note, on top. What ends up too deep under it has had its turn. */
  take(id: string): number {
    const n = this.n++;
    const under = this.kept
      .filter((k) => k.id !== id && k.n % SLOTS === n % SLOTS)
      .sort((a, b) => b.n - a.n)
      .slice(DEPTH - 1);
    this.kept = this.kept.filter((k) => k.id !== id && !under.includes(k));
    this.gone = this.gone.filter((g) => g !== id);
    this.gone.push(...under.map((k) => k.id));
    this.kept.push({ id, n });
    this.save();
    return n;
  }

  /** The photos are over: everyone had their turn, and the next note is the first again. */
  clear(): void {
    this.gone.push(...this.kept.map((k) => k.id));
    this.kept = [];
    this.n = 0;
    this.save();
  }

  free(id: string): void {
    if (this.numberOf(id) === null) return;
    this.kept = this.kept.filter((k) => k.id !== id);
    this.gone.push(id);
    this.save();
  }

  /** The wall as the relay has it, newest first. Says who has which number. */
  restore(newestFirst: string[]): Map<string, number> {
    const age = new Map(newestFirst.map((id, i) => [id, i]));
    this.kept = this.kept.filter((k) => age.has(k.id));
    const fresh = newestFirst.filter((id) => this.numberOf(id) === null && !this.gone.includes(id));
    // More than the wall holds: only the newest get a note.
    this.gone.push(...fresh.splice(SLOTS * DEPTH));
    // A wall that was covered before: what is older than everyone on it had its turn.
    const oldestHere = this.kept.length >= SLOTS ? Math.max(...this.kept.map((k) => age.get(k.id)!)) : Infinity;
    for (const id of fresh.reverse()) {
      if (age.get(id)! > oldestHere) this.gone.push(id);
      else this.take(id);
    }
    this.save();
    return new Map(this.kept.map((k) => [k.id, k.n]));
  }
}
