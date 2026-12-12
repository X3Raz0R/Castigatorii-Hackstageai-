/** The three holes, flat: x to the right, y towards the flag, metres from the tee. */

export interface Vec2 {
  x: number;
  y: number;
}

interface Round extends Vec2 {
  r: number;
}

interface Hill extends Round {
  h: number;
}

export interface Hole {
  name: string;
  par: number;
  /** Strokes allowed before the ball is picked up. */
  shots: number;
  cup: Vec2;
  /** The lawn is everything close to this bent line, see LAWN_R. */
  middle: Vec2[];
  hills: Hill[];
  /** Stones that throw the ball back. */
  bumpers: Round[];
  /** The ball that falls in goes back to where it was hit from. */
  crater?: Round;
  /** A small moon that slides from side to side. */
  moon?: Round & { swing: number; speed: number };
}

export const TEE: Vec2 = { x: 0, y: 0 };
export const LAWN_R = 2.15;

/** Samples the middle line from behind the tee to the cup. */
const line = (cup: Vec2, bend: (k: number) => number): Vec2[] =>
  Array.from({ length: 9 }, (_, i) => {
    const k = i / 8;
    return { x: cup.x * k * k + bend(k), y: -0.2 + (cup.y + 0.2) * k };
  });

/** A shallow bowl round every cup helps the last metre. */
const bowl = (cup: Vec2): Hill => ({ ...cup, h: -0.2, r: 1.15 });

const A: Vec2 = { x: 0.5, y: 7.6 };
const B: Vec2 = { x: -0.5, y: 9 };
const C: Vec2 = { x: 1.1, y: 10 };

export const HOLES: Hole[] = [
  {
    name: 'Dealurile',
    par: 2,
    shots: 4,
    cup: A,
    middle: line(A, (k) => -0.45 * Math.sin(k * Math.PI)),
    hills: [{ x: 1.15, y: 2.9, h: 0.42, r: 1 }, { x: -1.35, y: 4.9, h: 0.4, r: 1 }, bowl(A)],
    bumpers: [],
  },
  {
    name: 'Craterul',
    par: 3,
    shots: 5,
    cup: B,
    middle: line(B, (k) => 0.4 * Math.sin(k * Math.PI)),
    hills: [bowl(B)],
    bumpers: [
      { x: -1.5, y: 6.7, r: 0.3 },
      { x: 1.2, y: 7, r: 0.3 },
    ],
    crater: { x: 0.2, y: 4.6, r: 0.62 },
  },
  {
    name: 'Luna',
    par: 3,
    shots: 5,
    cup: C,
    middle: line(C, (k) => -1.1 * Math.sin(k * Math.PI)),
    hills: [{ x: -2, y: 3.2, h: 0.5, r: 1.1 }, { x: 0.9, y: 7.4, h: 0.3, r: 0.9 }, bowl(C)],
    bumpers: [],
    moon: { x: -0.75, y: 5.4, r: 0.5, swing: 1.3, speed: 0.9 },
  },
];

export const PAR = HOLES.reduce((s, h) => s + h.par, 0);

/** Where the moon is, and how fast it goes sideways. */
export function moonAt(hole: Hole, t: number): Vec2 & { vx: number } {
  const m = hole.moon!;
  return { x: m.x + m.swing * Math.sin(t * m.speed), y: m.y, vx: m.swing * m.speed * Math.cos(t * m.speed) };
}
