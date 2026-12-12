/**
 * Covers a circle with photos of mixed sizes. Works on a square grid of cells:
 * the newest photo first, near the middle, then large, medium and small tiles
 * until no cell that touches the circle is empty.
 */

/** In cells, from the grid's lower left corner. */
export interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Packing {
  /** Cells across the circle's diameter. */
  grid: number;
  /** Largest first; slot 0 belongs to the newest photo. */
  slots: Slot[];
}

/** Few photos: bigger tiles, so nobody is shown ten times. Many: more of them at once. */
export function gridFor(count: number): number {
  return Math.round(Math.min(13, Math.max(9, 8 + Math.sqrt(count) * 0.42)));
}

/** Does this cell touch the circle? */
function touches(x: number, y: number, grid: number): boolean {
  const r = grid / 2;
  const dx = Math.max(x - r, 0, r - (x + 1));
  const dy = Math.max(y - r, 0, r - (y + 1));
  return dx * dx + dy * dy < r * r;
}

export function pack(count: number, heroAspect: number, rnd: () => number): Packing {
  const grid = gridFor(count);
  const free = new Set<number>();
  for (let y = 0; y < grid; y++) for (let x = 0; x < grid; x++) if (touches(x, y, grid)) free.add(y * grid + x);
  const slots: Slot[] = [];

  const fits = (s: Slot): boolean => {
    for (let y = s.y; y < s.y + s.h; y++) {
      for (let x = s.x; x < s.x + s.w; x++) if (x < 0 || y < 0 || x >= grid || y >= grid || !free.has(y * grid + x)) return false;
    }
    return true;
  };
  const take = (s: Slot): void => {
    slots.push(s);
    for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) free.delete(y * grid + x);
  };

  // The newest: about a fifth of the circle, never dead centre.
  const big = grid >= 12 ? 5 : 4;
  const hero = heroAspect > 1.15 ? { w: big + 1, h: big } : heroAspect < 0.87 ? { w: big, h: big + 1 } : { w: big, h: big };
  const nudge = (n: number): number => Math.round((grid - n) / 2 + (rnd() - 0.5) * 2.4);
  take({ x: nudge(hero.w), y: nudge(hero.h), ...hero });

  const scatter = (w: number, h: number, n: number, reach: number): void => {
    for (let tries = 0; n > 0 && tries < 90; tries++) {
      const s = { x: Math.floor(rnd() * (grid - w + 1)), y: Math.floor(rnd() * (grid - h + 1)), w, h };
      const far = Math.hypot(s.x + w / 2 - grid / 2, s.y + h / 2 - grid / 2);
      if (far > (grid / 2) * reach || !fits(s)) continue;
      take(s);
      n--;
    }
  };
  const more = grid - 9;
  scatter(2, 3, 3 + more, 0.8);
  scatter(3, 2, 2 + more, 0.8);
  scatter(2, 2, 5 + more * 2, 0.95);

  // What is left: pairs where they fit, single cells elsewhere.
  for (const cell of [...free]) {
    if (!free.has(cell)) continue;
    const x = cell % grid;
    const y = Math.floor(cell / grid);
    const tall = { x, y, w: 1, h: 2 };
    const wide = { x, y, w: 2, h: 1 };
    const r = rnd();
    if (r < 0.34 && fits(tall)) take(tall);
    else if (r < 0.58 && fits(wide)) take(wide);
    else take({ x, y, w: 1, h: 1 });
  }
  const [first, ...rest] = slots;
  rest.sort((a, b) => b.w * b.h - a.w * a.h);
  return { grid, slots: [first, ...rest] };
}

const middle = (s: Slot): [number, number] => [s.x + s.w / 2, s.y + s.h / 2];

/** Free cells between two tiles; 0 when they touch. */
function between(a: Slot, b: Slot): number {
  const dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), 0);
  const dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h), 0);
  return Math.hypot(dx, dy);
}

/**
 * Which photo goes where, as indexes into `aspects` (most important first).
 * Everyone gets a place before anyone gets a second one, shapes are matched so
 * little is cropped, and copies of a photo stay as far apart as possible.
 */
export function assign(slots: Slot[], aspects: number[], rnd: () => number): number[] {
  const used = aspects.map(() => 0);
  const places: Slot[][] = aspects.map(() => []);
  return slots.map((slot, i) => {
    let best = 0;
    if (i > 0) {
      const least = Math.min(...used);
      let bestScore = -Infinity;
      let looked = 0;
      for (let p = 0; p < aspects.length; p++) {
        if (used[p] > least + (least > 0 ? 1 : 0)) continue;
        if (least === 0 && ++looked > 7) break; // in order of importance, with a little choice
        const crop = Math.abs(Math.log(aspects[p] / (slot.w / slot.h)));
        const gap = Math.min(...places[p].map((o) => between(slot, o)), 9);
        const apart = places[p].length ? gap * 1.6 + Math.min(...places[p].map((o) => distance(slot, o))) * 0.5 : 8;
        const score = apart - crop * 1.4 - (used[p] - least) * 1.2 - (gap === 0 ? 30 : 0) + rnd() * 0.3;
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
    }
    used[best]++;
    places[best].push(slot);
    return best;
  });
}

function distance(a: Slot, b: Slot): number {
  const [ax, ay] = middle(a);
  const [bx, by] = middle(b);
  return Math.hypot(ax - bx, ay - by);
}

/** Exposed for tests. */
export const apart = between;
