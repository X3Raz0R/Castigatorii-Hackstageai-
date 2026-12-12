/**
 * The places round the logo: circles of equal cells, the outermost first, each
 * circle clockwise from the top, and one round place in the middle for the last
 * photo. Cells follow the ring; the pictures in them stay upright.
 */

/** Places per circle and where each circle begins and ends, from the rim inwards. */
const CIRCLES = [
  { n: 14, r0: 0.64, r1: 1 },
  { n: 9, r0: 0.29, r1: 0.64 },
  { n: 1, r0: 0, r1: 0.29 },
];
/** Between neighbours, in stage units. */
export const GAP = 0.014;
export const CORNER = 0.026;
/** The outer cells run on under the rim, so nothing of the ground shows there. */
const UNDER = 0.03;

export interface Cell {
  circle: number;
  r0: number;
  r1: number;
  /** Middle of the cell, and half its width, as angles. */
  a: number;
  half: number;
  /** Its bounds: centre and size. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Second camera: a small square inside the cell, away from its middle. From the cell's centre. */
  inset: { x: number; y: number; s: number };
}

/** Signed distance to the cell's edge, negative inside. The shader in tile.ts says the same. */
export function distance(c: Pick<Cell, 'r0' | 'r1' | 'a' | 'half'>, x: number, y: number): number {
  const r = Math.hypot(x, y);
  const dr = Math.max(r - c.r1, c.r0 > 0 ? c.r0 - r : -1) + GAP / 2;
  if (c.half >= Math.PI) return dr;
  // Seen along the cell: two straight sides, the gap equally wide all the way in.
  const u = x * Math.cos(c.a) + y * Math.sin(c.a);
  const v = Math.abs(y * Math.cos(c.a) - x * Math.sin(c.a));
  const da = v * Math.cos(c.half) - u * Math.sin(c.half) + GAP / 2;
  return Math.min(Math.max(dr, da) + CORNER, 0) + Math.hypot(Math.max(dr + CORNER, 0), Math.max(da + CORNER, 0)) - CORNER;
}

function cell(circle: number, i: number): Cell {
  const { n, r0, r1 } = CIRCLES[circle];
  const c = { circle, r0, r1: circle === 0 ? r1 + UNDER : r1, a: Math.PI / 2 - (i / n) * Math.PI * 2, half: Math.PI / n };
  let [x0, x1, y0, y1] = [9, -9, 9, -9];
  for (let k = 0; k <= 48; k++) {
    const a = c.a + (k / 24 - 1) * c.half;
    for (const r of [r0, r1]) {
      x0 = Math.min(x0, Math.cos(a) * r);
      x1 = Math.max(x1, Math.cos(a) * r);
      y0 = Math.min(y0, Math.sin(a) * r);
      y1 = Math.max(y1, Math.sin(a) * r);
    }
  }
  const box = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  const s = 0.125;
  let inset = { x: 0, y: 0, s };
  let best = -1;
  for (let p = -14; p <= 14; p++) {
    for (let q = -14; q <= 14; q++) {
      const [x, y] = [(p / 28) * box.w, (q / 28) * box.h];
      const fits = [-0.5, 0.5].every((f) =>
        [-0.5, 0.5].every((g) => {
          const [px, py] = [box.x + x + f * s, box.y + y + g * s];
          return distance(c, px, py) < -0.012 && Math.hypot(px, py) < 0.982;
        }),
      );
      // Low corners rather than high ones: faces sit high.
      const far = Math.hypot(x, y) - (y > 0 ? 0.05 : 0);
      if (fits && far > best) [best, inset] = [far, { x, y, s }];
    }
  }
  return { ...c, ...box, inset };
}

/** In the order in which they are taken. */
export const CELLS: readonly Cell[] = CIRCLES.flatMap((c, k) => Array.from({ length: c.n }, (_, i) => cell(k, i)));

/** How far from the middle nothing is covered yet. */
export function clearing(taken: readonly boolean[]): number {
  return Math.min(1, ...CELLS.filter((_, i) => taken[i]).map((c) => c.r0));
}
