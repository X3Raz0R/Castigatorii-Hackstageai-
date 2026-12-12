/**
 * Where the notes round the logo go, and which photo is on which. They are stuck
 * on from the rim inwards, none straight and none beside the last one, until the
 * logo is under them; the next ones go on top, and what lies deepest leaves.
 * A note's number says everything about it, so a reload finds the same wall.
 */

/** Notes that cover the opening once. */
export const SLOTS = 88;
/** Notes one on another in the same place; a third one sends the lowest away. */
export const DEPTH = 2;
/** The first notes go round the rim, and reach under it: this many, this far from the middle. */
const RING = 30;
const RIM = 0.9;
/** Along the rim each one lands eleven places on, so never beside the one before. */
const STEP = 11;
/** The rest close in on the logo from here. */
const INNER = 0.78;
/** The angle that never repeats: each note lands far from the one before. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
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
  const slot = n % SLOTS;
  const inner = slot - RING;
  // Equal shares of what is left of the opening; the last one closes the middle.
  const r = inner < 0 ? RIM : INNER * Math.sqrt(1 - inner / (SLOTS - RING - 1));
  const a = Math.PI / 2 - (inner < 0 ? ((slot * STEP) % RING) / RING * Math.PI * 2 : inner * GOLDEN);
  const w = 0.25 + chance(n, 2) * 0.065;
  return {
    x: Math.cos(a) * r + (chance(n, 0) - 0.5) * 0.08,
    y: Math.sin(a) * r + (chance(n, 1) - 0.5) * 0.08,
    w,
    h: w * (1.06 + chance(n, 3) * 0.1),
    turn: (chance(n, 4) - 0.5) * 0.56,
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
